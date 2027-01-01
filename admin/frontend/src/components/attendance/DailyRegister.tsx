import { useState, type CSSProperties } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronLeft, Download } from 'lucide-react';
import { getFullName } from '../../utils/formatters';
import { exportToCsv } from '../../utils/csvExport';
import { Pagination } from '../ui/Pagination';
import { loadLeaveData } from '../leave/leaveData';
import { SearchBox, useControls } from './Controls';
import { dates, marks, period, registerFor, type Mark, type Props, type Register } from './data';
import { downloadDetails, EmployeeDetails, weekday } from './EmployeeDetails';
import { UploadAttendance } from './UploadAttendance';
import { exportExcel } from './spreadsheet';

const statusOrder = ['Active','On Notice','Inactive'];
const moreFilters: Record<string,(entry:Register['entries'][number])=>boolean> = {
  'Late Login': day=>day.late,
  'Early Log Off': day=>Boolean(day.start && day.end && ['P','WFH'].includes(day.status) && day.worked<480),
  Holidays: day=>day.status==='H',
};

const widths: Record<string,number> = {'#':52,Employee:230,Department:150,'Emp Status':112};
const totals = ['Present','Absent','Leave','Late'] as const;

function Badge({code,late=false}:{code:Mark;late?:boolean}) {
  return <span className={'inline-block min-w-7 rounded-md px-1 py-0.5 text-center text-[11px] '+marks[code][1]+(late?' underline decoration-2 underline-offset-2':'')}>{code}</span>;
}

