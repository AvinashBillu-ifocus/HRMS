import { useState } from 'react';
import type { JoiningCandidate } from '../../types/hrms';
import { Gallery } from './Gallery';
import { Editor } from './Editor';
import { candidateDraft, original, type Draft, type Master } from './templates';

export function EmploymentLetters({candidate,close}:{candidate?:JoiningCandidate|null;close:()=>void}) {
  const [saved,setSaved]=useState<Record<string,Draft>>({});
  const [masters,setMasters]=useState([original]);
  return candidate?<Workspace key={candidate.id} candidate={candidate} close={close}
    masters={masters} add={master=>setMasters(prev=>[...prev,master])}
    saved={saved} save={(id,draft)=>setSaved(prev=>({...prev,[id]:draft}))}/>:null;
}

function Workspace({candidate,close,saved,save,masters,add}:{
  candidate:JoiningCandidate;close:()=>void;masters:Master[];add:(master:Master)=>void;
  saved:Record<string,Draft>;save:(id:string,draft:Draft)=>void;
}) {
  const [editing,setEditing]=useState(false);
  const [selected,select]=useState(original);
  const key=candidate.id+':'+selected.id;
  const draft=saved[key] || candidateDraft(candidate,selected);
  if(!editing) return <Gallery candidate={candidate} masters={masters} selected={selected} select={select}
    add={add} draft={draft} edit={()=>setEditing(true)} close={close}/>;
  return <Editor initial={draft} save={next=>save(key,next)}
    reference={candidate.offerNumber.replace('/OL-','/EL-')} back={()=>setEditing(false)} close={close}/>;
}
