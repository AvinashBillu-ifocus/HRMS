import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Eye, FileText, Pencil, Printer, Save, Send } from 'lucide-react';
import { clauses, currency, documents, fields, type Draft, type Field } from './templates';
import { LetterPages } from './LetterPages';
import './employment.css';
import './studio.css';

const tabs=['Agreement & Employee Details','Employment Agreement Terms','Annexure A – Remuneration','Annexure B – Employee Information'];
const firstPage=[0,0,9,11];

interface Props {
  initial:Draft;
  reference:string;
  save:(draft:Draft)=>void;
  back:()=>void;
  close:()=>void;
}

export function Editor({initial,reference,save,back,close}:Props) {
  const [draft,setDraft]=useState(initial);
  const [preview,setPreview]=useState(false);
  const [tab,setTab]=useState(0);
  const [page,go]=useState(0);
  const [message,setMessage]=useState('');
  const [generated,setGenerated]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const custom=draft.master.customPages;
  const modal=useRef<HTMLDialogElement>(null);
  const {values,checked}=draft;
  useLayoutEffect(()=>{
    const el=modal.current!;
    el.showModal();
    el.querySelector('h1')?.focus();
    return ()=>el.close();
  },[]);

  function change(patch:Partial<Draft>) {
    setDraft(prev=>({...prev,...patch}));
    setGenerated(false);
    setMessage('');
  }
  function group(title:string,keys:Field[],target:number,money=false) {
    return <section>
      <h2>{title}</h2>
      <fieldset disabled={preview} className="el-fields">
        {keys.map(key=>{
          const multiline=key.includes('address') || key==='ipr';
          const update=(value:string)=>change({values:{...values,[key]:value}});
          const date=key==='execution_date'||key==='offer_date';
          return <label key={key} className={multiline||key==='company_name'?'col-span-2':''}>
            {fields[key]}
            {multiline?<textarea className="el-input" value={values[key]} placeholder={fields[key]}
              onFocus={()=>go(target)} onChange={e=>update(e.target.value)}/>:
              <input className="el-input" type={date?'date':'text'} inputMode={money?'decimal':undefined}
                value={values[key]} placeholder={money?'INR':fields[key]} onFocus={()=>go(target)}
                onChange={e=>{
                  const value=e.target.value;
                  if(!money || /^\d*(\.\d{0,2})?$/.test(value.replace(/,/g,''))) update(value);
                }}
                onBlur={e=>{
                  const raw=e.target.value.replace(/,/g,'');
                  if(money && raw) update(Number.isFinite(Number(raw))?currency.format(Number(raw)):'');
                }}/>}
          </label>;
        })}
      </fieldset>
    </section>;
  }

  return createPortal(<dialog ref={modal} className="el-studio" aria-labelledby="el-title"
    onCancel={e=>{e.preventDefault();if(confirm) setConfirm(false); else back();}}>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b px-6 py-3">
      <div>
        <h1 id="el-title" tabIndex={-1} className="text-lg font-semibold outline-none">{preview?'Preview Employment Agreement':'Edit Employment Agreement'}</h1>
        <p className="mt-1 text-zinc-500">{[values.employee_name,values.designation,reference].filter(Boolean).join(' – ')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="el-btn" onClick={back}><ArrowLeft size={14}/>Back</button>
        <button className="el-btn" onClick={()=>setPreview(!preview)}>
          {preview?<><Pencil size={14}/>Edit</>:<><Eye size={14}/>Preview</>}
        </button>
        {!preview && <button className="el-btn primary" onClick={()=>{save(draft);setMessage('Changes saved for this employee in this session.')}}>
          <Save size={14}/>Save Changes</button>}
      </div>
    </div>
    <div className="el-split">
      <div className="flex min-h-0 min-w-0 flex-col border-r">
        {custom?<div className="min-h-0 flex-1 space-y-5 overflow-auto p-5">
          <h2>{draft.master.name}</h2>
          {custom.map((sheet,i)=>{
            const paragraphs=Array.from(sheet.querySelectorAll<HTMLElement>('[data-part]'));
            const content=paragraphs.map(p=>draft.edits[p.dataset.part!]??p.textContent).join(' ');
            const keys=(Object.keys(fields) as Field[]).filter(key=>content.includes('{{'+key+'}}'));
            return <section key={i} className="space-y-3">
              <button className="font-semibold text-blue-700" onClick={()=>go(i)}>Page {i+1}</button>
              {keys.length>0 && group('Agreement fields',keys,i)}
              {paragraphs.map((p,j)=>{
                const id=p.dataset.part!;
                return <label className="block" key={id}>Paragraph {j+1}
                  <textarea className="el-input !h-20 py-2" readOnly={preview} value={draft.edits[id]??p.textContent??''}
                    onFocus={()=>go(i)} onChange={e=>change({edits:{...draft.edits,[id]:e.target.value}})}/>
                </label>;
              })}
            </section>;
          })}
        </div>:<>
        <div className="el-tabs">
          {tabs.map((label,i)=><button key={label} aria-pressed={tab===i} onClick={()=>{setTab(i);go(firstPage[i])}}>{label}</button>)}
        </div>
        <div key={tab} className="min-h-0 flex-1 space-y-5 overflow-auto p-5">
          {tab===0 && <>
            {group('Agreement details',['execution_place','execution_date','offer_date'],0)}
            {group('Company details',['company_name','company_address','representative'],0)}
            {group('Employee details',['employee_name','designation','employee_id','band','job_family','father_name','address','phone'],0)}
            {group('Signatures',['signature_place','signatory'],8)}
          </>}
          {tab===1 && clauses.map(clause=><details key={clause.title} className="el-clause"
            onToggle={e=>{if(e.currentTarget.open) go(clause.page)}}>
            <summary>{clause.title}</summary>
            {clause.parts.map(part=><div key={part.id}>
              {part.text.split('{{offer_date}}').map((text,i)=>{
                const id=i?part.id+'-after':part.id;
                return <div key={id}>
                  {i>0 && <p className="py-2 text-blue-700">Offer letter date · {values.offer_date || 'Not entered'}</p>}
                  <textarea aria-label={clause.title+' paragraph '+id} readOnly={preview}
                    className="el-input" rows={Math.min(14,Math.ceil(text.length/58)+1)}
                    value={draft.edits[id]??text} onFocus={()=>go(part.page)}
                    onChange={e=>change({edits:{...draft.edits,[id]:e.target.value}})}/>
                </div>;
              })}
            </div>)}
          </details>)}
          {tab===2 && <>
            {group('Remuneration and allowance details · INR',['annual_basic','annual_hra','annual_flex','fixed_pay'],9,true)}
            {group('Salary breakdown · INR',['basic','hra','special_allowance','bonus','gross','annual_gross'],10,true)}
            {group('Company’s contribution · INR',['pf','esi','gratuity','mediclaim','contribution','monthly_ctc','salary'],10,true)}
          </>}
          {tab===3 && <>
            <p className="rounded-md bg-blue-50 p-3 text-blue-900">Notice Period after Resignation – 60 Days</p>
            {group('Employee information',['employee_name','employee_id','designation','phone','permanent_address','present_address','emergency_phone','email','pan','pf_number','ipr'],11)}
            {group('Bank account details',['bank','branch','account','ifsc','swift'],11)}
            <fieldset disabled={preview} className="grid gap-3">
              <legend className="mb-3 font-semibold">Copies of documents submitted by the employee</legend>
              {documents.map(doc=><label key={doc} className="flex items-center gap-2">
                <input type="checkbox" checked={checked.includes(doc)} onChange={e=>{
                  go(11);change({checked:e.target.checked?[...checked,doc]:checked.filter(d=>d!==doc)});
                }}/>{doc}
              </label>)}
            </fieldset>
          </>}
        </div>
        </>}
      </div>
      <LetterPages draft={draft} page={page} go={go}/>
    </div>
    <div className="flex flex-wrap items-center justify-end gap-2 border-t px-5 py-3">
      <span role="status" className="mr-auto text-emerald-700">{message}</span>
      <button className="el-btn" onClick={close}>Cancel</button>
      {generated?<button className="el-btn" onClick={()=>window.print()}><Printer size={14}/>Print / Save PDF</button>:
        <button className="el-btn" onClick={()=>{save(draft);setGenerated(true);setMessage('Employment agreement generated. Ready to print.')}}>
          <FileText size={14}/>Generate Employment Agreement</button>}
      <button className="el-btn primary" disabled={!generated} onClick={()=>setConfirm(true)}><Send size={14}/>Send Employment Agreement</button>
    </div>
    {confirm && <div className="absolute inset-0 grid place-items-center bg-black/40 p-4" onKeyDown={e=>{
      if(e.key==='Tab'){e.preventDefault();const buttons=e.currentTarget.querySelectorAll('button');buttons[document.activeElement===buttons[0]?1:0].focus()}
    }}>
      <div role="alertdialog" aria-label="Send Employment Agreement" className="max-w-md space-y-4 rounded-lg bg-white p-6 shadow-lg">
        <h2>Send Employment Agreement</h2>
        <p>Confirm the send simulation for {values.employee_name} {values.email && '('+values.email+')'}? No email will be delivered or employee status changed.</p>
        <div className="flex justify-end gap-2">
          <button autoFocus className="el-btn" onClick={()=>setConfirm(false)}>Cancel</button>
          <button className="el-btn primary" onClick={()=>{setConfirm(false);setMessage('Send confirmed in preview only. No email was sent.')}}>Confirm</button>
        </div>
      </div>
    </div>}
  </dialog>,document.body);
}
