import { useState } from 'react';
import { Drawer } from '../ui/Drawer';
import type { LeaveData } from '../leave/leaveData';
import { marks, registerFor, type Entry, type Mark, type Props } from './data';
import { readRows } from './spreadsheet';

type UploadProps = Props & {leaves:LeaveData; close:()=>void};
type Update = {key:string; date:string; code:string; entry:Entry};

function parse(rows:string[][], {employees,data,leaves}:UploadProps) {
  const [header=[], ...body] = rows.filter(row=>row.some(v=>v?.trim()));
  const labels=header.map(v=>v.trim().toLowerCase());
  const id=labels.indexOf('code');
  const dates=labels.flatMap((date,i)=>/^\d{4}-\d\d-\d\d$/.test(date)?[{date,i}]:[]);
  const status=labels.indexOf('status');
  if(id<0 || (!dates.length && (status<0 || !labels.includes('date')))) {
    throw Error('Use an exported register or include Code, Date and Status columns.');
  }
  const roster=new Map(employees.map(e=>[e.employeeId,e]));
  const seen=new Set<string>();
  const updates:Update[]=[];
  for(const row of body) {
    const code=row[id]?.trim();
    const employee=roster.get(code);
    if(!employee) throw Error('Unknown employee code '+(code||'(empty)'));
    const fields=dates.length?dates:[{date:row[labels.indexOf('date')]?.trim(),i:status}];
    for(const {date,i} of fields) {
      const mark=row[i]?.trim().toUpperCase() as Mark;
      if(!mark && dates.length) continue;
      if(!Object.prototype.hasOwnProperty.call(marks,mark)) throw Error('Invalid status for '+code+' on '+date);
      if(!/^\d{4}-\d\d-\d\d$/.test(date)||isNaN(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)
        throw Error('Use YYYY-MM-DD dates for '+code);
      const key=code+':'+date;
      if(seen.has(key)) throw Error('Duplicate attendance for '+code+' on '+date);
      seen.add(key);
      const previous=registerFor(employee,[date],data,leaves).entries[0];
      const entry:Entry={status:mark,note:'Attendance upload'};
      if(mark===previous.status) Object.assign(entry,{start:previous.start,end:previous.end,shift:previous.shift,logger:previous.logger});
      if(!dates.length) {
        for(const [label,name] of [['in time','start'],['out time','end']] as const) {
          const time=row[labels.indexOf(label)]?.trim();
          if(!time) continue;
          if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error('Use HH:mm times for '+code);
          entry[name]=time;
        }
      }
      if(mark!==previous.status||entry.start!==previous.start||entry.end!==previous.end) updates.push({key,date,code,entry});
    }
  }
  return updates;
}

export function UploadAttendance(props:UploadProps) {
  const {data,save,close}=props;
  const [updates,setUpdates]=useState<Update[]>([]);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  async function inspect(file?:File) {
    setUpdates([]);
    setMessage('');
    if(!file) return;
    setBusy(true);
    try {
      const changes=parse(await readRows(file),props);
      setUpdates(changes);
      setMessage(changes.length ? 'Daily records to update — '+changes.length : 'No changes found.');
    } catch(error) {
      setMessage(error instanceof Error?error.message:'Unable to read attendance file.');
    } finally {setBusy(false)}
  }
  function apply() {
    const changes={...data.changes};
    const at=new Date().toISOString();
    for(const {key,entry} of updates) changes[key]=[{...entry,at},...(changes[key]||[])];
    if(save({...data,changes})) close();
  }
  return <Drawer open centered title="Upload Attendance" onClose={close} widthClass="max-w-lg"
    footer={<><button className="att-btn" onClick={close}>Cancel</button>
      <button className="att-primary" disabled={!updates.length} onClick={apply}>Apply changes</button></>}>
    <div className="space-y-3 text-xs leading-5">
      <p>Upload the exported CSV or Excel register with edited status codes. Leave cells blank to skip them. Changing a status replaces that day's punch details.</p>
      <p>For individual entries, use Code, Date, Status and optional In Time and Out Time columns. Enter dates and times as text in YYYY-MM-DD and HH:mm format.</p>
      <p>Valid codes include {Object.keys(marks).join(', ')}.</p>
      <input aria-label="Attendance file" type="file" accept=".csv,.xlsx" disabled={busy} onChange={e=>inspect(e.target.files?.[0])}/>
      <p role="status">{busy?'Checking file…':message}</p>
      {updates.slice(0,20).map(({key,date,code,entry})=><div key={key}>{code} · {date} · {entry.status} {entry.start} {entry.end}</div>)}
      {updates.length>20 && <p>Plus {updates.length-20} more</p>}
    </div>
  </Drawer>;
}
