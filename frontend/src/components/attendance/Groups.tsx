import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Plus, Trash2, Users } from 'lucide-react';
import { getFullName } from '../../utils/formatters';
import { ActionMenu } from '../ui/ActionMenu';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { SearchBox, useControls } from './Controls';
import type { Group, Props } from './data';

const base = '/attendance/groups';
const matches = (query:string, ...fields:string[]) => fields.join(' ').toLowerCase().includes(query.trim().toLowerCase());

export function Groups({ data, save }: Props) {
  const navigate = useNavigate();
  const [query, search] = useState('');
  const [remove, setRemove] = useState<Group>();
  const labels = ['Group','Members','Group CC','In-time'];
  const {controls,visible,values} = useControls(labels, {
    Group:{Members:['With members','Empty'], 'In-time':data.groups.map(g=>g.inTime)}
  });
  const rows = data.groups.filter(g=>matches(query,g.name,g.description,...g.cc)
    && (!values.Members || values.Members === (g.members.length ? 'With members':'Empty'))
    && (!values['In-time'] || values['In-time']===g.inTime));
  return <>
    <div className="att-bar mb-3">
      <SearchBox value={query} set={search} placeholder="Group, description or CC"/>
      {controls}<Link className="att-primary" to={base+'/new'}><Plus size={16}/> Create group</Link>
    </div>
    <div className="att-card overflow-x-auto">
      <table className="att-table"><thead><tr>{visible.map(l=><th key={l}>{l}</th>)}<th aria-label="Actions" className="w-12"/></tr></thead>
        <tbody>{rows.map(g=><tr key={g.id}>
          <td><Link className="font-medium text-blue-700" to={base+'/'+g.id}>{g.name}</Link><div className="text-slate-500">{g.description}</div></td>
          {visible.includes('Members') && <td>{g.members.length}</td>}
          {visible.includes('Group CC') && <td>{g.cc.join(', ') || '—'}</td>}
          {visible.includes('In-time') && <td>{g.inTime}</td>}
          <td><ActionMenu items={[{label:'Edit',onClick:()=>navigate(base+'/'+g.id)},{label:'Delete',destructive:true,onClick:()=>setRemove(g)}]}/></td>
        </tr>)}</tbody>
      </table>
      {!rows.length && <div className="py-12 text-center">
        <Users className="mx-auto mb-4 rounded-xl bg-blue-50 p-3 text-blue-700" size={48}/>
        <h2 className="text-sm font-medium">{data.groups.length ? 'No matching groups':'No groups yet'}</h2>
        {!data.groups.length && <p className="mx-auto mt-2 max-w-xs text-slate-500">Create a group to save its members, in-time and CC list together.</p>}
      </div>}
    </div>
    {remove && <ConfirmDialog open title="Delete group?" description={'Remove '+remove.name+' from attendance groups?'} destructive onCancel={()=>setRemove(undefined)}
      onConfirm={()=>{if(save({...data,groups:data.groups.filter(g=>g.id!==remove.id)})) setRemove(undefined)}}/>}
  </>;
}

function Contacts({label,list,set}:{label:string;list:string[];set:(v:string[])=>void}) {
  return <div className="space-y-2">
    <h3 className="font-semibold">{label==='CC'?label:'Managers'}</h3>
    {list.map((value,i)=><div key={i} className="flex items-center gap-2">
      <label className="att-input flex-1 text-slate-500">{label} {i+1}
        <input className="min-w-0 flex-1 text-slate-800 outline-none" list="contacts" placeholder="Search name, code or e-mail"
          value={value} onChange={e=>set(list.map((s,j)=>i===j?e.target.value:s))}/>
      </label>
      <button type="button" aria-label={'Remove '+label+' '+(i+1)} onClick={()=>set(list.filter((_,j)=>j!==i))}><Trash2 size={14}/></button>
    </div>)}
    <button type="button" className="flex items-center gap-1 p-2" onClick={()=>set([...list,''])}><Plus size={14}/>Add {label}</button>
  </div>;
}

function memberFields(e: Props['employees'][number]): Record<string,string> {
  return {'Emp code':e.employeeId,Name:getFullName(e),Designation:e.designation,Department:e.department,
    Manager:e.reportingManager,Location:e.workLocation,Client:e.clientName||'', 'Cost center':e.clientName||'',Email:e.email};
}

