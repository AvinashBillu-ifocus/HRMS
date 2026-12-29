import { useState } from 'react';
import { formatDate, formatDateTime } from '../../utils/formatters';
import { Drawer } from '../ui/Drawer';
import { exportToCsv } from '../../utils/csvExport';
import { duration, marks, minutes, type Entry, type Mark, type Props, type Register } from './data';

type Day = Register['entries'][number];
const shortDay = new Intl.DateTimeFormat('en',{weekday:'short',timeZone:'UTC'});
const month = new Intl.DateTimeFormat('en',{month:'short',timeZone:'UTC'});
export function weekday(date:string) { return shortDay.format(new Date(date)) }

const rows:Record<string,(day:Day)=>string|undefined>={
  Day:d=>weekday(d.date),Shift:d=>d.shift,'In Time':d=>d.start,'Out Time':d=>d.end,
  Duration:d=>d.start&&d.end?duration(d.worked):'-',Status:d=>d.status==='NA'?'-':d.status,'Team Logger':d=>d.logger
};

export function downloadDetails({employee,entries}:Register) {
  exportToCsv('attendance-'+employee.employeeId+'-'+entries[0].date+'.csv', [
    {key:'date',label:'Date',getValue:(day:Day)=>day.date},
    ...Object.entries(rows).map(([label,value])=>({key:label,label,getValue:(day:Day)=>value(day)||''})),
    {key:'late',label:'Late login',getValue:(day:Day)=>day.late?'Yes':'No'}
  ],entries);
}

export function EmployeeDetails({record,data,save}:Props & {record:Register}) {
  const {entries,employee,groups,deadline,totals,wfh,office,logger}=record;
  const [active,open]=useState<Day>();
  return <>
    <p>{employee.employeeId} · Division <strong>{employee.department}</strong> · Group <strong>{groups.map(g=>g.name).join(', ')||'—'}</strong> · In-time <strong>{deadline}</strong></p>
    <div className="my-3 flex flex-wrap gap-3 text-slate-500">
      {formatDate(entries[0].date)} – {formatDate(entries[entries.length-1].date)}
      {Object.entries({...totals,WFH:wfh,'Total office hours':office,'Team Logger hours':logger}).map(([k,v])=><span key={k}>{k} <strong className="text-slate-800">{v}</strong></span>)}
    </div>
    <h3 className="mb-2 text-sm font-semibold">Complete Attendance Details</h3>
    <AttendanceGrid entries={entries} open={open}/>
    <p className="mt-2 text-[11px] text-slate-500">Underlined red in-time indicates a late login. Red Team Logger hours are below 8 hours. Hover over leave for its type or click a day for punches, change history and overrides.</p>
    {active && <DayEditor day={active} close={()=>open(undefined)} submit={entry=>{
      const key=employee.employeeId+':'+active.date;
      const history=[{...entry,at:new Date().toISOString()},...active.changes];
      if(save({...data,changes:{...data.changes,[key]:history}})) open(undefined);
    }}/>}
  </>;
}

function DayEditor({day,close,submit}:{day:Day;close:()=>void;submit:(entry:Entry)=>void}) {
  const [draft,set]=useState<Entry>({status:day.status,shift:day.shift,start:day.start,end:day.end,logger:day.logger,note:day.note});
  return <Drawer centered open title={'Attendance · '+formatDate(day.date)} onClose={close} widthClass="max-w-md"
    footer={<><button className="att-btn" onClick={close}>Cancel</button><button className="att-primary" onClick={()=>submit(draft)}>Save override</button></>}>
    <p className="mb-4 text-xs">Punches · {day.start||'—'} – {day.end||'—'}</p>
    <div className="grid grid-cols-2 gap-3 text-xs">
      <label className="att-field">Status<select className="att-input" value={draft.status} onChange={e=>set({...draft,status:e.target.value as Mark})}>
        {Object.entries(marks).map(([k,[label]])=><option key={k} value={k}>{label}</option>)}
      </select></label>
      {([['shift','Shift'],['start','In Time'],['end','Out Time'],['logger','Team Logger'],['note','Note']] as const).map(([key,label])=>
        <label className="att-field" key={key}>{label}<input className="att-input" type={key==='shift'||key==='note'?'text':'time'} value={draft[key]||''} onChange={e=>set({...draft,[key]:e.target.value})}/></label>)}
    </div>
    <h3 className="my-3 font-medium">Change history</h3>
    {day.changes.length?day.changes.map(c=><p key={c.at} className="mb-2 text-xs">{formatDateTime(c.at)} · {c.status} · {c.start||'—'} – {c.end||'—'} · {c.note}</p>):'No overrides yet'}
  </Drawer>;
}

export function AttendanceGrid({entries,open}:{entries:Day[];open?:(day:Day)=>void}) {
  return (
    <div className="overflow-auto">
      <table className="att-detail w-full border-separate border-spacing-0 border-l border-slate-200 bg-white text-[11px]">
        <thead><tr><th>Category</th>{entries.map(d=><th key={d.date} className={open?"min-w-[55px]":"min-w-[43px]"}>
          {open ? <button aria-label={'Open '+d.date} onClick={()=>open(d)}>{d.date.slice(-2)}-{month.format(new Date(d.date))}</button> : d.date.slice(-2)+'-'+month.format(new Date(d.date))}
        </th>)}</tr></thead>
        <tbody>{Object.entries(rows).map(([label,value])=><tr key={label}><th>{label}</th>
          {entries.map(d=><td key={d.date} title={open ? d.note||d.date : d.date} onClick={open ? ()=>open(d) : undefined}
            className={(open?'cursor-pointer hover:bg-blue-50 ':'')+(label==='In Time'&&d.late?'font-semibold text-red-600 underline':
              label==='Team Logger'&&d.logger&&minutes(d.logger)<480?'font-semibold text-red-600':
              label==='Status'?marks[d.status][1].split(' ')[1]+' font-semibold':label==='Day'?'font-semibold':'')}>
            {value(d)||'-'}
          </td>)}
        </tr>)}</tbody>
      </table>
    </div>
  );
}
