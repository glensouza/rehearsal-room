"""Original, synthetic notation for public help screenshots; never loads church scores."""
from pathlib import Path
import argparse, json, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont

parser=argparse.ArgumentParser()
parser.add_argument('--output',required=True)
root=Path(parser.parse_args().output).resolve()
assets=root/'seed/library/tutorial-demo/assets'
assets.mkdir(parents=True,exist_ok=True)
font=ImageFont.truetype('arial.ttf',22)
small=ImageFont.truetype('arial.ttf',18)
names=[('flute','Flute','Woodwinds'),('clarinet','Clarinet','Woodwinds'),('alto-saxophone-1','Alto Saxophone 1','Saxophones'),('tenor-saxophone-1','Tenor Saxophone 1','Saxophones'),('trumpet-1','Trumpet 1','Trumpets'),('trumpet-2','Trumpet 2','Trumpets'),('trombone-1','Trombone 1','Trombones'),('trombone-2','Trombone 2','Trombones'),('piano','Piano','Rhythm section'),('bass','Bass','Rhythm section')]
parts=[]
for part_id,name,family in [('score','Conductor','Score'),*names]:
    systems=[];pages=[]
    for line in range(8):
        start=line*4+1;end=start+3;height=300 if part_id in ['piano','score'] else 195
        image=Image.new('RGB',(1200,height),'white');draw=ImageDraw.Draw(image)
        draw.text((22,8),name,fill='#183244',font=font)
        rest=(part_id=='trombone-1' and start==5) or (part_id=='trumpet-1' and start==9)
        for base in ([90,195] if part_id in ['piano','score'] else [85]):
            for row in range(5):draw.line((70,base+row*12,1160,base+row*12),fill='#27313a',width=2)
            draw.text((20,base+8),'4',font=font,fill='black');draw.text((20,base+31),'4',font=font,fill='black')
            for bar in range(5):draw.line((70+bar*272.5,base,70+bar*272.5,base+48),fill='black',width=2)
            if rest:
                draw.rectangle((260,base+20,960,base+26),fill='black')
                draw.line((260,base+11,260,base+35),fill='black',width=3);draw.line((960,base+11,960,base+35),fill='black',width=3)
                draw.text((595,base-30),'4',font=font,fill='black')
            else:
                for bar in range(4):
                    for beat,dy in enumerate([24,18,12,0]):
                        x=105+bar*272.5+beat*56;y=base+dy
                        draw.ellipse((x-8,y-5,x+8,y+5),fill='#101820');draw.line((x+7,y,x+7,y-34),fill='black',width=2)
        boxes=[]
        for bar in range(start,end+1):
            draw.text((75+(bar-start)*272.5,47),str(bar),font=small,fill='#526773')
            box={'bar':bar,'left':70/1200 if rest else (70+(bar-start)*272.5)/1200,'width':1090/1200 if rest else 272.5/1200}
            if rest:box['restSpan']={'start':start,'end':end}
            boxes.append(box)
        relative=f'charts/{part_id}/{line+1:02}.png'
        destination=assets/relative;destination.parent.mkdir(parents=True,exist_ok=True);image.save(destination)
        pages.append(image)
        systems.append({'id':f'{part_id}-{line+1}','start':start,'end':end,'width':1200,'height':height,'image':'assets/'+relative,'measures':boxes})
    pdf=f'parts/{part_id}.pdf';(assets/'parts').mkdir(exist_ok=True);pages[0].save(assets/pdf,'PDF',save_all=True,append_images=pages[1:])
    parts.append({'id':part_id,'name':name,'family':family,'pdf':'assets/'+pdf,'systems':systems,'reviewStatus':'corrected','performanceEnabled':part_id!='score'})
(assets/'audio').mkdir(exist_ok=True)
samples=np.zeros(64*8000,dtype=np.float32)
for beat in range(128):
    t=np.arange(3200)/8000;frequency=[261.63,293.66,329.63,392.0][beat%4]
    samples[beat*4000:beat*4000+3200]=.08*np.sin(2*np.pi*frequency*t)*np.exp(-4*t)
with wave.open(str(assets/'audio/demo.wav'),'wb') as audio:
    audio.setnchannels(1);audio.setsampwidth(2);audio.setframerate(8000);audio.writeframes((samples*32767).astype('<i2').tobytes())
song={'id':'tutorial-demo','title':'Practice Walkthrough','arranger':'Corona Collective','measures':32,'duration':64,'revision':0,'timingNotice':'Demonstration score for the help guide.','timings':[{'bar':i+1,'seconds':i*2,'verified':True} for i in range(32)],'parts':parts,'sections':[{'id':'opening','title':'Opening phrase','start':1,'end':8,'speed':1,'part':'piano'},{'id':'entrance','title':'Entrance practice','start':13,'end':16,'speed':.75,'part':'piano'}],'notes':[{'id':'demo-note','bar':13,'part':'all','text':'Listen across your section before the entrance.'}],'practiceAudio':{'tracks':[{'partId':part_id,'url':'assets/audio/demo.wav'} for part_id,_,_ in names],'excludedParts':[]}}
(assets.parent/'song.json').write_text(json.dumps(song,indent=2),encoding='utf-8')
(root/'seed/catalog.json').write_text(json.dumps({'defaultId':'tutorial-demo','retiredIds':[]}),encoding='utf-8')
print(f'Created original demonstration score in {root}')
