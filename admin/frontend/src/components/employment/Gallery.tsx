import { useState } from 'react';
import { Eye, Pencil, Plus, Search, Star, Upload } from 'lucide-react';
import type { JoiningCandidate } from '../../types/hrms';
import { formatDate, getFullName } from '../../utils/formatters';
import { Drawer } from '../ui/Drawer';
import { Letter } from './Letter';
import { LetterPages } from './LetterPages';
import { MasterDialog } from './MasterDialog';
import { candidateDraft, original, type Draft, type Master } from './templates';

interface Props {
  candidate:JoiningCandidate;
  masters:Master[];
  selected:Master;
  select:(master:Master)=>void;
  add:(master:Master)=>void;
  draft:Draft;
  edit:()=>void;
  close:()=>void;
}

export function Gallery({candidate,masters,selected,select,add,draft,edit,close}:Props) {
  const [mode,setMode]=useState<'gallery'|'preview'|'create'|'upload'>('gallery');
  const [page,go]=useState(0);
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState('All Master Templates');
  const matches=masters.filter(master=>(filter!=='Default'||master===original)
    && master.name.toLowerCase().includes(query.trim().toLowerCase()));
  const doj=candidate.actualJoiningDate||candidate.dateOfJoining;
  const subtitle=[getFullName(candidate),candidate.designation,doj && 'DOJ '+formatDate(doj)].filter(Boolean).join(' · ');
  const back=()=>setMode('gallery');
  if(mode==='create'||mode==='upload') return <MasterDialog upload={mode==='upload'} masters={masters} cancel={back}
    save={master=>{add(master);select(master);setQuery('');setFilter('All Master Templates');back()}}/>;
  if(mode==='preview') return <Drawer open centered title={selected.name} subtitle={subtitle}
    widthClass="el-preview-dialog max-w-5xl h-[90vh]" onClose={back}
    footer={<div className="el-actions">
      <button className="el-btn" onClick={back}>Back</button>
      <button className="el-btn" onClick={edit}><Pencil size={14}/>Edit</button>
      <button className="el-btn primary" onClick={edit}>Select This Template</button>
    </div>}>
    <LetterPages draft={draft} page={page} go={go}/>
  </Drawer>;
  const visible=matches.includes(selected);
  return <Drawer open centered title="Employment Letter Templates"
    subtitle="Select an employment letter template to preview, edit and generate the candidate's employment agreement."
    widthClass="el-gallery max-w-[1160px] h-[90vh]" onClose={close}
    footer={<div className="el-actions">
      <span className="mr-auto min-w-0 truncate text-slate-600" title={subtitle}>{subtitle}</span>
      {visible && <span className="max-w-64 truncate font-medium text-blue-700" title={selected.name}>{selected.name}</span>}
      <button className="el-btn" onClick={close}>Cancel</button>
      <button className="el-btn primary" disabled={!visible} onClick={edit}>Select This Template</button>
    </div>}>
    <div className="el-gallery-controls">
      <button className="el-btn text-blue-700" onClick={()=>setMode('upload')}><Upload size={14}/>Upload Document</button>
      <button className="el-btn primary" onClick={()=>setMode('create')}><Plus size={14}/>Create Master Template</button>
      <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 lg:ml-auto">
        {['All Master Templates','Default','Active'].map(label=><button key={label} onClick={()=>setFilter(label)}
          aria-pressed={label===filter} className="rounded-md px-2.5 py-1 aria-pressed:bg-white aria-pressed:text-blue-700 aria-pressed:shadow-sm">{label}</button>)}
      </div>
      <label className="relative w-full sm:w-72">
        <Search size={14} className="absolute left-3 top-2.5 text-slate-400"/>
        <input type="search" aria-label="Search templates by name" className="el-input !mt-0 !pl-9"
          placeholder="Search templates by name..." value={query} onChange={e=>setQuery(e.target.value)}/>
      </label>
    </div>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {matches.map(master=><section key={master.id} className="el-card" data-selected={master===selected}>
        <button className="el-select" aria-label={'Select '+master.name} aria-pressed={master===selected} onClick={()=>select(master)}>
          <div className="el-thumbnail" aria-hidden="true"><Letter draft={candidateDraft(candidate,master)} page={0}/></div>
          <span className="absolute right-2 top-2 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] text-blue-700">Master · v{master.version}</span>
          {master===original && <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-blue-600 px-2 py-1 text-[10px] font-medium text-white"><Star size={11} fill="currentColor"/>Default</span>}
        </button>
        <h3 className="my-2 break-words font-semibold">{master.name}</h3>
        <p className="mb-3 line-clamp-2 min-h-8 break-words text-[11px] leading-4 text-slate-500" title={master.description}>{master.description}</p>
        <div className="mt-auto flex gap-2">
          <button className="el-btn" onClick={()=>{select(master);go(0);setMode('preview')}}><Eye size={14}/>Preview</button>
          <button className="el-btn primary flex-1" onClick={()=>{select(master);edit()}}><Pencil size={14}/>Edit</button>
        </div>
      </section>)}
    </div>
    {!matches.length && <p className="py-12 text-center text-slate-500">No matching templates</p>}
  </Drawer>;
}
