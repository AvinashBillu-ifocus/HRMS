import { ZoomIn, ZoomOut } from 'lucide-react';
import { pages } from './templates';

export function LetterToolbar({sheets,zoom,setZoom,page,go}:{
  sheets:DocumentFragment[];zoom:number;setZoom:(z:number)=>void;page:number;go:(p:number)=>void;
}) {
  return <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b px-4 text-slate-600">
    <select className="toolbar-select" aria-label="Go to page" value={page} onChange={e=>go(Number(e.target.value))}>
      {sheets.map((_,i)=><option key={i} value={i}>Page {i+1}{sheets!==pages?'':i===9||i===10?' · Annexure A':i===11?' · Annexure B':''}</option>)}
    </select>
    <div className="flex items-center gap-2">
      <button className="toolbar-btn" aria-label="Zoom out" disabled={zoom<=32} onClick={()=>setZoom(zoom-10)}><ZoomOut size={16}/></button>
      <span>{zoom}%</span>
      <button className="toolbar-btn" aria-label="Zoom in" disabled={zoom>=142} onClick={()=>setZoom(zoom+10)}><ZoomIn size={16}/></button>
    </div>
  </div>;
}
