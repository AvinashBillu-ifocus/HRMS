import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Download,
  Eye,
  FileText,
  FolderOpen,
  History,
  Paperclip,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import type {
  ActivityHistoryEntry,
  JoiningCandidate,
  JoiningWorkflowStatus,
  OfferedCandidate,
  StoredFileRef,
} from '../types/hrms';
import { formatDate, formatINR, getFullName, isJoiningDateReached } from '../utils/formatters';
import { downloadFileById, getFileFromStore, saveFileToStore } from '../services/fileStore';
import {
  buildDocumentsRequestEmail,
  populateEmploymentLetterTemplate,
} from '../templates/offerLetterTemplate';
import { onboardingFormUrl, requiredJoiningDocuments } from '../templates/onboardingForms';
import {
  generateEmploymentLetterPdf,
  generateOfferLetterPdf,
} from '../services/pdfService';
import { Pagination } from '../components/ui/Pagination';
import { ActionMenu, type ActionMenuItem } from '../components/ui/ActionMenu';
import { Drawer } from '../components/ui/Drawer';
import { CandidateFormDrawer } from '../components/offered/CandidateFormDrawer';
import { HistoryDrawer } from '../components/ui/HistoryDrawer';

const FILTER_OPTIONS = [
  'All',
  'Email for Documents',
  'Awaiting Documents',
  'Map Client & PO',
  'Awaiting Joining',
  'Joined',
  'Employment Letter',
] as const;

