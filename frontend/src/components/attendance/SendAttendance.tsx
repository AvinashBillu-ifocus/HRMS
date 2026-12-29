import { useState } from 'react';
import { Eye, Send, Users } from 'lucide-react';
import { formatDate, formatDateTime, getFullName } from '../../utils/formatters';
import { Drawer } from '../ui/Drawer';
import { AttendanceGrid } from './EmployeeDetails';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { loadLeaveData } from '../leave/leaveData';
import { dates, period, registerFor, type Props } from './data';

const mailDate = new Intl.DateTimeFormat('en-US',{month:'short',day:'2-digit',year:'numeric',timeZone:'UTC'});
const inHouse = 'All employees (in-house)';
const internalTeams = new Set(['Staffing - Support','Supporting Team','Management','Product Team','Sales & Marketing']);
const normalize = (s:string) => s.trim().toLowerCase().replace(/\s+/g,' ');

export function SendAttendance({employees,data,save}:Props) {
  const [id,choose] = useState('');
  const [report,setReport] = useState('Attendance report');
  const [preset,setPreset] = useState('Weekly');
  const [range,setRange] = useState(()=>period('Weekly'));
  const [manager,copyManager] = useState(false);
  const [cc,copyCC] = useState(false);
  const [selected,setSelected] = useState<string[]>([]);
  const [preview,setPreview] = useState<string[]>([]);
  const [index,setIndex] = useState(0);
  const [confirm,ask] = useState(false);
  const [leaves] = useState(()=>loadLeaveData(employees));
  const days = dates(range);
  const group = data.groups.find(g=>g.id===id);
  const members = employees.filter(e=>{
    if(id==='in-house') return e.employmentStatus==='Active' && internalTeams.has(e.department);
    return id==='all'||group?.members.includes(e.employeeId);
  });
  const available = members.filter(e=>e.email).map(e=>e.employeeId);
  const all = available.length>0 && available.length===selected.length;
  const disabled = !selected.length || !days.length;

  const recipients = members.map(employee=>{
    const name = normalize(employee.reportingManager || '');
    const matches = name ? employees.filter(m=>[getFullName(m),m.employeeId,m.email].some(value=>normalize(value)===name)) : [];
    const supervisor = matches.length===1 ? matches[0] : undefined;
    const address = supervisor?.email || (name.includes('@') ? name : '');
    const managers = [...(group?.managers||[])];
    if(manager && address) managers.push(address);
    const copies = [...(group?.cc||[])];
    if(cc) {
      for(const g of data.groups) {
        if(g.members.includes(employee.employeeId)) copies.push(...g.cc.slice(0,3));
      }
    }
    const unique = (values:string[])=>[...new Set(values.map(normalize).filter(v=>v && v!==normalize(employee.email)))];
    const ccList = unique([...managers,...copies]);
    const greeting = supervisor && ccList.includes(normalize(address)) ? getFullName(supervisor) : getFullName(employee);
    return {employee,managers:unique(managers),copies:unique(copies),ccList,greeting};
  });
  const current = recipients.find(r=>r.employee.employeeId===preview[index]);
  function showPreview(ids:string[]) {
    setIndex(0);
    setPreview(ids);
  }

  function send() {
    const targets = recipients.filter(r=>selected.includes(r.employee.employeeId));
    const batch = {confirmed:new Date().toISOString(),group:group?.name||(id==='in-house'?inHouse:'All employees'),report,period:preset,...range,
      recipients:targets.map(r=>r.employee.email),total:members.length,cc:[...new Set(targets.flatMap(r=>r.copies))],
      managers:[...new Set(targets.flatMap(r=>r.managers))],copyManager:manager};
    if(save({...data,history:[batch,...data.history]})) setSelected([]);
    ask(false);
  }

  return <div className="flex flex-col gap-4">
    <div className="att-card p-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="att-field">Group<select className="att-input" value={id} onChange={e=>{
          const key=e.target.value;
          choose(key);
          const chosen = data.groups.find(g=>g.id===key);
          copyManager(key==='in-house'||!!chosen?.copyManager);
          setSelected([]);
        }}>
          <option value=""/><option value="in-house">{inHouse}</option><option value="all">All employees</option>
          {data.groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
        </select></label>
        <label className="att-field">Report<select className="att-input" value={report} onChange={e=>setReport(e.target.value)}>
          <option>Attendance report</option><option>Late login report</option>
        </select></label>
        <label className="att-field">Period<select className="att-input" value={preset} onChange={e=>{
          setPreset(e.target.value);
          if(e.target.value!=='Custom') setRange(period(e.target.value));
        }}>{['Daily','Weekly','Last week','Monthly','Last month','This cycle','Last cycle','Custom'].map(p=><option key={p}>{p}</option>)}</select></label>
        {(['from','to'] as const).map(k=><label key={k} className="att-field">{k==='from'?'Start':'End'}
          <input type="date" className="att-input" value={range[k]} onChange={e=>{setPreset('Custom');setRange({...range,[k]:e.target.value})}}/></label>)}
      </div>
      {!days.length && <p role="alert" className="mt-2 text-red-600">Choose a valid range up to 366 days.</p>}
      <div className="mt-4 border-t border-slate-200 pt-4">
        <p>CC (each e-mail goes to the employee)</p>
        <div className="mt-2 flex flex-wrap gap-6">
          <label><input type="checkbox" checked={manager} onChange={()=>copyManager(!manager)}/> Each person's reporting manager</label>
          <label><input type="checkbox" checked={cc} onChange={()=>copyCC(!cc)}/> Each person's CC 1–3</label>
        </div>
        {group && <p className="mt-3 text-slate-500">Group CC and managers · {[...group.cc,...group.managers].join(', ')||'None'}</p>}
      </div>
    </div>
    <div className="att-card overflow-hidden">
      <div className="att-title flex flex-wrap items-center gap-2">
        <h2 className="mr-auto">Employees{members.length>0 && ' · '+selected.length+' of '+members.length+' selected'}</h2>
        {members.length>0 && <>
          <button className="att-btn !h-8" disabled={disabled} onClick={()=>showPreview(selected)}><Eye size={14}/>Preview mail</button>
          <button className="att-primary !h-8" disabled={disabled} onClick={()=>ask(true)}><Send size={14}/>Send</button>
        </>}
      </div>
      {!members.length ? <div className="flex items-center justify-center gap-2 py-9 text-slate-500">
        <Users size={28} className="rounded-full bg-slate-100 p-1.5"/>{id?'No employees in this group.':'Pick a group to see its employees.'}
      </div> : <div className="overflow-x-auto">
        <table className="att-table">
          <thead><tr>
            <th className="w-12 text-center"><input type="checkbox" aria-label="Select all employees" checked={all}
              ref={el=>{if(el)el.indeterminate=!all && selected.length>0}} onChange={()=>setSelected(all?[]:available)}/></th>
            <th className="w-[14%]">Code</th><th className="w-1/4">Name</th><th className="w-1/4">To</th><th>CC</th><th aria-label="Preview" className="w-24"/>
          </tr></thead>
          <tbody>{recipients.map(({employee:e,ccList})=><tr key={e.id}>
            <td className="text-center"><input type="checkbox" aria-label={getFullName(e)} disabled={!e.email} checked={selected.includes(e.employeeId)}
              onChange={event=>setSelected(event.target.checked?[...selected,e.employeeId]:selected.filter(key=>key!==e.employeeId))}/></td>
            <td className="whitespace-nowrap">{e.employeeId}</td><td>{getFullName(e)}</td><td>{e.email||'No email'}</td>
            <td>{ccList.join(', ')||'—'}</td>
            <td><button className="hover:text-blue-700 hover:underline disabled:opacity-50" disabled={!days.length}
              onClick={()=>showPreview([e.employeeId])}>Preview</button></td>
          </tr>)}</tbody>
        </table>
      </div>}
    </div>
    {current && <Drawer open title="Preview" widthClass="max-w-[720px]" onClose={()=>setPreview([])}
      footer={preview.length>1 ? <>
        <button className="att-btn" disabled={!index} onClick={()=>setIndex(index-1)}>Previous</button>
        <span>{index+1} of {preview.length}</span>
        <button className="att-btn" disabled={index===preview.length-1} onClick={()=>setIndex(index+1)}>Next</button>
      </> : undefined}>
      <MailPreview name={getFullName(current.employee)} email={current.employee.email} greeting={current.greeting}
        copies={current.ccList} periodName={preset} report={report} record={registerFor(current.employee,days,data,leaves)}/>
    </Drawer>}
    <div className="att-card"><h2 className="att-title">Send history</h2>
      <div className="overflow-auto p-5"><table className="att-table">
        <thead><tr>{['Confirmed','Group','Type','Period','Sent / total','Status'].map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>{data.history.map(b=><tr key={b.confirmed}><td>{formatDateTime(b.confirmed)}</td><td>{b.group}</td><td>{b.report}</td>
          <td>{formatDate(b.from)} – {formatDate(b.to)}</td><td>{b.recipients.length} / {b.total}</td><td>Simulated</td></tr>)}</tbody>
      </table>{!data.history.length && <p className="p-4 text-center text-slate-500">No reports sent yet</p>}</div>
    </div>
    <ConfirmDialog open={confirm} title="Simulate sending attendance?" description={'Record '+selected.length+' reports in local send history? No emails will be sent.'} onCancel={()=>ask(false)} onConfirm={send}/>
  </div>;
}

function MailPreview({name,email,greeting,copies,periodName,report,record}:{
  name:string; email:string; greeting:string; copies:string[]; periodName:string; report:string; record:ReturnType<typeof registerFor>;
}) {
  const late = report==='Late login report';
  const entries = late ? record.entries.filter(day=>day.late) : record.entries;
  const periodLabel = periodName==='Last month'?'Monthly':periodName==='Last week'?'Weekly':
    periodName.endsWith('cycle')?'Cycle':periodName;
  const title = periodLabel+(late?' Late Login Report':' Attendance Report');
  const date = (i:number)=>mailDate.format(new Date(record.entries[i].date));
  const span = date(0)+' to '+date(record.entries.length-1);
  return <div className="text-[13px] leading-5">
    <dl className="mb-4 grid grid-cols-[70px_minmax(0,1fr)] gap-y-1 break-words">
      <dt className="font-semibold">To</dt><dd>{email||'No email'}</dd>
      <dt className="font-semibold">CC</dt><dd>{copies.join(', ')||'—'}</dd>
      <dt className="font-semibold">Subject</dt><dd>{title} for {name} - {span}</dd>
    </dl>
    <article className="att-mail space-y-4 rounded-lg border border-slate-200 px-4 py-7 text-[13px] leading-[21px] text-neutral-800">
      <p>Dear {greeting},</p>
      <p>Please find below the complete {title.toLowerCase()} for {name} for the period {span}.</p>
      <h3>{late?'Late Login Details':'Complete Attendance Details'}</h3>
      {entries.length ? <AttendanceGrid entries={entries}/> : <p>No late logins during this period.</p>}
      {!late && <p>This report includes all attendance data including working days, holidays, and team logger hours.</p>}
      <p>Best regards,<br/>HR Department</p>
    </article>
  </div>;
}