export function DailyRegister(props:Props) {
  const {employees,data}=props;
  const [params,setParams]=useSearchParams();
  const employee=employees.find(e=>e.employeeId===params.get('employee'));
  const [leaves]=useState(()=>loadLeaveData(employees));
  const [query,search]=useState('');
  const [page,setPage]=useState(1);
  const [size,setSize]=useState(25);
  const [preset,setPreset]=useState('This cycle');
  const [range,setRange]=useState(()=>period('This cycle'));
  const [menu,toggle]=useState('');
  const [more,setMore]=useState('');
  const [upload,setUpload]=useState(false);
  const days=dates(range);
  const {controls,visible,values}=useControls([...Object.keys(widths),...totals],{
    Employee:{Status:statusOrder,Gender:employees.map(e=>e.gender)},
    Organisation:{Department:employees.map(e=>e.department),Location:employees.map(e=>e.workLocation),
      Client:employees.map(e=>e.clientName||''),Group:data.groups.map(g=>g.name)}
  },2,()=>setPage(1));
  const filtered=employees.filter(e=>(getFullName(e)+' '+e.employeeId).toLowerCase().includes(query.trim().toLowerCase())
    && (!values.Department||values.Department===e.department) && (!values.Status||values.Status===e.employmentStatus)
    && (!values.Gender||values.Gender===e.gender) && (!values.Location||values.Location===e.workLocation)
    && (!values.Client||values.Client===e.clientName)
    && (!values.Group||data.groups.some(g=>g.name===values.Group&&g.members.includes(e.employeeId)))
    && (!more || registerFor(e,days,data,leaves).entries.some(moreFilters[more])))
    .sort((a,b)=>statusOrder.indexOf(a.employmentStatus)-statusOrder.indexOf(b.employmentStatus));
  const current=Math.min(page,Math.max(1,Math.ceil(filtered.length/size)));
  const start=(current-1)*size;
  const records=filtered.slice(start,start+size).map(e=>registerFor(e,days,data,leaves));
  const pinned=visible.filter(k=>k in widths);
  const summary=totals.filter(k=>visible.includes(k));
  function pinnedStyle(key:string) {
    const offset=pinned.slice(0,pinned.indexOf(key)).reduce((n,k)=>n+widths[k],0);
    return {width:widths[key],minWidth:widths[key],'--offset':offset+'px'} as CSSProperties;
  }
  function download(excel:boolean) {
    const rows=filtered.map(e=>registerFor(e,days,data,leaves));
    const headers = [
      {label:'Code',getValue:(r:Register)=>r.employee.employeeId},
      {label:'Employee',getValue:(r:Register)=>getFullName(r.employee)},
      {label:'Department',getValue:(r:Register)=>r.employee.department},
      {label:'Emp Status',getValue:(r:Register)=>r.employee.employmentStatus},
      ...days.map((label,i)=>({label,getValue:(r:Register)=>r.entries[i].status})),
      ...summary.map(label=>({label,getValue:(r:Register)=>r.totals[label]}))
    ];
    const filename='attendance-'+range.from;
    if(excel) void exportExcel(filename, [headers.map(h=>h.label), ...rows.map(r=>headers.map(h=>h.getValue(r)))]);
    else exportToCsv(filename+'.csv',headers.map(h=>({...h,key:h.label})),rows);
    toggle('');
  }
  const dateFields=<>
    <input aria-label="Start" type="date" className="att-input w-[150px]" value={range.from} onChange={e=>{setPreset('Custom');setRange({...range,from:e.target.value})}}/>
    to
    <input aria-label="End" type="date" className="att-input w-[150px]" value={range.to} onChange={e=>{setPreset('Custom');setRange({...range,to:e.target.value})}}/>
  </>;
  const invalid=<p role="alert" className="p-4 text-red-600">Choose a valid date range up to 366 days.</p>;
  if(employee) return <>
    <button className="mb-3 flex items-center gap-1 text-slate-500" onClick={()=>setParams({},{replace:true})}><ChevronLeft size={14}/> Back to attendance</button>
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="mr-auto text-lg font-semibold uppercase">{getFullName(employee)}</h2>
      {dateFields}
      <button className="att-btn" disabled={!days.length} onClick={()=>downloadDetails(registerFor(employee,days,data,leaves))}><Download size={14}/>Export CSV</button>
    </div>
    {days.length ? <EmployeeDetails {...props} record={registerFor(employee,days,data,leaves)}/> : invalid}
  </>;
  return <div className="flex h-full min-h-[470px] flex-col gap-3">
    <div className="att-bar att-register">
      <SearchBox placeholder="Search code or name" value={query} set={v=>{search(v);setPage(1)}}/>
      {dateFields}
      <select aria-label="Period" className="att-input" value={preset} onChange={e=>{
        setPreset(e.target.value);
        if(e.target.value!=='Custom') setRange(period(e.target.value));
      }}>{['This cycle','Last cycle','Daily','Weekly','Last week','Monthly','Last month','Custom'].map(p=><option key={p}>{p}</option>)}</select>
      {controls}
      {['Actions','More'].map(label=><div key={label} className="relative"
        onKeyDown={e=>{if(e.key==='Escape') toggle('')}}
        onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))toggle('')}}>
        <button className="att-btn" aria-expanded={menu===label} onClick={()=>toggle(menu===label?'':label)}>
          {label}{label==='More' && more && ' (1)'} <ChevronDown size={14}/>
        </button>
        {menu===label && <div className="att-menu">
          {label==='Actions' ? <>
            <button disabled={!filtered.length||!days.length} onClick={()=>download(false)}>Export CSV</button>
            <button disabled={!filtered.length||!days.length} onClick={()=>download(true)}>Export Excel</button>
            <button onClick={()=>{toggle('');setUpload(true)}}>Upload Attendance</button>
          </> : Object.keys(moreFilters).map(key=><button key={key} aria-pressed={key===more}
            className="aria-pressed:bg-blue-50 aria-pressed:text-blue-700"
            onClick={()=>{setMore(more===key?'':key);setPage(1);toggle('')}}>{key}</button>)}
        </div>}
      </div>)}
      {more && <button className="rounded bg-blue-50 px-2 py-1 text-blue-700" onClick={()=>setMore('')}>{more} ×</button>}
      {more==='Early Log Off' && <span>Present or WFH with both punches and less than 8 hours worked</span>}
    </div>
    {upload && <UploadAttendance {...props} leaves={leaves} close={()=>setUpload(false)}/>}
    <div className="flex flex-wrap gap-x-3 gap-y-1 px-1 text-[11px] text-slate-500">
      {(Object.keys(marks) as Mark[]).map(k=><span key={k}><Badge code={k}/> {marks[k][0]}</span>)}
      <span><Badge code="P" late/> Late login</span>
    </div>
    {!days.length ? invalid : <div className="att-card flex min-h-52 flex-1 flex-col overflow-hidden">
      <div className="flex-1 overflow-auto" key={current+query+more+JSON.stringify(values)}>
        <table className="att-table att-grid">
          <thead><tr>
            {pinned.map(k=><th key={k} className={k==='#'?'pinned !text-center':'pinned'} style={pinnedStyle(k)}>{k}</th>)}
            {days.map(d=><th key={d} className="min-w-[54px]" title={d}>{d.slice(-2)}<div className="text-[11px] text-slate-500">{weekday(d)}</div></th>)}
            {summary.map(k=><th key={k} className="min-w-[76px]">{k}</th>)}
          </tr></thead>
          <tbody>{records.map(({employee:e,entries,totals},i)=><tr key={e.id}>
            <td className="pinned !text-center" style={pinnedStyle('#')}><span className="rounded-md bg-slate-100 px-2 py-1 text-[11px]">{start+i+1}</span></td>
            <td className="pinned" style={pinnedStyle('Employee')}>
              <button className="block w-[220px] truncate text-left hover:text-blue-700" onClick={()=>setParams({employee:e.employeeId})}>
                <strong className="font-semibold uppercase">{getFullName(e)}</strong><div className="text-[11px]">{e.employeeId}</div>
              </button>
            </td>
            {visible.includes('Department') && <td className="pinned" style={pinnedStyle('Department')}><span className="block w-fit max-w-[140px] truncate rounded-full border bg-white px-2 text-[11px] text-slate-600" title={e.department}>{e.department||'—'}</span></td>}
            {visible.includes('Emp Status') && <td className="pinned border-r" style={pinnedStyle('Emp Status')}><span className={'rounded-full border px-2 py-0.5 text-[11px] '+(e.employmentStatus==='Active'?'border-green-200 bg-green-50 text-green-700':'')}>{e.employmentStatus}</span></td>}
            {entries.map(day=><td key={day.date} title={day.note||marks[day.status][0]}><Badge code={day.status} late={day.late}/></td>)}
            {summary.map(k=><td key={k} className={k==='Absent'&&totals[k]?'text-red-600':''}>{totals[k]}</td>)}
          </tr>)}</tbody>
        </table>
        {!records.length && <p className="sticky left-0 p-8 text-center">No matching employees</p>}
      </div>
      <Pagination numbered currentPage={current} totalItems={filtered.length} pageSize={size} onPageChange={setPage} onPageSizeChange={v=>{setSize(v);setPage(1)}}/>
    </div>}
  </div>;
}
