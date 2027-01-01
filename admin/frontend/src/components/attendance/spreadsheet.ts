import JSZip from 'jszip';

const sheetNS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function column(index:number):string {
  return (index>=26 ? column(Math.floor(index/26)-1) : '') + String.fromCharCode(65+index%26);
}

export async function exportExcel(name:string, rows:(string|number)[][]) {
  const zip = new JSZip();
  const relationship = (target:string, type:string) =>
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+relNS+'/'+type+'" Target="'+target+'"/></Relationships>';
  zip.file('[Content_Types].xml', `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
    <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  </Types>`);
  zip.file('_rels/.rels',relationship('xl/workbook.xml','officeDocument'));
  zip.file('xl/_rels/workbook.xml.rels',relationship('worksheets/sheet1.xml','worksheet'));
  zip.file('xl/workbook.xml','<workbook xmlns="'+sheetNS+'" xmlns:r="'+relNS+'"><sheets><sheet name="Attendance" sheetId="1" r:id="rId1"/></sheets></workbook>');
  const body = rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{
    const ref = column(j)+(i+1);
    if(typeof v==='number') return '<c r="'+ref+'"><v>'+v+'</v></c>';
    const text = v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    return '<c r="'+ref+'" t="inlineStr"><is><t>'+text+'</t></is></c>';
  }).join('')+'</row>').join('');
  zip.file('xl/worksheets/sheet1.xml','<worksheet xmlns="'+sheetNS+'"><sheetFormatPr defaultColWidth="15" defaultRowHeight="15"/><cols><col min="1" max="3" width="26" customWidth="1"/></cols><sheetData>'+body+'</sheetData></worksheet>');
  const file = await zip.generateAsync({type:'blob',compression:'DEFLATE',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name+'.xlsx';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}

async function workbookRows(file:File) {
  const zip = await JSZip.loadAsync(file);
  async function xml(path:string) {
    return new DOMParser().parseFromString(await zip.file(path)!.async('string'),'application/xml');
  }
  const path='xl/sharedStrings.xml';
  const strings=zip.file(path)?Array.from((await xml(path)).querySelectorAll('si'),s=>s.textContent||''):[];
  const sheet=await xml('xl/worksheets/sheet1.xml');
  return Array.from(sheet.querySelectorAll('sheetData > row'),row=>{
    const cells:string[]=[];
    for(const cell of Array.from(row.querySelectorAll('c'))) {
      const letters=cell.getAttribute('r')!.replace(/\d/g,'');
      const index=[...letters].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
      if(index<0||index>=16384) throw Error('Invalid Excel column.');
      const raw=cell.querySelector('v, is')?.textContent||'';
      cells[index]=cell.getAttribute('t')==='s'?strings[Number(raw)]:raw;
    }
    return cells;
  });
}

export async function readRows(file:File) {
  if(/\.xlsx$/i.test(file.name)) return workbookRows(file);
  if(!/\.csv$/i.test(file.name)) throw Error('Choose a CSV or XLSX file.');
  const text = (await file.text()).replace(/\r\n?/g,'\n')+'\n';
  const rows:string[][]=[];
  let row:string[]=[], field='', quoted=false;
  for(let i=0;i<text.length;i++) {
    const ch=text[i];
    if(ch==='"') {
      if(quoted && text[i+1]==='"') {field+='"';i++}
      else quoted=!quoted;
    } else if(!quoted && (ch===','||ch==='\n')) {
      row.push(field);
      field='';
      if(ch==='\n') {rows.push(row);row=[]}
    } else field+=ch;
  }
  if(quoted) throw Error('Unclosed quote in CSV.');
  return rows;
}
