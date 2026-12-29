import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { pages, type Draft } from './templates';
import { Letter } from './Letter';
import { LetterToolbar } from './LetterToolbar';

export function LetterPages({draft,page,go}:{draft:Draft;page:number;go:(page:number)=>void}) {
  const sheets=draft.master.customPages || pages;
  const [zoom,setZoom]=useState(()=>window.innerWidth<640?32:72);
  const viewport=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{viewport.current?.scrollTo(0,0)},[page]);
  return <div className="flex min-h-0 min-w-0 flex-col">
    <LetterToolbar sheets={sheets} zoom={zoom} setZoom={setZoom} page={page} go={go}/>
    <div ref={viewport} className="el-viewport min-h-0 flex-1 overflow-auto bg-zinc-100 p-4">
      <div className="el-print" style={{zoom:zoom/96}}>
        {sheets.map((_,i)=><div key={i} className={i===page?'':'el-inactive'}><Letter draft={draft} page={i}/></div>)}
      </div>
    </div>
    <div className="flex h-12 shrink-0 items-center justify-center gap-3 border-t">
      <button className="page-btn" aria-label="Previous page" disabled={!page} onClick={()=>go(page-1)}><ChevronLeft size={16}/></button>
      <span aria-live="polite">Page {page+1} of {sheets.length}</span>
      <button className="page-btn" aria-label="Next page" disabled={page===sheets.length-1} onClick={()=>go(page+1)}><ChevronRight size={16}/></button>
    </div>
  </div>;
}
