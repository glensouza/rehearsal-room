import React, { useRef, useState } from 'react';
import { guideSections, guideVideos, playerUrl, type GuideSection } from './instructions-content.ts';
import { instructionsShots } from './instructions-shots.ts';

function AnnotatedGuide({ section }: { section: GuideSection }) {
  const shot = section.shot ? instructionsShots[section.shot] : undefined;
  const [active, setActive] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const picture = () => shot && <div className="guide-annotated-image" style={{ aspectRatio: `${shot.width}/${shot.height}` }}>
    <img src={shot.image} alt={`Screenshot of ${section.title.toLowerCase()}, with numbered click targets explained below`} width={shot.width} height={shot.height} loading="lazy"/>
    <svg viewBox={`0 0 ${shot.width} ${shot.height}`} className="guide-callouts" aria-label="Numbered screenshot callouts">
      {section.items.map((item, index) => { const box = item.target ? shot.targets[item.target] : undefined; if (!box) return null;
        const cx = Math.min(shot.width-20, Math.max(20, box.x+box.width-4)), cy = Math.max(20, box.y+4);
        return <g key={item.target} role="button" tabIndex={0} aria-label={`Highlight ${index+1}: ${item.label}`} aria-pressed={active===index}
          className={active===index?'guide-callout active':'guide-callout'} onClick={()=>setActive(index)} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();setActive(index);}}}>
          <rect x={box.x} y={box.y} width={box.width} height={box.height} rx="7"/>
          <circle cx={cx} cy={cy} r="19"/><text x={cx} y={cy+7} textAnchor="middle">{index+1}</text>
        </g>;
      })}
    </svg>
  </div>;
  return <>
    {shot && <figure className="guide-screenshot"><figcaption><span>Tap a numbered explanation to highlight its control.</span><button onClick={()=>dialog.current?.showModal()}>Enlarge screenshot</button></figcaption>{picture()}</figure>}
    <ol className="guide-steps">{section.items.map((item,index)=><li key={item.label} className={active===index?'active':''}>
      <button className="guide-step-heading" aria-pressed={active===index} onClick={()=>setActive(index)}><span className="guide-step-number">{index+1}</span><strong>{item.label}</strong>{item.target&&shot?.targets[item.target]&&<span className="guide-locate">Locate ↗</span>}</button><p>{item.text}</p>
    </li>)}</ol>
    {shot && <dialog ref={dialog} className="guide-shot-dialog" aria-label={`${section.title} enlarged screenshot`} onClick={event=>{if(event.target===dialog.current)dialog.current.close();}}>
      <div className="guide-dialog-header"><strong>{section.title}</strong><span>Scroll to inspect the full-size screenshot.</span><button onClick={()=>dialog.current?.close()}>Close screenshot</button></div><div className="guide-large-image" style={{width:shot.width}}>{picture()}</div>
    </dialog>}
  </>;
}

export function InstructionsPage({ onClose }: { onClose: () => void }) {
  const [search, setSearch] = useState('');
  const [audience, setAudience] = useState<'all'|'player'|'director'>('all');
  const words=search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const sections=guideSections.filter(section=>(audience==='all'||section.audience==='all'||section.audience===audience)&&words.every(word=>[section.title,section.intro,...section.items.flatMap(item=>[item.label,item.text])].join(' ').toLowerCase().includes(word)));
  return <main className="instructions-page" id="instructions-page">
    <section className="guide-hero"><div><p className="eyebrow">CORONA COLLECTIVE · REHEARSAL ROOM</p><h1>Make the most of rehearsal.</h1><p>Find a button, follow the numbered screenshots, or get ready for your next practice session.</p><a className="guide-site-link" href={playerUrl} target="_blank" rel="noreferrer">{playerUrl.replace('https://','')}</a></div><button onClick={onClose}>Return to rehearsal</button></section>
    <div className="guide-layout"><aside className="guide-index" aria-label="Instructions contents">
      <label htmlFor="guide-search">Find a button or feature</label><input id="guide-search" type="search" placeholder="Try solo, loop, save or iPad" value={search} onChange={event=>setSearch(event.target.value)}/>
      <div className="guide-audiences" aria-label="Guide audience">{(['all','player','director'] as const).map(value=><button key={value} aria-pressed={audience===value} onClick={()=>setAudience(value)}>{value==='all'?'Everyone':value==='player'?'Players':'Directors'}</button>)}</div>
      <nav>{sections.map(section=><a key={section.id} href={`#guide-${section.id}`}>{section.title}</a>)}<a href="#guide-videos">Videos & walkthroughs</a></nav>
      <p>Reading this guide does not unlock editing or save changes. Your current timing draft stays in place.</p>
    </aside><div className="guide-content"><p className="guide-example-note">Screenshots use a demonstration score. Your song and instrument names may differ. Numbers mark controls in the real app interface. Search or filter the guide, then select a numbered explanation to highlight its control. Enlarge screenshot opens a scrollable full-size view; use Close screenshot or Escape to return.</p>
      {sections.length===0&&<div className="guide-empty"><h2>No matching instructions</h2><p>Try a shorter search or choose Everyone.</p><button onClick={()=>{setSearch('');setAudience('all');}}>Show all instructions</button></div>}
      {sections.map(section=><section key={section.id} id={`guide-${section.id}`} className="guide-section"><div className="guide-section-heading"><span className="guide-audience-label">{section.audience==='director'?'DIRECTORS':section.audience==='player'?'PLAYERS':'EVERYONE'}</span><h2>{section.title}</h2><p>{section.intro}</p></div><AnnotatedGuide section={section}/></section>)}
      <section id="guide-videos" className="guide-section"><div className="guide-section-heading"><span className="guide-audience-label">WATCH & LEARN</span><h2>Videos & walkthroughs</h2><p>{guideVideos.some(video=>video.src)?'Choose a walkthrough below. Cards marked coming soon play the logo bumper; their written instructions are available now.':'Full lessons are coming soon. Each placeholder currently plays the two-second Corona Collective logo bumper; use the written guide for the instructions.'}</p></div>
        <div className="guide-video-grid">{guideVideos.map(({title,description,section,src,poster})=><article className="guide-video-card" key={title}>
          <video controls playsInline preload="none" poster={poster||"/instructions/video-thumbnail.webp"} src={src||"/instructions/section-bumper.mp4"} aria-label={src?title:`${title}: logo placeholder, lesson coming soon`}/>
          <div><span className="guide-placeholder-label">PLACEHOLDER · LESSON COMING SOON</span><h3>{title}</h3><p>{description}</p><a href={`#guide-${section}`} onClick={()=>{setSearch('');setAudience('all');}}>Read the steps →</a></div>
        </article>)}</div>
      </section>
    </div></div>
  </main>;
}
