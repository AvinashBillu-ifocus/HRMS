import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SlidersHorizontal, Search } from 'lucide-react';
import { ColumnSelector } from '../ui/ColumnSelector';

export function SearchBox({ value, set, placeholder }: {value:string; set:(s:string)=>void; placeholder:string}) {
  return <label className="att-input flex-[1_1_245px] focus-within:ring-1 focus-within:ring-blue-500">
    <Search size={15} className="text-slate-500"/>
    <input className="min-w-0 flex-1 outline-none" type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={e=>set(e.target.value)} />
  </label>;
}

type Values = Record<string,string>;
type Sections = Record<string,Record<string,string[]>>;

function Filters({sections,values,apply}:{sections:Sections;values:Values;apply:(values:Values)=>void}) {
  const [open,toggle] = useState(false);
  const [draft,setDraft] = useState(values);
  const [query,search] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const count = Object.values(values).filter(Boolean).length;
  const groups = Object.entries(sections).map(([title,fields])=>({
    title, fields:Object.entries(fields).filter(([label])=>label.toLowerCase().includes(query.trim().toLowerCase()))
  })).filter(group=>group.fields.length);

  function close() {
    toggle(false);
    trigger.current?.focus({preventScroll:true});
  }
  useLayoutEffect(()=>{
    if(!open) return;
    const button=trigger.current!;
    const box=popup.current!;
    function position() {
      const rect=button.getBoundingClientRect();
      const below=window.innerHeight-rect.bottom-16;
      const above=rect.top-16;
      const flip=below<350 && above>below;
      const height=Math.min(window.innerHeight-20, Math.max(280,flip?above:below));
      box.style.maxHeight=height+'px';
      box.style.left=Math.max(10,Math.min(rect.left,window.innerWidth-box.offsetWidth-10))+'px';
      box.style.top=flip?'auto':Math.min(rect.bottom+6,window.innerHeight-height-10)+'px';
      box.style.bottom=flip?Math.min(window.innerHeight-rect.top+6,window.innerHeight-height-10)+'px':'auto';
    }
    function outside(event:PointerEvent) {
      if(!box.contains(event.target as Node) && !button.contains(event.target as Node)) toggle(false);
    }
    position();
    box.querySelector('input')?.focus({preventScroll:true});
    window.addEventListener('resize',position);
    window.addEventListener('scroll',position,true);
    document.addEventListener('pointerdown',outside);
    return ()=>{
      window.removeEventListener('resize',position);
      window.removeEventListener('scroll',position,true);
      document.removeEventListener('pointerdown',outside);
    };
  },[open]);

  return <>
    <button type="button" ref={trigger} aria-expanded={open} aria-haspopup="dialog"
      className="att-btn gap-1.5 font-normal text-slate-800"
      onClick={()=>{setDraft(values);search('');toggle(!open)}}>
      <SlidersHorizontal size={14} className="text-neutral-600"/> Filters
      {count>0 && <span className="min-w-4 rounded-full bg-blue-600 px-1 text-[10px] font-semibold text-white">{count}</span>}
    </button>
    {open && createPortal(
      <div ref={popup} role="dialog" aria-label="Filters" onKeyDown={e=>{if(e.key==='Escape') close()}}
        className="fixed z-[80] flex w-[520px] max-w-[calc(100vw-20px)] flex-col rounded-lg border border-neutral-200 bg-white text-xs text-neutral-800 shadow-xl">
        <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
          <strong className="text-sm font-semibold text-neutral-900">Filters</strong>
          <button type="button" className="font-medium text-neutral-500 hover:text-neutral-900"
            onClick={()=>{setDraft({});apply({});search('')}}>Clear all</button>
        </div>
        <label className="relative mx-4 mb-2 mt-3">
          <Search size={14} className="absolute left-3 top-2 text-neutral-400"/>
          <input type="search" placeholder="Add filter: find a filter by name" aria-label="Find a filter by name"
            className="w-full rounded-md border border-blue-500 py-1.5 pl-8 pr-3 placeholder:text-neutral-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
            value={query} onChange={e=>search(e.target.value)}/>
        </label>
        <div className="max-h-[380px] divide-y divide-neutral-100 overflow-y-auto overscroll-contain px-4">
          {groups.map(({title,fields})=><section key={title} className="py-4 first:pt-2">
            <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">{title}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {fields.map(([label,choices])=>{
                const options=[...new Set(choices.filter(Boolean))];
                if(label!=='Status') options.sort();
                return <label key={label} className="min-w-0 font-medium text-neutral-700">{label}
                  <select aria-label={label} value={draft[label]||''} onChange={e=>setDraft({...draft,[label]:e.target.value})}
                    className="mt-1 block w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 font-normal focus:border-blue-600 focus:outline-none">
                    <option value="">All</option>
                    {options.map(option=><option key={option}>{option}</option>)}
                  </select>
                </label>;
              })}
            </div>
          </section>)}
          {!groups.length && <p className="py-4 text-neutral-500">No matching filters</p>}
        </div>
        <div className="flex justify-end gap-2 rounded-b-lg border-t border-neutral-200 bg-neutral-50 px-4 py-2.5">
          <button type="button" className="rounded border border-neutral-300 bg-white px-3 py-1.5" onClick={close}>Cancel</button>
          <button type="button" className="rounded bg-blue-600 px-4 py-1.5 font-semibold text-white hover:bg-blue-700"
            onClick={()=>{apply(draft);close()}}>Apply</button>
        </div>
      </div>, document.body)}
  </>;
}

export function useControls(labels:string[], sections:Sections, required=1, onApply?:()=>void) {
  const [hidden, hide] = useState<string[]>([]);
  const [values, set] = useState<Values>({});
  const visible = labels.filter(l=>!hidden.includes(l));
  const controls = <>
    <Filters sections={sections} values={values} apply={next=>{set(next);onApply?.()}}/>
    <ColumnSelector columns={labels.map((label,i)=>({key:label,label,required:i<required}))} visibleKeys={visible}
      onToggle={key=>hide(hidden.includes(key)?hidden.filter(l=>l!==key):[...hidden,key])}/>
  </>;
  return {controls,visible,values};
}
