import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Bold,
  Italic,
  List,
  ListOrdered,
  Redo2,
  Table2,
  Underline,
  Undo2,
  ZoomIn,
  ZoomOut,
  Link,
  FileText,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Plus,
} from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import { generateOfferNumber } from '../services/storageService';
import type { OfferLetterDraft, OfferedCandidate } from '../types/hrms';
import { convertAmountToIndianWords } from '../utils/numberToWords';
import { formatINR, getFullName } from '../utils/formatters';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

const DEFAULT_CLAUSES = [
  'Your date of commencement of employment shall be effective from the joining date stated in this offer and shall be based in our Bangalore office. Further you may be required to travel to any other client location for a duration depending on the assigned work.',
  'Your services shall be available for the benefit of all our associate companies at the sole discretion of the management.',
  'The position in which you are appointed is one of the utmost confidence and requires a high degree of personal and professional integrity.',
  'Your Remuneration and Allowance Details shall be as given in the Annexure - A.',
  'Your appointment with the Company would require you to be bound by all rules, regulations and guidelines issued by the company from time to time, in relation to personal and professional conduct, discipline, non-disclosure of confidential information and the information security. You are also required to execute the Non-Disclosure Agreement with the Company.',
  'All work done in the company, data and systems of the Company and its clients shall be kept confidential and must not be disclosed to any third parties.',
  'All software, programs, codes, manuals and documentation of any kind developed by you during your tenure shall be property of the Company.',
  'Your appointment is subject to satisfactory reference and background checks.',
  'You would also be eligible for reimbursements and other benefits based on prior approval from your Manager and prevailing Company protocol, subject to applicable tax deductions.',
  'You shall be placed on probation for a period of 3 months from the date of your employment. The Company reserves the right either to confirm your employment or extend your probationary period depending upon your satisfactory performance.',
  'Company working hours shall be 9:30 AM to 6:30 PM including one hour lunch. Working hours may change based on business requirements. Your workday shall be from Monday to Friday.',
  'By accepting this offer, you acknowledge that if you choose to resign from the company within one year of your joining, you may be required to reimburse the company for expenses incurred for training, additional bonuses, onboarding or relocation, if applicable.',
  'You will retire in the normal course from the service of the Company at the age of superannuation, which is the day following your 60th birthday.',
  'During employment with the Company, you shall not undertake any part-time or full-time job or business of any nature whatsoever.',
  'In case of your resignation post the minimum serving period, you agree to serve a notice period of 60 days without availing unauthorized leaves.',
  'The Company reserves the right to terminate your services without notice or compensation as a part of disciplinary action in situations including violation of code of conduct, criminal prosecution, violation of the non-disclosure agreement, breach of employment conditions, trust or financial integrity.',
  'Your appointment is based on the Pre-Employment Health Declaration submitted and signed by you prior to accepting this offer. In the event of misrepresentation or deliberate withholding of material information, the Company reserves the right to initiate appropriate disciplinary, contractual or legal action.',
];

const DEFAULT_DOCUMENTS = [
  'Self-attested photocopies of your educational documents',
  '5 passport size photographs',
  'Relieving letter/s from previous employer/s, if applicable',
  'Recent salary statement/s and/or pay slips, if applicable',
  'PF account details',
  'Income Tax deduction certificate from the previous employer',
  'Copy of PAN and Aadhaar',
  'Address Proof - Voter ID / Passport / Driving License / Rental Agreement',
  'Alternative Address and Emergency Contact Details',
];

