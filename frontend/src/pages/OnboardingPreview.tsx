import { useEffect, useRef, useState } from 'react';
import { onboardingFormUrl } from '../templates/onboardingForms';
import { getFileFromStore } from '../services/fileStore';
import { readWorkbook, type Workbook } from '../services/onboardingWorkbook';

const browserTypes: Record<string, string> = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', txt: 'text/plain',
};

export default function OnboardingPreview() {
  const params = new URLSearchParams(window.location.search);
  const fileId = params.get('fileId');
  const template = params.get('file') || '';
  const [source, setSource] = useState<{ name: string; url: string; inline: boolean }>();
  const word = useRef<HTMLDivElement>(null);
  const [book, setBook] = useState<Workbook>();
  const [active, setActive] = useState(0);
  const [message, setMessage] = useState('Opening document…');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let objectUrl: string | undefined;
    async function open() {
      const stored = fileId ? await getFileFromStore(fileId) : null;
      if (signal.aborted) return;
      if (fileId && !stored) throw new Error();
      const name = stored?.name || template;
      const extension = name.split('.').pop()?.toLowerCase() || '';
      const mime = browserTypes[extension];
      if (stored) {
        objectUrl = URL.createObjectURL(stored.blob.slice(0, stored.size, mime || 'application/octet-stream'));
      }
      const url = objectUrl || onboardingFormUrl(name);
      if (!url) throw new Error();
      setSource({ name, url, inline: Boolean(mime) });
      document.title = name;
      if (mime) {
        setMessage('');
        return;
      }
      if (!/\.(docx|xlsx)$/i.test(name)) throw new Error();
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error();
      const data = await response.arrayBuffer();
      if (/\.xlsx$/i.test(name)) {
        const workbook = await readWorkbook(data);
        if (!signal.aborted) setBook(workbook);
      } else {
        const { renderAsync } = await import('docx-preview');
        const container = document.createElement('div');
        await renderAsync(data, container, undefined, {
          className: 'word-form', useBase64URL: true, renderAltChunks: false,
        });
        if (!signal.aborted) word.current?.replaceChildren(container);
      }
      if (!signal.aborted) setMessage('');
    }
    open().catch(() => {
      if (!signal.aborted) setMessage('Preview unavailable. Download the original to open it.');
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fileId, template]);

  return (
    <main className="flex h-screen flex-col bg-neutral-100">
      <header className="flex items-center justify-between gap-4 border-b bg-white px-5 py-3">
        <h1 className="truncate text-sm font-semibold">{source?.name}</h1>
        {source && <a className="shrink-0 rounded bg-blue-600 px-3 py-2 text-xs text-white" href={source.url} download={source.name}>
          Download original
        </a>}
      </header>
      {message && <p className="p-5 text-center">{message}</p>}
      {source?.inline && <iframe title={source.name} src={source.url} className="w-full flex-1" />}
      <div ref={word} className="overflow-auto" />
      {book && <>
        <div key={active} className="flex-1 overflow-auto p-4">
          <table className="mx-auto table-fixed border-collapse bg-white text-xs" style={{ width: book[active].width }}>
            <colgroup>{book[active].widths.map((width, i) => <col key={i} style={{ width }} />)}</colgroup>
            <tbody>{book[active].rows.map((row, i) => (
              <tr key={i} style={{ height: row.height }}>
                {row.cells.map((cell, j) => cell && (
                  <td key={j} colSpan={cell.cols} rowSpan={cell.rows}
                    className={`whitespace-pre-wrap break-words border border-neutral-300 px-1 py-0.5 ${cell.bold ? 'bg-blue-50 font-semibold' : ''}`}>
                    {cell.text}
                  </td>
                ))}
              </tr>
            ))}</tbody>
          </table>
        </div>
        <nav className="flex shrink-0 overflow-x-auto border-t bg-white">
          {book.map((sheet, i) => (
            <button key={sheet.name} aria-pressed={active === i} onClick={() => setActive(i)}
              className="whitespace-nowrap border-b-2 border-transparent px-4 py-3 text-xs hover:bg-neutral-50 aria-pressed:border-blue-600 aria-pressed:text-blue-700">
              {sheet.name}
            </button>
          ))}
        </nav>
      </>}
    </main>
  );
}