export function GroupForm({employees,data,save}:Props) {
  const {id} = useParams();
  const navigate = useNavigate();
  const existing = data.groups.find(g=>g.id===id);
  const [group,set] = useState<Group>(()=>existing ? {...existing,cc:[...existing.cc],managers:[...existing.managers]} :
    {id:'group-'+Date.now(),name:'',description:'',inTime:'10:00',cc:['','',''],managers:['','',''],members:[],copyManager:false});
  const [query,search] = useState('');
  const [only,toggle] = useState(false);
  const [error,fail] = useState('');
  const {controls,visible,values} = useControls(employees.length?Object.keys(memberFields(employees[0])):['Emp code','Name'],{
    Employee:{Designation:employees.map(e=>e.designation),Manager:employees.map(e=>e.reportingManager)},
    Organisation:{Department:employees.map(e=>e.department),Location:employees.map(e=>e.workLocation),Client:employees.map(e=>e.clientName||'')}
  },2);
  if(!existing && id!=='new') return <Navigate replace to={base}/>;
  const selected = new Set(group.members);
  const rows = employees.map(memberFields).filter(row=>(!only||selected.has(row['Emp code'])) && matches(query,...Object.values(row))
    && Object.entries(values).every(([k,v])=>!v||row[k]===v));
  const all = rows.length>0 && rows.every(row=>selected.has(row['Emp code']));
  function select(ids:string[],checked:boolean) {
    ids.forEach(key=>checked?selected.add(key):selected.delete(key));
    set({...group,members:[...selected]});
  }
  function submit() {
    const name = group.name.trim();
    if(!name) return fail('Enter a group name.');
    if(data.groups.some(g=>g.id!==group.id && g.name.toLowerCase()===name.toLowerCase())) return fail('Group name already exists.');
    function resolve(list:string[]) {
      return [...new Set(list.map(s=>s.trim()).filter(Boolean).map(s=>employees.find(e=>e.employeeId===s || getFullName(e)===s)?.email || s))];
    }
    const next = {...group,name,cc:resolve(group.cc),managers:resolve(group.managers)};
    if([...next.cc,...next.managers].some(s=>!/^\S+@[^@\s]+\.\S+$/.test(s))) return fail('Choose a contact or enter a valid email address.');
    const groups = existing ? data.groups.map(g=>g.id===id?next:g) : [...data.groups,next];
    if(save({...data,groups})) navigate(base,{replace:true});
  }
  return <form className="space-y-4" onSubmit={e=>{e.preventDefault();submit()}}>
    <p className="text-slate-500">Attendance / <Link to={base}>Groups</Link> / <strong className="text-slate-800">{existing?'Edit group':'New group'}</strong></p>
    <div className="att-card"><h2 className="att-title">Group details</h2>
      <div className="grid gap-4 p-5 md:grid-cols-[2fr_1fr_3fr]">
        <label className="att-field"><span>Group name <span className="text-red-600">*</span></span><input className="att-input" autoFocus required value={group.name} onChange={e=>set({...group,name:e.target.value})}/></label>
        <label className="att-field">In-time (late after)<input className="att-input" type="time" required value={group.inTime} onChange={e=>set({...group,inTime:e.target.value})}/></label>
        <label className="att-field">Description<input className="att-input" value={group.description} onChange={e=>set({...group,description:e.target.value})}/></label>
      </div>
    </div>
    <div className="att-card"><h2 className="att-title">CC and managers</h2>
      <datalist id="contacts">{employees.map(e=><option key={e.id} value={e.email}>{getFullName(e)} · {e.employeeId}</option>)}</datalist>
      <div className="grid gap-6 p-5 md:grid-cols-2">
        <Contacts label="CC" list={group.cc} set={cc=>set({...group,cc})}/>
        <Contacts label="Manager" list={group.managers} set={managers=>set({...group,managers})}/>
        <label><input type="checkbox" checked={group.copyManager} onChange={e=>set({...group,copyManager:e.target.checked})}/> Also CC each employee’s own reporting manager</label>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-3"><h2 className="text-sm font-medium">Members</h2>
      <span className="mr-auto text-slate-500">{rows.length} matching of {employees.length} employees</span>
      <button type="button" className="att-btn" onClick={()=>select(rows.map(r=>r['Emp code']),true)}>Select all {rows.length} matching</button>
      <button type="button" disabled={!selected.size} className="disabled:text-slate-400" onClick={()=>set({...group,members:[]})}>Clear selection</button>
    </div>
    <div className="att-bar">
      <SearchBox value={query} set={search} placeholder="Search code, name, designation, department or email"/>
      <label className="flex items-center gap-2"><input type="checkbox" role="switch" className="h-5 w-9 appearance-none rounded-full bg-slate-300 p-0.5 before:block before:size-4 before:rounded-full before:bg-white checked:bg-blue-600 checked:before:translate-x-4" checked={only} onChange={()=>toggle(!only)}/> Show selected only ({selected.size})</label>
      {controls}
    </div>
    <div className="att-card overflow-auto"><table className="att-table">
      <thead><tr><th><input type="checkbox" aria-label="Select matching" checked={all} ref={el=>{if(el) el.indeterminate=!all&&rows.some(r=>selected.has(r['Emp code']))}} onChange={()=>select(rows.map(r=>r['Emp code']),!all)}/></th>
        {visible.map(l=><th key={l}>{l}</th>)}</tr></thead>
      <tbody>{rows.map(row=><tr key={row['Emp code']}><td><input type="checkbox" aria-label={row.Name} checked={selected.has(row['Emp code'])} onChange={e=>select([row['Emp code']],e.target.checked)}/></td>
        {visible.map(l=><td key={l}>{row[l]||'—'}</td>)}</tr>)}</tbody>
    </table>{!rows.length && <p className="p-6 text-center">No matching employees</p>}</div>
    <footer className="att-bar sticky bottom-0 z-20 shadow-lg">
      <strong className="mr-auto">{selected.size} members selected</strong>
      {error && <span role="alert" className="text-red-600">{error}</span>}
      <Link className="att-btn" to={base}>Cancel</Link><button className="att-primary">Save</button>
    </footer>
  </form>;
}
