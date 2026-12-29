import type { JoiningCandidate } from '../../types/hrms';
import { formatDate, getFullName } from '../../utils/formatters';
import agreement from './agreement.html?raw';

export const name='iFocus Systec Employment Agreement';
export const documents=['Passport','Driver’s License','PAN Card','Aadhar Card','Last Relieving Letter'];
export const fields={
  execution_place:'Agreement execution place', execution_date:'Agreement execution date', offer_date:'Offer letter date',
  company_name:'Company legal name', company_address:'Company office address', representative:'Company representative',
  employee_name:'Employee name', designation:'Designation', employee_id:'Employee code', band:'Band level',
  job_family:'Job family', father_name:'Father name', address:'Address', phone:'Phone number',
  signature_place:'Place of signing', signatory:'Employer’s name',
  annual_basic:'Basic salary', annual_hra:'HRA', annual_flex:'Flexi Basket / Special Allowance / Bonus', fixed_pay:'Fixed pay',
  basic:'Basic + DA', hra:'HRA', special_allowance:'Special allowance', bonus:'Bonus', gross:'Gross salary',
  annual_gross:'Annual gross salary', pf:'Provident fund', esi:'ESI', gratuity:'Gratuity', mediclaim:'Mediclaim insurance',
  contribution:"Company’s contribution", monthly_ctc:'Total monthly CTC', salary:'Total annual CTC',
  permanent_address:'Permanent address', present_address:'Present address', emergency_phone:'Emergency contact number',
  email:'E-mail ID', pan:'PAN number', pf_number:'Provident fund number, if available', ipr:'IPR applied / owned by the employee',
  bank:'Name of the bank', branch:'Branch name', account:'Account number', ifsc:'IFS code', swift:'SWIFT code',
};
export type Field=keyof typeof fields;
export interface Master {
  id:string;
  name:string;
  description:string;
  version:number;
  customPages?:DocumentFragment[];
}
export const original:Master={
  id:'ifocus',name,version:1,
  description:'Official employment agreement with employee details, employment terms, remuneration and both annexures.',
};
export type Draft={
  master:Master;
  values:Record<Field,string>;
  checked:string[];
  edits:Record<string,string>;
};
export const currency=new Intl.NumberFormat('en-IN',{maximumFractionDigits:2});
const amount=(n?:number)=>n!=null && Number.isFinite(n)?currency.format(n):'';

export function candidateDraft(c:JoiningCandidate,master:Master):Draft {
  const d=c.offerDraft;
  const gross=d && d.basic+d.hra+d.specialAllowance+d.bonus;
  const contribution=d && d.pf+d.esi+d.gratuity+d.mediclaim;
  const annual=amount(gross!=null?gross*12:undefined);
  return {master,checked:[],edits:{},values:{
    execution_place:'Bengaluru',execution_date:'',offer_date:c.offerLetterDate?.slice(0,10) || '',
    company_name:'M/s.IFOCUS SYSTEC (INDIA) PRIVATE LIMITED',
    company_address:'3rd Floor, No 13, “UDN Altius”, 100 Feet Ring Road, JP Nagar 6th Phase, Bengaluru-560 078',
    representative:'its officer concerned',signatory:'Agamya Ruben',signature_place:'',
    employee_name:getFullName(c),designation:c.designation,employee_id:c.employeeId || '',band:'',job_family:'',
    father_name:c.fatherName,address:[c.addressLine1,c.addressLine2,c.city,c.state,c.pinCode].filter(Boolean).join(', '),
    phone:c.phone,email:c.email,permanent_address:'',present_address:'',emergency_phone:'',pan:'',pf_number:'',ipr:'',
    bank:'',branch:'',account:'',ifsc:'',swift:'',
    annual_basic:amount(d && d.basic*12),annual_hra:amount(d && d.hra*12),
    annual_flex:amount(d && (d.specialAllowance+d.bonus)*12),fixed_pay:annual,
    basic:amount(d?.basic),hra:amount(d?.hra),special_allowance:amount(d?.specialAllowance),bonus:amount(d?.bonus),
    gross:amount(gross),annual_gross:annual,pf:amount(d?.pf),esi:amount(d?.esi),gratuity:amount(d?.gratuity),
    mediclaim:amount(d?.mediclaim),contribution:amount(contribution),
    monthly_ctc:amount(gross!=null && contribution!=null?gross+contribution:undefined),salary:amount(c.annualCtc),
  }};
}

// Page divisions follow the twelve letterheads in Employeement Letter.docx.
// Index the legal paragraphs once so edits stay attached to their source page.
export const clauses:{title:string;page:number;parts:{id:string;text:string;page:number}[]}[]=[];
export const pages=agreement.split('<!-- page -->').map((html,page)=>{
  const source=document.createElement('template');
  source.innerHTML=html.trim();
  source.content.querySelectorAll('h3,p').forEach((el,index)=>{
    const text=el.textContent || '';
    if(el.matches('h3') && /^\d+\.? /.test(text)) clauses.push({title:text,page,parts:[]});
    if(!clauses.length || page>=9 || el.matches('h3') || text.startsWith('I, {{employee_name}}')) return;
    if(page===8 && clauses.length===15 && (text.startsWith('Place:') || text.includes('Name and Signature:'))) return;
    const id=page+'-'+index;
    el.setAttribute('data-part',id);
    clauses[clauses.length-1].parts.push({id,text,page});
  });
  return source.content;
});

export function renderPage(page:number,draft:Draft) {
  const copy=document.createElement('div');
  copy.append((draft.master.customPages || pages)[page].cloneNode(true));
  copy.querySelectorAll<HTMLElement>('[data-part]').forEach(el=>{
    const id=el.dataset.part!;
    if(draft.master.customPages) {
      if(draft.edits[id]!=null) el.textContent=draft.edits[id];
      return;
    }
    const parts=el.textContent!.split('{{offer_date}}');
    el.textContent=parts.map((text,i)=>draft.edits[i?id+'-after':id]??text).join('{{offer_date}}');
  });
  // Only the template supplies markup. All user input is plain text.
  const walker=document.createTreeWalker(copy,NodeFilter.SHOW_TEXT);
  while(walker.nextNode()) {
    const node=walker.currentNode;
    if(!node.textContent?.includes('{{')) continue;
    node.textContent=node.textContent.replace(/\{\{(\w+)\}\}/g,(_,key:Field|'documents')=>{
      if(key==='documents') return documents.map(doc=>(draft.checked.includes(doc)?'☑ ':'☐ ')+doc).join('\n');
      if(!Object.prototype.hasOwnProperty.call(fields,key)) return _;
      const value=draft.values[key]?.trim();
      if(!value) return '________________';
      return key==='execution_date'||key==='offer_date'?formatDate(value):value;
    });
  }
  return copy.innerHTML;
}