function createDraft(candidate: OfferedCandidate, newReference?: string): OfferLetterDraft {
  const sanitizeOfferReference = (value: string) => {
    const match = value.match(/IFS\/HR\/\d{4}\/OL-\d{3}/i);
    return match ? match[0].toUpperCase() : value.replace(/HeaderValue/gi, '').trim();
  };
  const applyOfficialDefaults = (saved: OfferLetterDraft): OfferLetterDraft => ({
    ...saved,
    offerReference: sanitizeOfferReference(saved.offerReference || candidate.offerNumber),
    clauses: DEFAULT_CLAUSES,
    joiningDocuments: DEFAULT_DOCUMENTS,
    company: {
      ...saved.company,
      legalName: 'iFocus Systec (India) Pvt. Ltd.',
      address: 'UDN Altius #13, 15th Cross 3rd Floor Above Federal Bank 100 ft Road, JP Nagar 6th Phase',
      city: 'Bangalore',
      state: 'Karnataka',
      pinCode: '560078',
      telephone: '080-40997109',
      cin: 'U72900KA2007PTC042022',
      hrEmail: 'hr@ifocussystec.com',
      signatoryName: 'Agamya Ruben',
      signatoryDesignation: 'HR Lead',
    },
  });
  if (!newReference && candidate.offerDraft) return applyOfficialDefaults(candidate.offerDraft);
  if (!newReference && candidate.id && typeof localStorage !== 'undefined') {
    try {
      const saved = localStorage.getItem(`ifocus_offer_draft_${candidate.id}`);
      if (saved) return applyOfficialDefaults(JSON.parse(saved) as OfferLetterDraft);
    } catch {
      // Fall back to candidate data when a draft cannot be parsed.
    }
  }
  const monthly = candidate.annualCtc > 0 ? candidate.annualCtc / 12 : 0;
  const basic = Math.round(monthly * 0.5);
  const hra = Math.round(monthly * 0.25);
  const specialAllowance = Math.max(0, Math.round(monthly - basic - hra));
  const annualCtcWords = convertAmountToIndianWords(candidate.annualCtc);
  return {
    offerReference: newReference || sanitizeOfferReference(candidate.offerNumber),
    offerDate: newReference ? new Date().toLocaleDateString('sv-SE') : candidate.offerLetterDate,
    salutation: candidate.salutation,
    candidateName: getFullName(candidate),
    relationshipType: 'S/O',
    parentName: candidate.fatherName,
    addressLine1: candidate.addressLine1,
    addressLine2: candidate.addressLine2,
    landmark: '',
    city: candidate.city,
    district: '',
    state: candidate.state,
    pinCode: candidate.pinCode,
    country: 'India',
    designation: candidate.designation,
    joiningDate: candidate.dateOfJoining,
    workLocation: 'Bengaluru, Karnataka, India',
    annualCtc: candidate.annualCtc,
    annualCtcWords,
    basic,
    hra,
    specialAllowance,
    bonus: 0,
    pf: 0,
    esi: 0,
    gratuity: 0,
    mediclaim: 0,
    employmentTerms: {
      commencementDate: candidate.dateOfJoining,
      workLocation: 'Bengaluru, Karnataka, India',
      clientLocation: '',
      probationMonths: 3,
      minimumServingMonths: 0,
      noticeDays: 60,
      workStartTime: '9:30 AM',
      workEndTime: '6:30 PM',
      lunchBreak: '1 hour',
      workingDays: 'Monday to Friday',
      retirementAge: 60,
      reimbursementPeriod: '1 year',
    },
    clauses: DEFAULT_CLAUSES,
    joiningDocuments: DEFAULT_DOCUMENTS,
    company: {
      legalName: 'iFocus Systec (India) Pvt. Ltd.',
      address: 'UDN Altius #13, 15th Cross 3rd Floor Above Federal Bank 100 ft Road, JP Nagar 6th Phase',
      city: 'Bangalore',
      state: 'Karnataka',
      pinCode: '560078',
      telephone: '080-40997109',
      cin: 'U72900KA2007PTC042022',
      hrEmail: 'hr@ifocussystec.com',
      signatoryName: 'Agamya Ruben',
      signatoryDesignation: 'HR Lead',
    },
    renderedHtml: '',
    updatedAt: new Date().toISOString(),
  };
}

type TabName = 'Candidate & Offer' | 'Employment Terms' | 'Compensation' | 'Company & Signatory';

