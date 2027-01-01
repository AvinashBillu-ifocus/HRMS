import { useState } from 'react';
import { Drawer } from '../ui/Drawer';
import { fields, type Master } from './templates';

// Copy document content into inert fragments. Never attach uploaded stylesheets,
// external links or active elements to the HRMS document.
async function readDocx(file:File) {
  const {renderAsync}=await import('docx-preview');
  const container=document.createElement('div');
  await renderAsync(file,container,document.createElement('div'),{
    inWrapper:false,ignoreFonts:true,renderAltChunks:false,useBase64URL:true,ignoreLastRenderedPageBreak:false,
  });
  function copy(source:Element,parent:Node) {
    for(const child of Array.from(source.childNodes)) {
      if(child.nodeType===Node.TEXT_NODE) parent.appendChild(child.cloneNode());
      if(!(child instanceof HTMLElement)) continue;
      const tag=child.localName;
      if(['script','style','iframe','object'].includes(tag)) continue;
      if(!['p','span','table','tr','td','th','tbody','thead','b','i','u','br','img','sub','sup'].includes(tag)) {
        copy(child,parent);
        continue;
      }
      const node=document.createElement(tag);
      if(child instanceof HTMLImageElement) {
        if(!/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(child.src)) continue;
        node.setAttribute('src',child.src);
      }
      for(const prop of ['text-align','font-weight','font-style','text-decoration','font-size','color','background-color','width','height']) {
        const value=child.style.getPropertyValue(prop);
        if(value && !value.includes('url(')) node.style.setProperty(prop,value);
      }
      if(child instanceof HTMLTableCellElement) node.setAttribute('colspan',String(child.colSpan));
      parent.appendChild(node);
      copy(child,node);
    }
  }
  return Array.from(container.querySelectorAll('section.docx'),section=>{
    const page=document.createDocumentFragment();
    copy(section,page);
    return page;
  }).filter(page=>page.textContent?.trim() || page.querySelector('img'));
}

export function MasterDialog({upload,masters,save,cancel}:{
  upload:boolean;masters:Master[];save:(m:Master)=>void;cancel:()=>void;
}) {
  const [name,setName]=useState('');
  const [description,setDescription]=useState('');
  const [body,setBody]=useState('');
  const [file,setFile]=useState<File>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const action=upload?'Upload Document':'Create Master Template';
  async function submit() {
    if(masters.some(m=>m.name.toLowerCase()===name.trim().toLowerCase())) return setError('Choose a unique template name.');
    setBusy(true);
    try {
      const customPages:DocumentFragment[]=[];
      if(upload && file) customPages.push(...await readDocx(file));
      else if(body.trim()) {
        const page=document.createDocumentFragment();
        for(const line of body.trim().split(/\n/)) {
          const p=document.createElement('p');
          p.textContent=line;
          page.append(p);
        }
        customPages.push(page);
      }
      if(!customPages.length) throw Error();
      customPages.forEach((page,i)=>{
        page.querySelectorAll('p').forEach((p,j)=>{
          if(!p.textContent?.trim()) return;
          if(p.textContent.includes('{{') && !p.querySelector('img')) p.textContent=p.textContent;
          p.dataset.part=i+'-'+j;
        });
      });
      save({name:name.trim(),id:crypto.randomUUID(),version:1,description:description.trim()||file?.name||'',customPages});
    } catch {
      setError('Could not read the document. Choose a valid, unlocked DOCX with readable content.');
      setBusy(false);
    }
  }
  return <Drawer open centered title={action} subtitle="Templates stay in this session. Use placeholders for employee details."
    widthClass="max-w-xl" onClose={cancel} footer={<div className="el-actions">
      <button className="el-btn" onClick={cancel}>Cancel</button>
      <button className="el-btn primary" disabled={busy||!name.trim()||(upload?!file:!body.trim())} onClick={submit}>{busy?'Reading…':action}</button>
    </div>}>
    <fieldset className="grid gap-4 text-xs" disabled={busy}>
      {upload && <label>Word document (.docx)<input className="mt-2 block" type="file" accept=".docx" onChange={e=>{
        const next=e.target.files?.[0];
        setFile(next);setName(next?.name.replace(/\.docx$/i,'')||'');setError('');
      }}/></label>}
      <label>Template name<input className="el-input" value={name} onChange={e=>setName(e.target.value)}/></label>
      <label>Description<input className="el-input" value={description} onChange={e=>setDescription(e.target.value)}/></label>
      {!upload && <>
        <select aria-label="Append field" className="el-input" value="" onChange={e=>setBody(body+'{{'+e.target.value+'}}')}>
          <option value="" disabled>Append agreement field</option>
          {Object.entries(fields).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select>
        <label>Document content<textarea className="el-input !h-44 py-2" value={body} onChange={e=>setBody(e.target.value)}/></label>
      </>}
      <p className="text-slate-500">Use {'{{employee_name}}'}, {'{{designation}}'} or other agreement placeholders. Literal text is shared across candidates.</p>
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </fieldset>
  </Drawer>;
}