export const CandidateJoinPage: React.FC = () => {
  const {
    state,
    updateJoiningCandidate,
    addHrJoiningAttachment,
    replaceHrJoiningAttachment,
    removeHrJoiningAttachment,
    sendJoiningReminder,
    sendDocumentsRequestEmail,
    confirmDocumentsReceived,
    mapCandidateClientPo,
    generateEmploymentLetter,
    sendEmploymentLetter,
    markCandidateJoined,
    pushToast,
  } = useHRMS();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Step workflow drawers
  const [docsCandidateId, setDocsCandidateId] = useState<string | null>(null);
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [verifiedDocIds, setVerifiedDocIds] = useState<string[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);

  const [empLetterCandidateId, setEmpLetterCandidateId] = useState<string | null>(null);
  const [confirmJoinCandidate, setConfirmJoinCandidate] = useState<JoiningCandidate | null>(null);
  const [confirmJoinDate, setConfirmJoinDate] = useState('');
  const [receiptCandidateId, setReceiptCandidateId] = useState<string | null>(null);
  const confirmDocsCandidate = state.joiningCandidates.find((c) => c.id === receiptCandidateId);
  const receiptDocs = confirmDocsCandidate ? requiredJoiningDocuments(confirmDocsCandidate) : [];
  const checkedCount = receiptDocs.filter((doc) => verifiedDocIds.includes(doc.id)).length;
  const allReceived = receiptDocs.length > 0 && checkedCount === receiptDocs.length;
  const [mappingCandidate, setMappingCandidate] = useState<JoiningCandidate | null>(null);
  const [mappingClient, setMappingClient] = useState('');
  const [mappingPo, setMappingPo] = useState('');
  const [mappingPoType, setMappingPoType] = useState<'Single' | 'Group'>('Single');

  // Actions Menu drawers
  const [viewCandidateId, setViewCandidateId] = useState<string | null>(null);
  const [editCandidateId, setEditCandidateId] = useState<string | null>(null);
  const [manageDocsCandidateId, setManageDocsCandidateId] = useState<string | null>(null);
  const [previewDocTitle, setPreviewDocTitle] = useState<string | null>(null);
  const [previewDocText, setPreviewDocText] = useState<string>('');
  const [previewDocUrl, setPreviewDocUrl] = useState<string | null>(null);
  const [previewDocMime, setPreviewDocMime] = useState<string>('');

  // HR attachment state
  const attachMultiRef = useRef<HTMLInputElement>(null);
  const replaceAttachRef = useRef<HTMLInputElement>(null);
  const [replaceTargetDocId, setReplaceTargetDocId] = useState<string | null>(null);

  const clearDocPreview = () => {
    if (previewDocUrl) URL.revokeObjectURL(previewDocUrl);
    setPreviewDocUrl(null);
    setPreviewDocTitle(null);
    setPreviewDocText('');
    setPreviewDocMime('');
  };

  const openStoredPreview = async (
    fileRef: StoredFileRef | undefined,
    fallbackTitle: string,
    fallbackText: string,
  ) => {
    clearDocPreview();
    setPreviewDocTitle(fileRef?.fileName || fallbackTitle);
    if (fileRef?.fileId) {
      const rec = await getFileFromStore(fileRef.fileId);
      if (rec) {
        if (rec.mimeType.startsWith('image/') || rec.mimeType === 'application/pdf') {
          setPreviewDocMime(rec.mimeType);
          setPreviewDocUrl(URL.createObjectURL(rec.blob));
          return;
        }
        if (rec.mimeType.startsWith('text/')) {
          setPreviewDocText(await rec.blob.text());
          return;
        }
      }
    }
    setPreviewDocText(fallbackText);
  };
  const [empPreviewCandidateId, setEmpPreviewCandidateId] = useState<string | null>(null);
  const [reminderCandidateId, setReminderCandidateId] = useState<string | null>(null);
  const [reminderSubject, setReminderSubject] = useState('');
  const [reminderBody, setReminderBody] = useState('');
  const [historyCandidateId, setHistoryCandidateId] = useState<string | null>(null);

  const docsCandidate = useMemo(
    () => state.joiningCandidates.find((c) => c.id === docsCandidateId) ?? null,
    [state.joiningCandidates, docsCandidateId],
  );
  const empLetterCandidate = useMemo(
    () => state.joiningCandidates.find((c) => c.id === empLetterCandidateId) ?? null,
    [state.joiningCandidates, empLetterCandidateId],
  );
  const viewCandidate = useMemo(
    () => state.joiningCandidates.find((c) => c.id === viewCandidateId) ?? null,
    [state.joiningCandidates, viewCandidateId],
  );
  const editCandidate = useMemo(
    () => state.joiningCandidates.find((c) => c.id === editCandidateId) ?? null,
    [state.joiningCandidates, editCandidateId],
  );
  const manageDocsCandidate = useMemo(
    () => state.joiningCandidates.find((c) => c.id === manageDocsCandidateId) ?? null,
    [state.joiningCandidates, manageDocsCandidateId],
  );
  const empPreviewCandidate = useMemo(
    () => state.joiningCandidates.find((c) => c.id === empPreviewCandidateId) ?? null,
    [state.joiningCandidates, empPreviewCandidateId],
  );
  const reminderCandidate = useMemo(
    () => state.joiningCandidates.find((c) => c.id === reminderCandidateId) ?? null,
    [state.joiningCandidates, reminderCandidateId],
  );
  const historyCandidate = useMemo(
    () => state.joiningCandidates.find((c) => c.id === historyCandidateId) ?? null,
    [state.joiningCandidates, historyCandidateId],
  );

  const resolvedCandidateHistory = useMemo((): ActivityHistoryEntry[] => {
    if (!historyCandidate) return [];
    const base: ActivityHistoryEntry[] = [...(historyCandidate.history || [])];
    const hasAction = (keyword: string) =>
      base.some((e) => e.action.toLowerCase().includes(keyword.toLowerCase()));

    if (historyCandidate.generatedOffer && !hasAction('offer letter generated')) {
      base.push({
        id: `c-off-${historyCandidate.id}`,
        action: 'Offer letter generated',
        description: historyCandidate.generatedOffer.fileName,
        timestamp: historyCandidate.generatedOffer.generatedAt,
      });
    }
    if (historyCandidate.offerSentAt && !hasAction('offer letter sent')) {
      base.push({
        id: `c-offsent-${historyCandidate.id}`,
        action: 'Offer letter sent',
        description: `Sent to ${historyCandidate.email}`,
        timestamp: historyCandidate.offerSentAt,
      });
    }
    if (historyCandidate.acceptedAt && !hasAction('offer accepted')) {
      base.push({
        id: `c-acc-${historyCandidate.id}`,
        action: 'Offer accepted',
        description: 'Candidate moved to Candidate Join.',
        timestamp: historyCandidate.acceptedAt,
      });
    }
    if (historyCandidate.documentsEmailSentAt && !hasAction('document request')) {
      base.push({
        id: `c-docreq-${historyCandidate.id}`,
        action: 'Document request email sent',
        description: `Sent to ${historyCandidate.email}`,
        timestamp: historyCandidate.documentsEmailSentAt,
      });
    }
    if (historyCandidate.documentsReceivedAt && !hasAction('documents received')) {
      base.push({
        id: `c-docrec-${historyCandidate.id}`,
        action: 'Documents received',
        description: 'Required joining documents confirmed as received.',
        timestamp: historyCandidate.documentsReceivedAt,
      });
    }
    if (historyCandidate.generatedEmploymentLetter && !hasAction('employment letter generated')) {
      base.push({
        id: `c-elgen-${historyCandidate.id}`,
        action: 'Employment letter generated',
        description: historyCandidate.generatedEmploymentLetter.fileName,
        timestamp: historyCandidate.generatedEmploymentLetter.generatedAt,
      });
    }
    if (historyCandidate.employmentLetterSentAt && !hasAction('employment letter sent')) {
      base.push({
        id: `c-elsent-${historyCandidate.id}`,
        action: 'Employment letter sent',
        description: `Sent to ${historyCandidate.email}`,
        timestamp: historyCandidate.employmentLetterSentAt,
      });
    }

    return base;
  }, [historyCandidate]);

  const empLetterPreview = useMemo(
    () => (empLetterCandidate ? populateEmploymentLetterTemplate(empLetterCandidate) : ''),
    [empLetterCandidate],
  );

  const openDocumentsDrawer = (candidate: JoiningCandidate) => {
    const template = buildDocumentsRequestEmail(candidate);
    setDocsCandidateId(candidate.id);
    setEmailSubject(template.subject);
    setEmailBody(template.body);
    setSelectedDocIds(candidate.documentChecks.map((d) => d.id));
  };

  const openReminderDrawer = (candidate: JoiningCandidate) => {
    const name = getFullName(candidate);
    const doj = formatDate(candidate.actualJoiningDate || candidate.dateOfJoining);
    if (candidate.joiningStatus === 'Awaiting Documents') {
      setReminderSubject('Reminder – Submission of Required Joining Documents');
      setReminderBody(
        `Dear ${name},\n\nThis is a gentle reminder to complete and submit the NDA and other required joining documents shared with you.\n\nPlease send the completed forms at your earliest convenience so we can proceed with your onboarding.\n\nRegards,\nHR Team\niFocus Systec`,
      );
    } else {
      setReminderSubject('Reminder – Upcoming Date of Joining Confirmation');
      setReminderBody(
        `Dear ${name},\n\nThis is a reminder regarding your confirmed Date of Joining: ${doj} for the position of ${candidate.designation} at iFocus Systec.\n\nPlease report to the HR department at 9:30 AM on your joining date.\n\nRegards,\nHR Team\niFocus Systec`,
      );
    }
    setReminderCandidateId(candidate.id);
  };

  const toggleDocCheck = (docId: string) => {
    setVerifiedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId],
    );
  };

  const toggleSelectedDoc = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId],
    );
  };

  const filteredCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    const getSortRank = (c: JoiningCandidate): number => {
      const doj = c.actualJoiningDate || c.dateOfJoining;
      const isJoiningReadyToday =
        Boolean(c.documentsReceivedAt) &&
        Boolean(c.employmentLetterSentAt) &&
        isJoiningDateReached(doj);
      if (isJoiningReadyToday) return 0; // Today's joining first
      if (!c.documentsReceivedAt && !c.documentsEmailSentAt) return 1; // Email for Documents
      if (c.joiningConfirmedAt) return 2;
      if (c.documentsEmailSentAt && !c.documentsReceivedAt) return 3; // Awaiting Documents
      return 4; // Upcoming joiners (Awaiting Joining with future DOJ)
    };

    return state.joiningCandidates
      .filter((c) => {
        const fullName = getFullName(c).toLowerCase();
        const matchesSearch =
          !q ||
          c.candidateId.toLowerCase().includes(q) ||
          fullName.includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.designation.toLowerCase().includes(q);
        const matchesStatus = statusFilter === 'All' || c.joiningStatus === statusFilter;
        return matchesSearch && matchesStatus;
      })
      .sort((a, b) => {
        const rankDiff = getSortRank(a) - getSortRank(b);
        if (rankDiff !== 0) return rankDiff;
        return (a.actualJoiningDate || a.dateOfJoining).localeCompare(
          b.actualJoiningDate || b.dateOfJoining,
        );
      });
  }, [state.joiningCandidates, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredCandidates.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredCandidates.slice(start, start + pageSize);
  }, [filteredCandidates, safePage, pageSize]);

  const handleDownloadOffer = (candidate: JoiningCandidate) => {
    try {
      generateOfferLetterPdf({ ...candidate, status: 'Accepted' }, true);
      pushToast('success', 'Offer Letter Downloaded', `${getFullName(candidate)}'s PDF downloaded.`);
    } catch {
      pushToast('error', 'Download Failed', 'Could not generate offer letter PDF.');
    }
  };

  const handleDownloadEmploymentPdf = (candidate: JoiningCandidate) => {
    try {
      generateEmploymentLetterPdf(candidate, true);
      pushToast(
        'success',
        'Employment Letter Downloaded',
        `${candidate.generatedEmploymentLetter?.fileName || 'Employment_Letter.pdf'} downloaded.`,
      );
    } catch {
      pushToast('error', 'Download Failed', 'Could not generate employment letter PDF.');
    }
  };

  const handleOpenStep = (candidate: JoiningCandidate, target: 'docs' | 'employment' | 'joined') => {
    if (target === 'docs') {
      openDocumentsDrawer(candidate);
      return;
    }
    if (target === 'employment') {
      if (!candidate.documentsReceivedAt) {
        pushToast(
          'error',
          'Documents Required',
          'Confirm Documents Received before generating Employment Letter.',
        );
        return;
      }
      if (!candidate.joiningConfirmedAt || candidate.joiningStatus !== 'Joined') {
        pushToast(
          'error',
          'Joined Status Required',
          'Confirm Joined before generating the Employment Letter.',
        );
        return;
      }
      setEmpLetterCandidateId(candidate.id);
      return;
    }
    if (target === 'joined') {
      if (!candidate.documentsReceivedAt) {
        pushToast(
          'error',
          'Documents Required',
          'Complete Documents Received and Client & PO Mapping first.',
        );
        return;
      }
      if (!candidate.clientName?.trim() || !candidate.poNumber?.trim()) {
        pushToast(
          'error',
          'Client & PO Required',
          'Map the candidate to an existing client and PO before joining.',
        );
        return;
      }
      setConfirmJoinCandidate(candidate);
      setConfirmJoinDate(candidate.actualJoiningDate || candidate.dateOfJoining || '');
    }
  };

  const buildActionsMenu = (candidate: JoiningCandidate): ActionMenuItem[] => {
    const canSendReminder =
      candidate.joiningStatus === 'Awaiting Documents' ||
      candidate.joiningStatus === 'Awaiting Joining';

    const requiredDocs = candidate.documentChecks.filter(
      (d) => !d.isAdditional && d.mandatory !== false,
    );
    const hasSubmittedAllRequiredDocs =
      requiredDocs.length > 0 &&
      requiredDocs.every(
        (d) =>
          Boolean(d.submittedFile) ||
          Boolean(d.fileName) ||
          Boolean(d.submittedAt) ||
          d.status === 'Received' ||
          d.status === 'Verified' ||
          d.status === 'Correction Required' ||
          d.verified,
      );

    const items: ActionMenuItem[] = [
      {
        label: 'View',
        icon: <Eye className="w-3.5 h-3.5" />,
        onClick: () => setViewCandidateId(candidate.id),
      },
      {
        label: 'Edit',
        icon: <Pencil className="w-3.5 h-3.5" />,
        onClick: () => setEditCandidateId(candidate.id),
      },
    ];

    if (hasSubmittedAllRequiredDocs) {
      items.push({
        label: 'Documents',
        icon: <FolderOpen className="w-3.5 h-3.5" />,
        onClick: () => {
          setPreviewDocTitle(null);
          setManageDocsCandidateId(candidate.id);
        },
      });
    }

    if (candidate.generatedEmploymentLetter) {
      items.push({
        label: 'Employment Letter',
        icon: <FileText className="w-3.5 h-3.5" />,
        onClick: () => setEmpPreviewCandidateId(candidate.id),
      });
    }

    items.push(
      {
        label: 'Send Reminder',
        icon: <Bell className="w-3.5 h-3.5" />,
        disabled: !canSendReminder,
        onClick: () => openReminderDrawer(candidate),
      },
      {
        label: 'History',
        icon: <History className="w-3.5 h-3.5" />,
        onClick: () => setHistoryCandidateId(candidate.id),
      },
    );

    return items;
  };

  const renderStatusControl = (candidate: JoiningCandidate) => {
    const statusFontColors: Record<JoiningWorkflowStatus, string> = {
      'Email for Documents': '#2563EB',
      'Awaiting Documents': '#D97706',
      'Map Client & PO': '#7C3AED',
      'Awaiting Joining': '#0891B2',
      'Joined': '#15803D',
      'Employment Letter': '#DB2777',
      'Master Employee': '#15803D',
    };
    const docsDone = Boolean(candidate.documentsReceivedAt);
    const docsSent = Boolean(candidate.documentsEmailSentAt);
    const letterSent = Boolean(candidate.employmentLetterSentAt);
    const mapped = Boolean(candidate.clientName?.trim() && candidate.poNumber?.trim());
    const joined = Boolean(candidate.joiningConfirmedAt);
    const currentValue: JoiningWorkflowStatus =
      letterSent
        ? 'Employment Letter'
        : joined && docsDone && mapped
          ? 'Joined'
        : mapped && docsDone
          ? 'Awaiting Joining'
          : docsDone
            ? 'Map Client & PO'
            : docsSent
              ? 'Awaiting Documents'
              : 'Email for Documents';

    const options: { value: JoiningWorkflowStatus; label: string; enabled: boolean }[] = [
      { value: 'Email for Documents', label: docsSent ? '✓ Email for Documents' : 'Email for Documents', enabled: currentValue === 'Email for Documents' },
      { value: 'Awaiting Documents', label: docsDone ? '✓ Awaiting Documents' : 'Awaiting Documents', enabled: currentValue === 'Awaiting Documents' },
      { value: 'Map Client & PO', label: mapped ? '✓ Map Client & PO' : 'Map Client & PO', enabled: currentValue === 'Map Client & PO' },
      { value: 'Awaiting Joining', label: joined ? '✓ Awaiting Joining' : 'Awaiting Joining', enabled: currentValue === 'Awaiting Joining' },
      { value: 'Joined', label: joined ? '✓ Joined' : 'Joined', enabled: currentValue === 'Joined' },
      { value: 'Employment Letter', label: letterSent ? '✓ Employment Letter' : 'Employment Letter', enabled: joined && docsDone && mapped },
    ];

    const onStatusChange = (value: string) => {
      if (value === 'Email for Documents') {
        handleOpenStep(candidate, 'docs');
      }
      if (value === 'Awaiting Documents') {
        setVerifiedDocIds(requiredJoiningDocuments(candidate).filter((doc) => doc.verified).map((doc) => doc.id));
        setReceiptCandidateId(candidate.id);
      }
      if (value === 'Map Client & PO') {
        setMappingCandidate(candidate);
        setMappingClient(candidate.clientName || '');
        setMappingPo(candidate.poNumber || '');
        const existingPo = state.purchaseOrders.find((po) => po.poNumber === candidate.poNumber);
        setMappingPoType(existingPo?.poType || 'Single');
      }
      if (value === 'Awaiting Joining') handleOpenStep(candidate, 'joined');
      if (value === 'Joined') handleOpenStep(candidate, 'employment');
      if (value === 'Employment Letter') handleOpenStep(candidate, 'employment');
    };

    return (
      <select
        aria-label="Candidate join status"
        value=""
        style={{ color: statusFontColors[currentValue] }}
        onChange={(event) => {
          const value = event.target.value;
          event.currentTarget.value = currentValue;
          if (value) onStatusChange(value);
        }}
        className="h-8 max-w-[190px] rounded border border-blue-300 bg-blue-50 px-2 text-xs font-medium text-blue-700 outline-none"
      >
        <option value="" disabled style={{ color: statusFontColors[currentValue] }}>
          {joined && docsDone && mapped ? 'Employment Letter' : currentValue}
        </option>
        {options.map((option) => (
          <option
            key={option.value}
            value={option.value}
            disabled={!option.enabled}
            style={{ color: statusFontColors[option.value] }}
          >
            {option.label}
          </option>
        ))}
      </select>
    );
  };

  const renderInfoField = (label: string, value: string | number) => (
    <div>
      <div className="text-[11px] text-neutral-500">{label}</div>
      <div className="text-xs font-medium text-neutral-900 mt-0.5 break-words">{value || '—'}</div>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold text-neutral-950 tracking-tight">Candidate Join</h1>
      </div>

      {/* Hidden file inputs for HR original form attachments */}
      <input
        ref={attachMultiRef}
        type="file"
        multiple
        className="hidden"
        onChange={async (e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          if (!docsCandidate || files.length === 0) return;
          for (const file of files) {
            const id = `hr-${docsCandidate.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            const ref = await saveFileToStore(id, file);
            const label = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
            addHrJoiningAttachment(docsCandidate.id, label, ref);
          }
        }}
      />
      <input
        ref={replaceAttachRef}
        type="file"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          const targetId = replaceTargetDocId;
          e.target.value = '';
          setReplaceTargetDocId(null);
          if (!file || !docsCandidate || !targetId) return;
          const id = `hr-${docsCandidate.id}-${Date.now()}`;
          const ref = await saveFileToStore(id, file);
          replaceHrJoiningAttachment(docsCandidate.id, targetId, ref);
        }}
      />

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-md border border-neutral-200 bg-white px-3 py-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-xs">
          <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search ID, name, email, designation..."
            className="w-full rounded border border-neutral-300 bg-white pl-8 pr-2.5 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by status"
          className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
        >
          {FILTER_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt === 'All' ? 'All Statuses' : opt}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                <th className="px-3 py-2.5">Candidate ID</th>
                <th className="px-3 py-2.5">Candidate Name</th>
                <th className="px-3 py-2.5">Email &amp; Phone</th>
                <th className="px-3 py-2.5">Designation</th>
                <th className="px-3 py-2.5">DOJ</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right w-16">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 text-xs">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-10 text-center text-neutral-500">
                    No candidates awaiting joining.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((candidate) => (
                  <tr key={candidate.id} className="hover:bg-neutral-50/80">
                    <td className="px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                      {candidate.candidateId}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-neutral-950 whitespace-nowrap">
                      {getFullName(candidate)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="text-neutral-900">{candidate.email}</div>
                      <div className="text-[11px] text-neutral-500">{candidate.phone}</div>
                    </td>
                    <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                      {candidate.designation}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        aria-label={`Offer DOJ for ${getFullName(candidate)}`}
                        className="text-xs text-neutral-900"
                      >
                        {formatDate(candidate.dateOfJoining)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {renderStatusControl(candidate)}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <ActionMenu
                        ariaLabel={`Actions for ${getFullName(candidate)}`}
                        items={buildActionsMenu(candidate)}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={safePage}
          totalItems={filteredCandidates.length}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </div>

      {/* View Candidate Drawer (Read-only) */}
      <Drawer
        open={Boolean(viewCandidate)}
        onClose={() => setViewCandidateId(null)}
        title="Candidate Details"
        subtitle={
          viewCandidate
            ? `${getFullName(viewCandidate)} — ${viewCandidate.candidateId}`
            : undefined
        }
        widthClass="max-w-xl"
        footer={
          <button
            type="button"
            onClick={() => setViewCandidateId(null)}
            className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
          >
            Close
          </button>
        }
      >
        {viewCandidate && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded border border-neutral-200 bg-neutral-50 p-3.5">
              {renderInfoField('Candidate ID', viewCandidate.candidateId)}
              {renderInfoField('Joining Status', viewCandidate.joiningStatus)}
              {renderInfoField(
                'Full Name',
                `${viewCandidate.salutation} ${getFullName(viewCandidate)}`,
              )}
              {renderInfoField("Father's Name", viewCandidate.fatherName)}
              {renderInfoField('Email Address', viewCandidate.email)}
              {renderInfoField('Phone Number', viewCandidate.phone)}
              {renderInfoField('Designation', viewCandidate.designation)}
              {renderInfoField(
                'Confirmed DOJ',
                formatDate(viewCandidate.actualJoiningDate || viewCandidate.dateOfJoining),
              )}
              {renderInfoField('Offer Number', viewCandidate.offerNumber)}
              {renderInfoField('Annual CTC', formatINR(viewCandidate.annualCtc))}
            </div>
            <div className="rounded border border-neutral-200 bg-white p-3.5 space-y-2">
              {renderInfoField('Annual CTC in Words', viewCandidate.annualCtcWords)}
              {renderInfoField(
                'Address',
                [
                  viewCandidate.addressLine1,
                  viewCandidate.addressLine2,
                  `${viewCandidate.city}, ${viewCandidate.state} - ${viewCandidate.pinCode}`,
                ]
                  .filter(Boolean)
                  .join(', '),
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Edit Candidate Drawer (reusing CandidateFormDrawer) */}
      <CandidateFormDrawer
        open={Boolean(editCandidate)}
        onClose={() => setEditCandidateId(null)}
        candidateIdPreview={editCandidate?.candidateId || ''}
        editingCandidate={
          editCandidate
            ? ({ ...editCandidate, status: 'Accepted' } as OfferedCandidate)
            : null
        }
        onSave={(form) => {
          if (editCandidate) {
            updateJoiningCandidate(editCandidate.id, form);
          }
        }}
      />

      {/* Candidate Documents Drawer — Clean View & Download */}
      <Drawer
        open={Boolean(manageDocsCandidate)}
        onClose={() => {
          setManageDocsCandidateId(null);
          clearDocPreview();
        }}
        title="Candidate Documents"
        subtitle={
          manageDocsCandidate
            ? `${getFullName(manageDocsCandidate)} — ${manageDocsCandidate.candidateId}`
            : undefined
        }
        widthClass="max-w-2xl"
        footer={
          <button
            type="button"
            onClick={() => {
              setManageDocsCandidateId(null);
              clearDocPreview();
            }}
            className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
          >
            Close
          </button>
        }
      >
        {manageDocsCandidate && (
          <div className="space-y-4">
            {/* Offer Letter row */}
            {manageDocsCandidate.generatedOffer && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-neutral-200 bg-neutral-50 px-3.5 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-neutral-900 truncate">
                      {manageDocsCandidate.generatedOffer.fileName}
                    </div>
                    <div className="text-[11px] text-neutral-500">Offer Letter</div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      clearDocPreview();
                      setPreviewDocTitle('Offer Letter');
                      setPreviewDocText(manageDocsCandidate.generatedOffer!.renderedText);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-800 hover:bg-neutral-50"
                  >
                    <Eye className="w-3 h-3" />
                    View
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadOffer(manageDocsCandidate)}
                    className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-800 hover:bg-neutral-50"
                  >
                    <Download className="w-3 h-3" />
                    Download
                  </button>
                </div>
              </div>
            )}

            {/* Submitted Forms & Documents */}
            <div className="divide-y divide-neutral-200 rounded border border-neutral-200 bg-white">
              {manageDocsCandidate.documentChecks.map((doc) => {
                const subFileName = doc.submittedFile?.fileName || doc.fileName || '';
                const dateStr = doc.submittedAt || doc.uploadedAt;
                return (
                  <div
                    key={doc.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-neutral-900">{doc.label}</div>
                      <div className="text-[11px] text-neutral-500 truncate">
                        {subFileName || 'Submitted form'}
                        {dateStr ? ` · ${formatDate(dateStr)}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void openStoredPreview(
                            doc.submittedFile || doc.originalFile,
                            doc.submittedFile?.fileName || doc.label,
                            `${doc.label}\nCandidate: ${getFullName(manageDocsCandidate)} (${manageDocsCandidate.candidateId})${subFileName ? `\nFile: ${subFileName}` : ''}`,
                          )
                        }
                        className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-800 hover:bg-neutral-50"
                      >
                        <Eye className="w-3 h-3" />
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadFileById(
                            doc.submittedFile?.fileId || doc.originalFile?.fileId,
                            doc.submittedFile?.fileName || doc.originalFile?.fileName || doc.label,
                            `${doc.label}\nCandidate: ${getFullName(manageDocsCandidate)}`,
                          )
                        }
                        className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-800 hover:bg-neutral-50"
                      >
                        <Download className="w-3 h-3" />
                        Download
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {previewDocTitle && (
              <div className="rounded border border-neutral-200 bg-neutral-50 p-4 space-y-2">
                <div className="flex items-center justify-between border-b border-neutral-200 pb-2">
                  <span className="text-xs font-semibold text-neutral-900">{previewDocTitle}</span>
                  <button
                    type="button"
                    onClick={clearDocPreview}
                    className="text-[11px] text-blue-700 hover:underline"
                  >
                    Hide preview
                  </button>
                </div>
                {previewDocUrl && previewDocMime.startsWith('image/') && (
                  <img
                    src={previewDocUrl}
                    alt={previewDocTitle}
                    className="max-h-72 rounded border border-neutral-200"
                  />
                )}
                {previewDocUrl && previewDocMime === 'application/pdf' && (
                  <iframe
                    title={previewDocTitle}
                    src={previewDocUrl}
                    className="w-full h-72 rounded border border-neutral-200"
                  />
                )}
                {!previewDocUrl && (
                  <div className="whitespace-pre-wrap text-xs text-neutral-800 leading-relaxed">
                    {previewDocText}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Employment Letter Preview & Download Drawer (from Actions Menu) */}
      <Drawer
        open={Boolean(empPreviewCandidate && empPreviewCandidate.generatedEmploymentLetter)}
        onClose={() => setEmpPreviewCandidateId(null)}
        title="Employment Letter"
        centered
        subtitle={
          empPreviewCandidate
            ? `${getFullName(empPreviewCandidate)} — ${empPreviewCandidate.generatedEmploymentLetter?.fileName}`
            : undefined
        }
        widthClass="max-w-2xl"
        footer={
          empPreviewCandidate && (
            <>
              <button
                type="button"
                onClick={() => setEmpPreviewCandidateId(null)}
                className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => handleDownloadEmploymentPdf(empPreviewCandidate)}
                className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </button>
            </>
          )
        }
      >
        {empPreviewCandidate?.generatedEmploymentLetter && (
          <div className="rounded border border-neutral-200 bg-white shadow-sm">
            <div className="h-1.5 w-full bg-blue-600 rounded-t" />
            <div className="p-5 sm:p-6 whitespace-pre-wrap text-[12.5px] leading-relaxed text-neutral-900 font-sans">
              {empPreviewCandidate.generatedEmploymentLetter.renderedText}
            </div>
          </div>
        )}
      </Drawer>

      {/* Send Reminder Drawer */}
      <Drawer
        open={Boolean(reminderCandidate)}
        onClose={() => setReminderCandidateId(null)}
        title="Send Reminder"
        subtitle={
          reminderCandidate
            ? `${getFullName(reminderCandidate)} — ${reminderCandidate.joiningStatus}`
            : undefined
        }
        widthClass="max-w-xl"
        footer={
          reminderCandidate && (
            <>
              <button
                type="button"
                onClick={() => setReminderCandidateId(null)}
                className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  sendJoiningReminder(reminderCandidate.id, reminderSubject, reminderBody);
                  setReminderCandidateId(null);
                }}
                className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                Send Reminder
              </button>
            </>
          )
        }
      >
        {reminderCandidate && (
          <div className="space-y-4 text-xs">
            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                Candidate Email
              </label>
              <input
                type="email"
                readOnly
                value={reminderCandidate.email}
                className="w-full rounded border border-neutral-200 bg-neutral-100 px-2.5 py-1.5 text-xs text-neutral-700"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">Subject</label>
              <input
                type="text"
                value={reminderSubject}
                onChange={(e) => setReminderSubject(e.target.value)}
                className="w-full rounded border border-neutral-300 px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                Email Content (Simulated)
              </label>
              <textarea
                rows={7}
                value={reminderBody}
                onChange={(e) => setReminderBody(e.target.value)}
                className="w-full rounded border border-neutral-300 px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>
        )}
      </Drawer>

      {/* History Timeline Drawer */}
      <HistoryDrawer
        open={Boolean(historyCandidate)}
        onClose={() => setHistoryCandidateId(null)}
        title="Activity History"
        subtitle={
          historyCandidate
            ? `${getFullName(historyCandidate)} — ${historyCandidate.candidateId}`
            : undefined
        }
        entries={resolvedCandidateHistory}
      />

      {/* Step 1: Email for Documents Drawer */}
      <Drawer
        open={Boolean(docsCandidate)}
        onClose={() => setDocsCandidateId(null)}
        title="Email for Documents"
        centered
        subtitle={
          docsCandidate ? `${getFullName(docsCandidate)} — ${docsCandidate.designation}` : undefined
        }
        widthClass="max-w-xl"
        footer={
          docsCandidate && (
            <>
              <button
                type="button"
                onClick={() => setDocsCandidateId(null)}
                className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
              >
                Cancel
              </button>
               {!docsCandidate.documentsEmailSentAt ? (
                 <button
                   type="button"
                   disabled={selectedDocIds.length === 0}
                   onClick={() => {
                     const result = sendDocumentsRequestEmail(docsCandidate.id, emailSubject, emailBody, selectedDocIds);
                     if (result.success) setDocsCandidateId(null);
                   }}
                   className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45"
                 >
                   Send Email ({selectedDocIds.length} selected)
                 </button>
               ) : null}
            </>
          )
        }
      >
        {docsCandidate && (
          <div className="space-y-4 text-xs">
            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                Candidate Email
              </label>
              <input
                type="email"
                readOnly
                value={docsCandidate.email}
                className="w-full rounded border border-neutral-200 bg-neutral-100 px-2.5 py-1.5 text-xs text-neutral-700"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">Subject</label>
              <input
                type="text"
                value={emailSubject}
                readOnly={Boolean(docsCandidate.documentsEmailSentAt)}
                onChange={(e) => setEmailSubject(e.target.value)}
                className="w-full rounded border border-neutral-300 px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none read-only:bg-neutral-50"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                Email Content (Simulated)
              </label>
              <textarea
                rows={8}
                value={emailBody}
                readOnly={Boolean(docsCandidate.documentsEmailSentAt)}
                onChange={(e) => setEmailBody(e.target.value)}
                className="w-full rounded border border-neutral-300 px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none read-only:bg-neutral-50"
              />
            </div>

            <div>
               <div className="flex items-center justify-between gap-2 mb-2">
                 <div className="flex items-center gap-2">
                   {!docsCandidate.documentsEmailSentAt && (
                     <input
                       type="checkbox"
                       checked={
                         docsCandidate.documentChecks.length > 0 &&
                         docsCandidate.documentChecks.every((d) => selectedDocIds.includes(d.id))
                       }
                       onChange={() => {
                         const allIds = docsCandidate.documentChecks.map((d) => d.id);
                         const allSelected = allIds.every((id) => selectedDocIds.includes(id));
                         setSelectedDocIds(allSelected ? [] : allIds);
                       }}
                       className="rounded border-neutral-300 accent-blue-600"
                     />
                   )}
                   <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                     Attached NDA & Required Forms
                   </div>
                 </div>
                {!docsCandidate.documentsEmailSentAt && (
                  <button
                    type="button"
                    onClick={() => attachMultiRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded border border-blue-600 bg-white px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                  >
                    <Paperclip className="w-3 h-3" />
                    Attach Documents
                  </button>
                )}
              </div>
              <div className="divide-y divide-neutral-200 rounded border border-neutral-200 bg-white">
                {docsCandidate.documentChecks.map((doc) => {
                  const origFile = doc.originalFile;
                  const previewUrl = !origFile && onboardingFormUrl(doc.label, true);
                  return (
                    <div
                      key={doc.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <label className="flex min-w-0 items-center gap-2.5 text-neutral-700">
                        <input
                          type="checkbox"
                          checked={selectedDocIds.includes(doc.id)}
                          onChange={() => toggleSelectedDoc(doc.id)}
                          className="rounded border-neutral-300 accent-blue-600"
                        />
                        <div className="min-w-0">
                          <div className="truncate">
                            {doc.label}
                          </div>
                          {origFile && (
                            <div className="text-[10px] text-blue-700 truncate">
                              File: {origFile.fileName}
                            </div>
                          )}
                        </div>
                      </label>

                      {!docsCandidate.documentsEmailSentAt && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            title="Preview"
                            onClick={() => {
                              if (previewUrl) {
                                window.open(previewUrl, '_blank', 'noopener,noreferrer');
                                return;
                              }
                              setDocsCandidateId(null);
                              setManageDocsCandidateId(docsCandidate.id);
                              void openStoredPreview(
                                origFile,
                                doc.label,
                                `${doc.label}\nOriginal form ready to attach and send.`,
                              );
                            }}
                            className="rounded border border-neutral-300 p-1 text-neutral-700 hover:bg-neutral-50"
                          >
                            <Eye className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title="Download"
                            onClick={() =>
                              void downloadFileById(
                                origFile?.fileId,
                                origFile?.fileName || doc.label,
                                `${doc.label}\nOriginal form template.`,
                              )
                            }
                            className="rounded border border-neutral-300 p-1 text-neutral-700 hover:bg-neutral-50"
                          >
                            <Download className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title="Replace file"
                            onClick={() => {
                              setReplaceTargetDocId(doc.id);
                              replaceAttachRef.current?.click();
                            }}
                            className="rounded border border-blue-200 p-1 text-blue-700 hover:bg-blue-50"
                          >
                            <RefreshCw className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title="Remove"
                            onClick={() => removeHrJoiningAttachment(docsCandidate.id, doc.id)}
                            className="rounded border border-red-200 p-1 text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {/* Step 2: Employment Letter Drawer */}
      <Drawer
        open={Boolean(empLetterCandidate)}
        onClose={() => setEmpLetterCandidateId(null)}
        title="Employment Letter"
        centered
        subtitle={
          empLetterCandidate
            ? `${getFullName(empLetterCandidate)} — ${empLetterCandidate.designation} · DOJ: ${formatDate(empLetterCandidate.actualJoiningDate || empLetterCandidate.dateOfJoining)}`
            : undefined
        }
        widthClass="max-w-2xl"
        footer={
          empLetterCandidate && (
            <>
              <button
                type="button"
                onClick={() => setEmpLetterCandidateId(null)}
                className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!empLetterCandidate.actualJoiningDate?.trim()}
                onClick={() => generateEmploymentLetter(empLetterCandidate.id)}
                className="rounded border border-blue-600 bg-white px-3.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Generate Employment Letter
              </button>
              <button
                type="button"
                disabled={
                  !empLetterCandidate.actualJoiningDate?.trim() ||
                  !empLetterCandidate.generatedEmploymentLetter ||
                  empLetterCandidate.generatedEmploymentLetter.confirmedDoj !==
                  empLetterCandidate.actualJoiningDate
                }
                onClick={() => {
                  const res = sendEmploymentLetter(empLetterCandidate.id);
                  if (res.success) setEmpLetterCandidateId(null);
                }}
                className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Send Employment Letter
              </button>
            </>
          )
        }
      >
        {empLetterCandidate && (
          <div className="space-y-4">
            {!empLetterCandidate.actualJoiningDate?.trim() && (
              <div className="flex items-center gap-2 rounded border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Please set a valid confirmed DOJ in the table before generating the letter.</span>
              </div>
            )}

            <div className="rounded border border-neutral-200 bg-white shadow-sm">
              <div className="h-1.5 w-full bg-blue-600 rounded-t" />
              <div className="p-5 sm:p-6 whitespace-pre-wrap text-[12.5px] leading-relaxed text-neutral-900 font-sans">
                {empLetterPreview}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {mappingCandidate && (
        <div className="fixed inset-0 z-[100] flex h-screen w-screen items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-md rounded-md border border-neutral-200 bg-white shadow-xl">
            <div className="border-b border-neutral-200 px-5 py-4">
              <h2 className="text-sm font-semibold text-neutral-950">Map Client & PO</h2>
              <p className="mt-1 text-xs text-neutral-500">{getFullName(mappingCandidate)} — {mappingCandidate.candidateId}</p>
            </div>
            <div className="space-y-4 px-5 py-5">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-neutral-700">Candidate Name</span>
                <input
                  readOnly
                  value={getFullName(mappingCandidate)}
                  className="h-9 w-full rounded border border-neutral-200 bg-neutral-50 px-3 text-xs text-neutral-700"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-neutral-700">Client *</span>
                <select
                  className="h-9 w-full rounded border border-neutral-300 px-3 text-xs outline-none focus:border-blue-500"
                  value={mappingClient}
                  onChange={(event) => {
                    setMappingClient(event.target.value);
                    setMappingPo('');
                    setMappingPoType('Single');
                  }}
                >
                  <option value="">Select client</option>
                  {state.clients.filter((client) => client.status === 'Active').map((client) => (
                    <option key={client.id} value={client.clientName}>{client.clientName}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-neutral-700">PO Type *</span>
                <select
                  className="h-9 w-full rounded border border-neutral-300 px-3 text-xs outline-none focus:border-blue-500"
                  value={mappingPoType}
                  onChange={(event) => {
                    setMappingPoType(event.target.value as 'Single' | 'Group');
                    setMappingPo('');
                  }}
                >
                  <option value="Single">Single PO</option>
                  <option value="Group">Group PO</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-neutral-700">Purchase Order *</span>
                <select
                  className="h-9 w-full rounded border border-neutral-300 px-3 text-xs outline-none focus:border-blue-500"
                  value={mappingPo}
                  disabled={!mappingClient}
                  onChange={(event) => setMappingPo(event.target.value)}
                >
                  <option value="">Select PO</option>
                  {state.purchaseOrders
                    .filter((po) =>
                      (po.clientName === mappingClient ||
                        po.clientId === state.clients.find((client) => client.clientName === mappingClient)?.id) &&
                      po.poType === mappingPoType &&
                      po.status !== 'Expired',
                    )
                    .map((po) => (
                      <option key={po.id} value={po.poNumber}>{po.poNumber}</option>
                    ))}
                </select>
              </label>
              {(() => {
                const selectedPo = state.purchaseOrders.find(
                  (po) =>
                    po.poNumber === mappingPo &&
                    (
                      po.clientName === mappingClient ||
                      po.clientId === state.clients.find((client) => client.clientName === mappingClient)?.id
                    ),
                );
                return (
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-neutral-700">PO Start Date</span>
                      <input readOnly value={selectedPo ? formatDate(selectedPo.poStartDate) : ''} className="h-9 w-full rounded border border-neutral-200 bg-neutral-50 px-3 text-xs" />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-neutral-700">PO Expiry Date</span>
                      <input readOnly value={selectedPo ? formatDate(selectedPo.poEndDate) : ''} className="h-9 w-full rounded border border-neutral-200 bg-neutral-50 px-3 text-xs" />
                    </label>
                  </div>
                );
              })()}
            </div>
            <div className="flex justify-end gap-2 border-t border-neutral-200 px-5 py-3">
              <button
                type="button"
                onClick={() => setMappingCandidate(null)}
                className="rounded border border-neutral-300 px-3.5 py-1.5 text-xs font-medium text-neutral-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  !mappingClient ||
                  !mappingPo ||
                  !state.purchaseOrders.some(
                    (po) =>
                      po.poNumber === mappingPo &&
                      (
                        po.clientName === mappingClient ||
                        po.clientId === state.clients.find((client) => client.clientName === mappingClient)?.id
                      ) &&
                      po.poType === mappingPoType &&
                      po.status !== 'Expired',
                  )
                }
                onClick={() => {
                  const result = mapCandidateClientPo(mappingCandidate.id, mappingClient, mappingPo);
                  if (result.success) setMappingCandidate(null);
                }}
                className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white disabled:cursor-not-allowed disabled:opacity-45"
              >
                Save Mapping
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDocsCandidate && (
        <Drawer
          open
          centered
          title="Documents Received"
          subtitle={`${getFullName(confirmDocsCandidate)} — ${confirmDocsCandidate.designation}`}
          onClose={() => setReceiptCandidateId(null)}
          footer={
            <>
              <button type="button" onClick={() => setReceiptCandidateId(null)} className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100">
                Cancel
              </button>
              <button
                type="button"
                disabled={!allReceived}
                onClick={() => {
                  const result = confirmDocumentsReceived(confirmDocsCandidate.id, verifiedDocIds);
                  if (result.success) setReceiptCandidateId(null);
                  else pushToast('error', 'Unable to Confirm Receipt', result.error);
                }}
                className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Confirm Received
              </button>
            </>
          }
        >
          <fieldset className="min-w-0 text-xs">
            <legend className="mb-3 text-neutral-600">Select each required document you have received.</legend>
            <div className="overflow-hidden rounded border border-neutral-200">
              <div className="flex items-center justify-between bg-neutral-50 px-3 py-2.5">
                <label className="flex cursor-pointer items-center gap-2.5 font-semibold">
                  <input
                    type="checkbox"
                    className="size-4 accent-blue-600"
                    checked={allReceived}
                    disabled={!receiptDocs.length}
                    ref={(input) => {
                      if (input) input.indeterminate = checkedCount > 0 && !allReceived;
                    }}
                    onChange={(event) => setVerifiedDocIds(event.target.checked ? receiptDocs.map((doc) => doc.id) : [])}
                  />
                  Select All
                </label>
                <span aria-live="polite" className="text-neutral-600">{checkedCount} of {receiptDocs.length} selected</span>
              </div>
              <div className="max-h-[50vh] overflow-y-auto">
                {receiptDocs.length === 0 && <p className="p-3">No required documents found for this request.</p>}
                {receiptDocs.map((doc) => {
                  const file = doc.submittedFile || doc.originalFile;
                  const previewUrl = file
                    ? `/onboarding-preview?fileId=${encodeURIComponent(file.fileId)}`
                    : onboardingFormUrl(doc.label, true);
                  return (
                    <div key={doc.id} className="flex items-center justify-between gap-3 border-t border-neutral-200 px-3 py-3">
                      <label className="flex min-w-0 cursor-pointer items-center gap-2.5 text-neutral-800">
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-blue-600"
                          checked={verifiedDocIds.includes(doc.id)}
                          onChange={() => toggleDocCheck(doc.id)}
                        />
                        <span className="min-w-0 break-words">{doc.label}</span>
                      </label>
                      <div className="flex shrink-0 items-center gap-3 font-medium text-blue-600">
                        <a
                          href={previewUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`View ${doc.label}`}
                          className="inline-flex items-center gap-1 hover:underline"
                        >
                          <Eye className="size-3.5" />
                          View
                        </a>
                        <button
                          type="button"
                          aria-label={`Download ${doc.label}`}
                          onClick={() => void downloadFileById(file?.fileId, file?.fileName || doc.label, doc.label)}
                          className="inline-flex items-center gap-1 hover:underline"
                        >
                          <Download className="size-3.5" />
                          Download
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </fieldset>
        </Drawer>
      )}

      {confirmJoinCandidate && (
        <div className="fixed inset-0 z-[100] flex h-screen w-screen items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-md rounded-md border border-neutral-200 bg-white shadow-xl">
            <div className="border-b border-neutral-200 px-5 py-4">
              <h2 className="text-sm font-semibold text-neutral-950">Confirm Candidate Joined</h2>
              <p className="mt-1 text-xs text-neutral-500">{getFullName(confirmJoinCandidate)} — {confirmJoinCandidate.candidateId}</p>
            </div>
            <div className="px-5 py-5">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-neutral-700">Actual Joining Date *</span>
                <input
                  type="date"
                  max={new Date().toISOString().slice(0, 10)}
                  value={confirmJoinDate}
                  onChange={(event) => setConfirmJoinDate(event.target.value)}
                  className="h-9 w-full rounded border border-neutral-300 px-3 text-xs outline-none focus:border-blue-500"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-neutral-200 px-5 py-3">
              <button type="button" onClick={() => setConfirmJoinCandidate(null)} className="rounded border border-neutral-300 px-3.5 py-1.5 text-xs font-medium text-neutral-700">
                Cancel
              </button>
              <button
                type="button"
                disabled={!confirmJoinDate || confirmJoinDate > new Date().toISOString().slice(0, 10)}
                onClick={() => {
                  const result = markCandidateJoined(confirmJoinCandidate.id, confirmJoinDate);
                  if (result.success) setConfirmJoinCandidate(null);
                }}
                className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white disabled:cursor-not-allowed disabled:opacity-45"
              >
                Mark as Joined
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