export const OfferLetterGenerationPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { state, saveOfferDraft, pushToast } = useHRMS();
  const candidate = useMemo(
    () => state.offeredCandidates.find((c) => c.id === id) ?? null,
    [state.offeredCandidates, id],
  );
  const [activeTab, setActiveTab] = useState<TabName>('Candidate & Offer');
  const regenerating = candidate?.status === 'Rejected';
  const [generating, setGenerating] = useState(false);
  const [draft, setDraft] = useState<OfferLetterDraft>(() =>
    candidate ? createDraft(candidate, regenerating ? generateOfferNumber(state.counters.offerSeq) : undefined) : createDraft({
      id: '',
      candidateId: '',
      salutation: 'Mr.',
      firstName: '',
      lastName: '',
      fatherName: '',
      email: '',
      phone: '',
      addressLine1: '',
      addressLine2: '',
      city: '',
      state: '',
      pinCode: '',
      designation: '',
      annualCtc: 0,
      annualCtcWords: '',
      dateOfJoining: '',
      offerLetterDate: '',
      offerNumber: '',
      status: 'Letter Generation',
      generatedOffer: null,
      createdAt: '',
      updatedAt: '',
    }),
  );
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(72);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [documentEdits, setDocumentEdits] = useState<Record<string, string>>({});
  const [previewRefresh, setPreviewRefresh] = useState(0);
  const canvasRefs = useRef<Array<HTMLCanvasElement | null>>([]);
  const textLayerRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    if (id && !regenerating) {
      localStorage.setItem(`ifocus_offer_draft_${id}`, JSON.stringify(draft));
    }
  }, [draft, id, regenerating]);

  if (!candidate) {
    return (
      <div className="h-full flex items-center justify-center p-6">
        <div className="rounded border border-neutral-200 bg-white p-6 text-xs">Candidate record not found.</div>
      </div>
    );
  }

  const setField = <K extends keyof OfferLetterDraft>(key: K, value: OfferLetterDraft[K]) => {
    setDraft((prev) => {
      if (key === 'offerReference') {
        const match = String(value).match(/IFS\/HR\/\d{4}\/OL-\d{3}/i);
        return {
          ...prev,
          offerReference: match
            ? match[0].toUpperCase()
            : String(value).replace(/HeaderValue/gi, '').trim(),
          updatedAt: new Date().toISOString(),
        };
      }
      return { ...prev, [key]: value, updatedAt: new Date().toISOString() };
    });
  };

  const monthlyGross = draft.basic + draft.hra + draft.specialAllowance + draft.bonus;
  const monthlyContribution = draft.pf + draft.esi + draft.gratuity + draft.mediclaim;
  const monthlyCtc = monthlyGross + monthlyContribution;
  const annualCtc = monthlyCtc * 12;
  const annualCtcWords = convertAmountToIndianWords(annualCtc);
  const annualGross = monthlyGross * 12;
  const annualContribution = monthlyContribution * 12;

  useEffect(() => {
    if (!candidate) return;
    const timer = window.setTimeout(async () => {
      try {
        const finalDraft = {
          ...draft,
          annualCtc,
          annualCtcWords,
          documentEdits,
          updatedAt: new Date().toISOString(),
        };
        const response = await fetch('/api/offers/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ candidateId: candidate.candidateId, draft: finalDraft }),
        });
        const result = await response.json();
        if (response.ok && result.success) {
          setPreviewUrl(`${result.pdfUrl}?page=${page}&v=${Date.now()}#page=${page}`);
        }
      } catch {
        setPreviewUrl(null);
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [draft, annualCtc, annualCtcWords, candidate, page, previewRefresh]);

  useEffect(() => {
    if (!previewUrl) return;
    let cancelled = false;
    const pdfUrl = previewUrl.split('#')[0].split('?page=')[0];

    const renderPdfPages = async () => {
      try {
        const loadingTask = pdfjsLib.getDocument({ url: pdfUrl });
        const pdf = await loadingTask.promise;
        if (cancelled) return;
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          if (cancelled) return;
          const pdfPage = await pdf.getPage(pageNumber);
          const viewport = pdfPage.getViewport({ scale: zoom / 72 });
          const canvas = canvasRefs.current[pageNumber - 1];
          const textLayerContainer = textLayerRefs.current[pageNumber - 1];
          if (!canvas || !textLayerContainer) continue;
          const context = canvas.getContext('2d');
          if (!context) continue;

          const outputScale = Math.max(window.devicePixelRatio || 1, 2);
          canvas.width = Math.floor(viewport.width * outputScale);
          canvas.height = Math.floor(viewport.height * outputScale);
          canvas.style.width = `${viewport.width}px`;
          canvas.style.height = `${viewport.height}px`;

          await pdfPage.render({
            canvas,
            canvasContext: context,
            viewport,
            transform: outputScale !== 1
              ? [outputScale, 0, 0, outputScale, 0, 0]
              : undefined,
          }).promise;

          textLayerContainer.replaceChildren();
          textLayerContainer.style.width = `${viewport.width}px`;
          textLayerContainer.style.height = `${viewport.height}px`;
          textLayerContainer.classList.add('pdf-edit-mode');

          const textContent = await pdfPage.getTextContent();
          const textLayer = new pdfjsLib.TextLayer({
            textContentSource: textContent,
            container: textLayerContainer,
            viewport,
          });
          await textLayer.render();

          textLayer.textDivs.forEach((textDiv, index) => {
            textDiv.contentEditable = 'true';
            textDiv.spellcheck = false;
            textDiv.classList.add('editable-pdf-text');
            textDiv.tabIndex = 0;
            textDiv.setAttribute('role', 'textbox');
            textDiv.setAttribute('aria-label', 'Editable offer letter text');
            textDiv.dataset.originalText = textLayer.textContentItemsStr[index] || textDiv.textContent || '';
            textDiv.addEventListener('input', () => {
              const original = textDiv.dataset.originalText || '';
              const edited = textDiv.textContent?.trim() || '';
              if (edited && edited !== original) {
                setDocumentEdits((previous) => ({ ...previous, [original]: edited }));
                if (original.includes(draft.candidateName)) setField('candidateName', edited);
                if (original.includes(draft.designation)) setField('designation', edited);
                if (original.includes(draft.parentName)) setField('parentName', edited);
                if (/^IFS\/HR\/\d{4}\/OL-\d{3}$/i.test(original.trim()) || /^IFS\/HR\//i.test(original)) {
                  setField('offerReference', edited);
                }
                if (original.includes(draft.company.signatoryName)) {
                  setDraft((previous) => ({
                    ...previous,
                    company: { ...previous.company, signatoryName: edited },
                  }));
                }
                if (original.includes(draft.company.signatoryDesignation)) {
                  setDraft((previous) => ({
                    ...previous,
                    company: { ...previous.company, signatoryDesignation: edited },
                  }));
                }
                if (original.includes(draft.addressLine1)) setField('addressLine1', edited);
                if (original.includes(draft.addressLine2) && draft.addressLine2) setField('addressLine2', edited);
                if (/^\d{1,2}\s+[A-Za-z]+\s+\d{4}$/.test(original.trim()) && /^\d{1,2}\s+[A-Za-z]+\s+\d{4}$/.test(edited.trim())) {
                  const parsed = new Date(edited);
                  if (!Number.isNaN(parsed.getTime())) {
                    setDraft((previous) => ({
                      ...previous,
                      joiningDate: parsed.toISOString().slice(0, 10),
                      employmentTerms: {
                        ...previous.employmentTerms,
                        commencementDate: parsed.toISOString().slice(0, 10),
                      },
                    }));
                  }
                }
              } else if (edited === original) {
                setDocumentEdits((previous) => {
                  const next = { ...previous };
                  delete next[original];
                  return next;
                });
              }
            });
            textDiv.addEventListener('keydown', (event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                textDiv.blur();
              }
            });
            textDiv.addEventListener('blur', () => {
              textDiv.style.color = 'transparent';
              textDiv.style.background = 'transparent';
              textDiv.style.border = '1px solid transparent';
              textDiv.style.caretColor = 'transparent';
              setPreviewRefresh((previous) => previous + 1);
            });
            textDiv.addEventListener('mousedown', () => {
              textDiv.style.color = '#111827';
              textDiv.style.background = 'rgba(255,255,255,0.96)';
              textDiv.style.border = '1px solid #2563eb';
              textDiv.style.caretColor = '#2563eb';
              textDiv.style.zIndex = '20';
              window.setTimeout(() => {
                textDiv.focus();
                const range = document.createRange();
                range.selectNodeContents(textDiv);
                const selection = window.getSelection();
                selection?.removeAllRanges();
                selection?.addRange(range);
              }, 0);
            });
            textDiv.addEventListener('click', () => {
              textDiv.focus();
            });
            textDiv.addEventListener('dblclick', () => {
              textDiv.focus();
              const range = document.createRange();
              range.selectNodeContents(textDiv);
              const selection = window.getSelection();
              selection?.removeAllRanges();
              selection?.addRange(range);
            });
          });
        }
      } catch {
        // PDF preview remains visible; fields can still be edited in the left panel.
      }
    };

    void renderPdfPages();
    return () => {
      cancelled = true;
    };
  }, [previewUrl, page, zoom]);

  const updateName = (value: string) => setField('candidateName', value);

  const formatInputNumber = (value: string) => Math.max(0, Number(value.replace(/,/g, '')) || 0);

  const inputClass =
    'h-8 w-full rounded border border-neutral-300 bg-white px-2.5 text-xs text-neutral-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';
  const labelClass = 'mb-1 block text-xs font-medium text-neutral-700';

  const handleGenerate = async () => {
    if (!draft.offerReference.trim() || !draft.offerDate || !draft.joiningDate) {
      pushToast('error', 'Missing Offer Details', 'Please complete the offer reference, offer date and joining date.');
      return;
    }
    if (!draft.company.signatoryName.trim() || !draft.company.legalName.trim()) {
      pushToast('error', 'Missing Company Details', 'Please complete the company and authorized signatory details.');
      return;
    }
    if (new Date(draft.joiningDate) < new Date(draft.offerDate)) {
      pushToast('error', 'Invalid Joining Date', 'Joining date cannot be earlier than the offer date.');
      return;
    }
    try {
      const finalDraft = {
        ...draft,
        annualCtc,
        annualCtcWords,
        documentEdits,
        renderedHtml: previewUrl || '',
        updatedAt: new Date().toISOString(),
      };
      setGenerating(true);

      const response = await fetch('/api/offers/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidateId: candidate.candidateId,
          draft: finalDraft,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Unable to generate the offer letter PDF.');
      }
      const saved = saveOfferDraft(candidate.id, finalDraft);
      if (!saved.success) throw new Error(saved.error);
      navigate('/offered-candidates');
    } catch (error) {
      pushToast(
        'error',
        'Offer Letter Generation Failed',
        error instanceof Error ? error.message : 'Unable to generate the offer letter PDF.',
      );
    } finally {
      setGenerating(false);
    }
  };

  const runFormat = (command: string, value?: string) => {
    document.execCommand(command, false, value);
  };

  const tabs: TabName[] = [
    'Candidate & Offer',
    'Employment Terms',
    'Compensation',
    'Company & Signatory',
  ];

  return (
    <div className="h-full flex flex-col overflow-hidden bg-white">
      <header className="h-[72px] shrink-0 border-b border-neutral-200 px-6 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-neutral-950">Generate Offer Letter</h1>
          <p className="mt-1 text-xs text-neutral-500">
            {draft.candidateName} — {draft.designation} ({draft.offerReference})
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => navigate('/offered-candidates')}
            className="h-9 inline-flex items-center gap-1.5 rounded border border-neutral-300 bg-white px-3.5 text-xs font-medium hover:bg-neutral-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="h-9 inline-flex items-center gap-1.5 rounded bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-700"
          >
            <FileText className="h-3.5 w-3.5" /> Generate Offer Letter
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        <aside className="w-[40%] min-w-[390px] border-r border-neutral-200 bg-white flex flex-col">
          <nav className="h-12 shrink-0 flex items-center border-b border-neutral-200 overflow-x-auto px-3">
            {tabs.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`h-full whitespace-nowrap px-3 text-xs font-medium border-b-2 ${
                  activeTab === tab
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-neutral-600 hover:text-neutral-950'
                }`}
              >
                {tab}
              </button>
            ))}
          </nav>

          <div className="flex-1 overflow-y-auto p-5">
            {activeTab === 'Candidate & Offer' && (
              <div className="space-y-5">
                <section>
                  <h2 className="mb-3 text-xs font-semibold text-neutral-900">Offer Details</h2>
                  <div className="grid grid-cols-2 gap-3">
                    <label><span className={labelClass}>Offer Reference Number *</span><input className={inputClass} value={draft.offerReference} onChange={(e) => setField('offerReference', e.target.value)} /></label>
                    <label><span className={labelClass}>Offer Date *</span><input type="date" className={inputClass} value={draft.offerDate} onChange={(e) => setField('offerDate', e.target.value)} /></label>
                  </div>
                </section>
                <section>
                  <h2 className="mb-3 text-xs font-semibold text-neutral-900">Candidate Details</h2>
                  <div className="grid grid-cols-4 gap-3">
                    <label><span className={labelClass}>Salutation *</span><select className={inputClass} value={draft.salutation} onChange={(e) => setField('salutation', e.target.value as OfferLetterDraft['salutation'])}>{['Mr.', 'Ms.', 'Mrs.', 'Dr.'].map((v) => <option key={v}>{v}</option>)}</select></label>
                    <label className="col-span-3"><span className={labelClass}>Candidate Full Name *</span><input className={inputClass} value={draft.candidateName} onChange={(e) => updateName(e.target.value)} /></label>
                    <label><span className={labelClass}>Relationship</span><select className={inputClass} value={draft.relationshipType} onChange={(e) => setField('relationshipType', e.target.value as OfferLetterDraft['relationshipType'])}>{['C/O', 'S/O', 'D/O'].map((v) => <option key={v}>{v}</option>)}</select></label>
                    <label className="col-span-3"><span className={labelClass}>Parent/Guardian Name *</span><input className={inputClass} value={draft.parentName} onChange={(e) => setField('parentName', e.target.value)} /></label>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    {([
                      ['addressLine1', 'Address Line 1'],
                      ['addressLine2', 'Address Line 2'],
                      ['landmark', 'Landmark'],
                      ['city', 'City'],
                      ['district', 'District'],
                      ['state', 'State'],
                      ['pinCode', 'PIN Code'],
                      ['country', 'Country'],
                    ] as const).map(([key, label]) => (
                      <label key={key}><span className={labelClass}>{label}</span><input className={inputClass} value={draft[key]} onChange={(e) => setField(key, e.target.value)} /></label>
                    ))}
                  </div>
                </section>
                <section>
                  <h2 className="mb-3 text-xs font-semibold text-neutral-900">Employment Details</h2>
                  <div className="grid grid-cols-2 gap-3">
                    <label><span className={labelClass}>Designation *</span><input className={inputClass} value={draft.designation} onChange={(e) => setField('designation', e.target.value)} /></label>
                    <label><span className={labelClass}>Expected Joining Date *</span><input type="date" className={inputClass} value={draft.joiningDate} onChange={(e) => setDraft((prev) => ({
                      ...prev,
                      joiningDate: e.target.value,
                      employmentTerms: {
                        ...prev.employmentTerms,
                        commencementDate: e.target.value,
                        workLocation: prev.employmentTerms.workLocation,
                      },
                      updatedAt: new Date().toISOString(),
                    }))} /></label>
                    <label className="col-span-2"><span className={labelClass}>Work Location *</span><input className={inputClass} value={draft.workLocation} onChange={(e) => setField('workLocation', e.target.value)} /></label>
                    <label><span className={labelClass}>Annual CTC (INR) *</span><input className={inputClass} value={draft.annualCtc || ''} onChange={(e) => setField('annualCtc', formatInputNumber(e.target.value))} /></label>
                    <label><span className={labelClass}>Annual CTC in Words</span><input className={`${inputClass} bg-neutral-50`} readOnly value={draft.annualCtcWords || convertAmountToIndianWords(draft.annualCtc)} /></label>
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'Employment Terms' && (
              <div className="space-y-5">
                <section>
                  <h2 className="mb-3 text-xs font-semibold">Employment Conditions</h2>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      ['commencementDate', 'Expected Joining Date', 'date'],
                      ['workLocation', 'Work Location', 'text'],
                      ['clientLocation', 'Client Location / Travel', 'text'],
                      ['probationMonths', 'Probation Period (Months)', 'number'],
                      ['minimumServingMonths', 'Minimum Serving Period', 'number'],
                      ['noticeDays', 'Notice Period (Days)', 'number'],
                      ['workStartTime', 'Working Hours - Start', 'text'],
                      ['workEndTime', 'Working Hours - End', 'text'],
                      ['lunchBreak', 'Lunch Break Duration', 'text'],
                      ['workingDays', 'Working Days', 'text'],
                      ['retirementAge', 'Retirement Age', 'number'],
                      ['reimbursementPeriod', 'Early Resignation / Reimbursement', 'text'],
                    ].map(([key, label, type]) => (
                      <label key={key}>
                        <span className={labelClass}>{label}</span>
                        <input
                          type={type}
                          className={inputClass}
                          value={(draft.employmentTerms as unknown as Record<string, string | number>)[key]}
                          onChange={(e) => setDraft((prev) => ({
                            ...prev,
                            employmentTerms: {
                              ...prev.employmentTerms,
                              [key]: type === 'number' ? Number(e.target.value) : e.target.value,
                            },
                            ...(key === 'commencementDate'
                              ? { joiningDate: e.target.value }
                              : {}),
                          }))}
                        />
                      </label>
                    ))}
                  </div>
                </section>
                <section>
                  <div className="mb-2 flex items-center justify-between"><h2 className="text-xs font-semibold">Terms and Conditions</h2><button type="button" onClick={() => setDraft((p) => ({ ...p, clauses: [...p.clauses, 'New employment clause'] }))} className="text-xs text-blue-600 flex items-center gap-1"><Plus className="h-3 w-3" /> Add</button></div>
                  <div className="space-y-2">
                    {draft.clauses.map((clause, index) => (
                      <div key={index} className="flex gap-2 rounded border border-neutral-200 p-2">
                        <span className="pt-1 text-xs font-semibold text-neutral-500">{index + 1}.</span>
                        <textarea className="min-h-[68px] flex-1 resize-y text-xs outline-none" value={clause} onChange={(e) => setDraft((p) => ({ ...p, clauses: p.clauses.map((c, i) => i === index ? e.target.value : c) }))} />
                        <div className="flex flex-col gap-1">
                          <button type="button" disabled={index === 0} onClick={() => setDraft((p) => { const next = [...p.clauses]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return { ...p, clauses: next }; })} className="text-neutral-400 hover:text-neutral-700 disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                          <button type="button" disabled={index === draft.clauses.length - 1} onClick={() => setDraft((p) => { const next = [...p.clauses]; [next[index], next[index + 1]] = [next[index + 1], next[index]]; return { ...p, clauses: next }; })} className="text-neutral-400 hover:text-neutral-700 disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
                          <button type="button" onClick={() => setDraft((p) => ({ ...p, clauses: p.clauses.filter((_, i) => i !== index) }))} className="text-neutral-400 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
                <section>
                  <div className="mb-2 flex items-center justify-between"><h2 className="text-xs font-semibold">Required Joining Documents</h2><button type="button" onClick={() => setDraft((p) => ({ ...p, joiningDocuments: [...p.joiningDocuments, 'New joining document'] }))} className="text-xs text-blue-600 flex items-center gap-1"><Plus className="h-3 w-3" /> Add</button></div>
                  <div className="space-y-2">
                    {draft.joiningDocuments.map((document, index) => (
                      <div key={index} className="flex gap-2 rounded border border-neutral-200 p-2">
                        <span className="pt-1 text-xs text-neutral-500">{String.fromCharCode(97 + index)})</span>
                        <input className="flex-1 text-xs outline-none" value={document} onChange={(e) => setDraft((p) => ({ ...p, joiningDocuments: p.joiningDocuments.map((d, i) => i === index ? e.target.value : d) }))} />
                        <div className="flex flex-col gap-1">
                          <button type="button" disabled={index === 0} onClick={() => setDraft((p) => { const next = [...p.joiningDocuments]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return { ...p, joiningDocuments: next }; })} className="text-neutral-400 hover:text-neutral-700 disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                          <button type="button" disabled={index === draft.joiningDocuments.length - 1} onClick={() => setDraft((p) => { const next = [...p.joiningDocuments]; [next[index], next[index + 1]] = [next[index + 1], next[index]]; return { ...p, joiningDocuments: next }; })} className="text-neutral-400 hover:text-neutral-700 disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
                          <button type="button" onClick={() => setDraft((p) => ({ ...p, joiningDocuments: p.joiningDocuments.filter((_, i) => i !== index) }))} className="text-neutral-400 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'Compensation' && (
              <div className="space-y-5">
                <section>
                  <h2 className="mb-3 text-xs font-semibold">A. Salary Components</h2>
                  <div className="grid grid-cols-2 gap-3">
                    {([
                      ['basic', 'Basic + DA'],
                      ['hra', 'House Rent Allowance'],
                      ['specialAllowance', 'Special Allowance'],
                      ['bonus', 'Bonus'],
                    ] as const).map(([key, label]) => (
                      <label key={key}><span className={labelClass}>{label}</span><input className={inputClass} value={draft[key]} onChange={(e) => setField(key, formatInputNumber(e.target.value))} /></label>
                    ))}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <label><span className={labelClass}>Monthly Gross Salary</span><input readOnly className={`${inputClass} bg-neutral-50`} value={formatINR(monthlyGross)} /></label>
                    <label><span className={labelClass}>Annual Gross Salary</span><input readOnly className={`${inputClass} bg-neutral-50`} value={formatINR(annualGross)} /></label>
                  </div>
                </section>
                <section>
                  <h2 className="mb-3 text-xs font-semibold">B. Company&apos;s Contribution</h2>
                  <div className="grid grid-cols-2 gap-3">
                    {([
                      ['pf', 'Provident Fund (PF)'],
                      ['esi', 'Employee State Insurance'],
                      ['gratuity', 'Gratuity'],
                      ['mediclaim', 'Mediclaim Insurance'],
                    ] as const).map(([key, label]) => (
                      <label key={key}><span className={labelClass}>{label}</span><input className={inputClass} value={draft[key]} onChange={(e) => setField(key, formatInputNumber(e.target.value))} /></label>
                    ))}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <label><span className={labelClass}>Monthly Company Contribution</span><input readOnly className={`${inputClass} bg-neutral-50`} value={formatINR(monthlyContribution)} /></label>
                    <label><span className={labelClass}>Annual Company Contribution</span><input readOnly className={`${inputClass} bg-neutral-50`} value={formatINR(annualContribution)} /></label>
                    <label><span className={labelClass}>Monthly CTC</span><input readOnly className={`${inputClass} bg-neutral-50`} value={formatINR(monthlyCtc)} /></label>
                    <label><span className={labelClass}>Annual CTC</span><input readOnly className={`${inputClass} bg-neutral-50`} value={formatINR(annualCtc)} /></label>
                    <label className="col-span-2"><span className={labelClass}>Annual CTC in Words</span><input readOnly className={`${inputClass} bg-neutral-50`} value={annualCtcWords} /></label>
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'Company & Signatory' && (
              <div className="space-y-5">
                <section>
                  <h2 className="mb-3 text-xs font-semibold">Company Details</h2>
                  <div className="grid grid-cols-2 gap-3">
                    {([
                      ['legalName', 'Company Legal Name'],
                      ['address', 'Company Address'],
                      ['city', 'City'],
                      ['state', 'State'],
                      ['pinCode', 'PIN Code'],
                      ['telephone', 'Telephone Number'],
                      ['cin', 'CIN'],
                      ['hrEmail', 'HR Support Email'],
                    ] as const).map(([key, label]) => (
                      <label key={key} className={key === 'address' ? 'col-span-2' : ''}>
                        <span className={labelClass}>{label}</span>
                        <input className={inputClass} value={draft.company[key]} onChange={(e) => setDraft((p) => ({ ...p, company: { ...p.company, [key]: e.target.value } }))} />
                      </label>
                    ))}
                  </div>
                </section>
                <section>
                  <h2 className="mb-3 text-xs font-semibold">Authorized Signatory</h2>
                  <div className="grid grid-cols-2 gap-3">
                    <label><span className={labelClass}>Authorized Signatory Name *</span><input className={inputClass} value={draft.company.signatoryName} onChange={(e) => setDraft((p) => ({ ...p, company: { ...p.company, signatoryName: e.target.value } }))} /></label>
                    <label><span className={labelClass}>Signatory Designation *</span><input className={inputClass} value={draft.company.signatoryDesignation} onChange={(e) => setDraft((p) => ({ ...p, company: { ...p.company, signatoryDesignation: e.target.value } }))} /></label>
                  </div>
                </section>
              </div>
            )}
          </div>
        </aside>

        <section className="w-[60%] min-w-0 bg-neutral-100 flex flex-col">
          <div className="h-11 shrink-0 border-b border-neutral-200 bg-white flex items-center px-3 gap-1">
            <button type="button" onClick={() => runFormat('undo')} className="toolbar-btn" title="Undo"><Undo2 className="h-4 w-4" /></button>
            <button type="button" onClick={() => runFormat('redo')} className="toolbar-btn" title="Redo"><Redo2 className="h-4 w-4" /></button>
            <select className="toolbar-select w-[100px]" onChange={(e) => runFormat('fontName', e.target.value)} defaultValue="Arial"><option>Arial</option><option>Georgia</option><option>Times New Roman</option></select>
            <select className="toolbar-select w-[58px]" onChange={(e) => runFormat('fontSize', e.target.value)} defaultValue="3"><option value="2">10</option><option value="3">12</option><option value="4">14</option><option value="5">16</option></select>
            <select className="toolbar-select w-[92px]" onChange={(e) => runFormat('formatBlock', e.target.value)} defaultValue="p"><option value="p">Paragraph</option><option value="h1">Heading</option><option value="h2">Subheading</option></select>
            <button type="button" onClick={() => runFormat('bold')} className="toolbar-btn"><Bold className="h-4 w-4" /></button>
            <button type="button" onClick={() => runFormat('italic')} className="toolbar-btn"><Italic className="h-4 w-4" /></button>
            <button type="button" onClick={() => runFormat('underline')} className="toolbar-btn"><Underline className="h-4 w-4" /></button>
            <input type="color" className="h-7 w-7 border-0 bg-transparent" onChange={(e) => runFormat('foreColor', e.target.value)} title="Text color" />
            <button type="button" onClick={() => runFormat('justifyLeft')} className="toolbar-btn">L</button>
            <button type="button" onClick={() => runFormat('justifyCenter')} className="toolbar-btn">C</button>
            <button type="button" onClick={() => runFormat('justifyRight')} className="toolbar-btn">R</button>
            <button type="button" onClick={() => runFormat('insertUnorderedList')} className="toolbar-btn"><List className="h-4 w-4" /></button>
            <button type="button" onClick={() => runFormat('insertOrderedList')} className="toolbar-btn"><ListOrdered className="h-4 w-4" /></button>
            <button type="button" onClick={() => runFormat('insertHTML', '<table><tbody><tr><td>Header</td><td>Value</td></tr></tbody></table>')} className="toolbar-btn"><Table2 className="h-4 w-4" /></button>
            <button type="button" onClick={() => { const url = window.prompt('Link URL'); if (url) runFormat('createLink', url); }} className="toolbar-btn"><Link className="h-4 w-4" /></button>
            <button type="button" onClick={() => setZoom((z) => Math.max(50, z - 10))} className="toolbar-btn"><ZoomOut className="h-4 w-4" /></button>
            <span className="text-xs text-neutral-600">{zoom}%</span>
            <button type="button" onClick={() => setZoom((z) => Math.min(120, z + 10))} className="toolbar-btn"><ZoomIn className="h-4 w-4" /></button>
          </div>

          <div className="flex-1 overflow-auto px-6 py-4">
            {previewUrl ? (
              <div className="mx-auto flex flex-col items-center gap-6" style={{ width: `${595.28 * zoom / 72}px` }}>
                {[1, 2, 3, 4].map((pageNumber) => (
                  <div
                    key={pageNumber}
                    id={`offer-page-${pageNumber}`}
                    className="relative origin-top bg-white shadow-md"
                    style={{
                      width: `${595.28 * zoom / 72}px`,
                      height: `${841.89 * zoom / 72}px`,
                    }}
                  >
                    <canvas
                      ref={(element) => { canvasRefs.current[pageNumber - 1] = element; }}
                      className="absolute left-0 top-0 block"
                    />
                    <div
                      ref={(element) => { textLayerRefs.current[pageNumber - 1] = element; }}
                      className="pdf-text-layer pdf-edit-mode absolute left-0 top-0"
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="mx-auto flex h-[297mm] w-[210mm] items-center justify-center border border-neutral-200 bg-white text-xs text-neutral-500">
                Generating exact offer letter preview...
              </div>
            )}
          </div>

          <div className="h-12 shrink-0 border-t border-neutral-200 bg-white flex items-center justify-center gap-3">
            <button type="button" onClick={() => {
              const next = Math.max(1, page - 1);
              setPage(next);
              document.getElementById(`offer-page-${next}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }} disabled={page === 1} className="page-btn"><ChevronLeft className="h-4 w-4" /></button>
            <span className="text-xs text-neutral-700">Page {page} of 4</span>
            <button type="button" onClick={() => {
              const next = Math.min(4, page + 1);
              setPage(next);
              document.getElementById(`offer-page-${next}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }} disabled={page === 4} className="page-btn"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </section>
      </div>
    </div>
  );
};
