from pathlib import Path
from PIL import Image
import json,shutil
base=Path(__file__).resolve().parents[1]; workspace=base.parent
meta=json.loads((workspace/'tmp/midi-transcription/highres-parts/extraction.json').read_text())
assets=base/'seed/assets';assets.mkdir(parents=True,exist_ok=True)
parts=[]
def slug(s):return s.lower().replace(' ','-')
def save_image(im,path,max_width):
 if im.width>max_width:im=im.resize((max_width,round(im.height*max_width/im.width)),Image.Resampling.LANCZOS)
 path.parent.mkdir(parents=True,exist_ok=True);im.convert('RGB').save(path,quality=91,optimize=True)
 return im.size
systems=[]
for info in meta['pages']:
 p=info['page'];im=Image.open(workspace/f'tmp/midi-transcription/highres-parts/Page {p:02}.png')
 file=f'charts/score/{p:02}.jpg';w,h=save_image(im,assets/file,2160)
 bars=info['bars'];boxes=[{'bar':info['start_measure']+j,'left':bars[j]/im.width,'width':(bars[j+1]-bars[j])/im.width} for j in range(info['count'])]
 systems.append({'id':f'score-{p}','start':info['start_measure'],'end':info['start_measure']+info['count']-1,'image':'/assets/'+file,'width':w,'height':h,'measures':boxes})
shutil.copyfile(workspace/'Go Tell It on the Mountain - High Resolution/Go Tell It on the Mountain - Clean Full Score.pdf',assets/'conductor.pdf')
parts.append({'id':'score','name':'Conductor score','family':'Director','pdf':'/assets/conductor.pdf','systems':systems})
for no,(name,_) in enumerate(meta['parts'],1):
 ident=slug(name);systems=[]
 for info in meta['pages']:
  p=info['page'];im=Image.open(workspace/f'tmp/midi-transcription/highres-parts/bands/{name}/{p:02}.png')
  x0,_,_,_=info['bounds'][name];bars=info['bars'];n=info['count'];offset=0
  for j,count in enumerate([3,3,2] if n==8 else [2,2,2] if n==6 else [2,3]):
   left=0 if not j else bars[offset]-x0-3;right=im.width if offset+count==n else bars[offset+count]-x0+6
   crop=im.crop((left,0,right,im.height));file=f'charts/{ident}/{p:02}-{j}.jpg';w,h=save_image(crop,assets/file,1700)
   boxes=[{'bar':info['start_measure']+k,'left':max(0,(bars[k]-x0-left)/crop.width),'width':(bars[k+1]-bars[k])/crop.width} for k in range(offset,offset+count)]
   systems.append({'id':f'{ident}-{p}-{j}','start':info['start_measure']+offset,'end':info['start_measure']+offset+count-1,'image':'/assets/'+file,'width':w,'height':h,'measures':boxes});offset+=count
 family='Saxophones' if no<=5 else 'Trumpets' if no<=9 else 'Trombones' if no<=13 else 'Rhythm section'
 pdf=f'parts/{ident}.pdf';(assets/'parts').mkdir(exist_ok=True);shutil.copyfile(workspace/f'Go Tell It on the Mountain - High Resolution/Instrument PDFs/{no:02} - {name}.pdf',assets/pdf)
 parts.append({'id':ident,'name':name,'family':family,'pdf':'/assets/'+pdf,'systems':systems})
shutil.copyfile(next(workspace.glob('Go Tell*webm')),assets/'original.webm')
# Page appearances are reference anchors, not verified musical downbeats.
anchors={1:2.0,5:17.5,9:33.333,13:50.6,17:57.0,25:69.333,33:82.0,41:95.0,49:108.0,57:121.0,65:133.667,73:146.667,79:156.667,85:166.267,86:168.7,87:172.0,90:182.286,91:187.5,92:190.0}
timings=[]
for bar in range(1,92):
 a=max(k for k in anchors if k<=bar);b=min(k for k in anchors if k>bar)
 timings.append({'bar':bar,'seconds':round(anchors[a]+(anchors[b]-anchors[a])*(bar-a)/(b-a),3),'verified':False})
sections=[('Opening',1,4),('Trumpet solo',5,12),('Gospel Rock',13,24),('Rehearsal 25',25,35),('Rehearsal 36',36,49),('Tenor solo',50,58),('Rehearsal 59',59,66),('Swing',67,74),('Gospel Rock return',75,84),('Ending',85,91)]
song={'id':'go-tell-roy-phillippe','title':'Go Tell It on the Mountain','arranger':'Roy Phillippe','measures':91,'duration':196.524,'musicEnd':190.0,'revision':0,'timingNotice':'All initial bar timestamps are estimates based on video page changes and score tempo landmarks. Page changes may precede the downbeat. Verify them against the recording, especially the opening, rubato solo, fermatas, and ending.','timings':timings,'parts':parts,'sections':[{'id':f'section-{a}','title':name,'start':a,'end':b,'speed':1,'part':'score'} for name,a,b in sections],'notes':[]}
(base/'seed/song.json').write_text(json.dumps(song,indent=2))
print('Prepared',len(parts)-1,'instrument parts and conductor score,',sum(len(p['systems']) for p in parts),'chart systems. All 91 timing entries marked estimated.')
