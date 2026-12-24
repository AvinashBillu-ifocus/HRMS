import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, Download, Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import type { OfferedCandidate } from '../types/hrms';
import { getFullName } from '../utils/formatters';
import { exportToCsv } from '../utils/csvExport';
import { populateOfferTemplate } from '../templates/offerLetterTemplate';
import { generateOfferLetterPdf } from '../services/pdfService';
import { ColumnSelector, type ColumnOption } from '../components/ui/ColumnSelector';
import { Pagination } from '../components/ui/Pagination';
import { ActionMenu, type ActionMenuItem } from '../components/ui/ActionMenu';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Drawer } from '../components/ui/Drawer';
import { CandidateFormDrawer } from '../components/offered/CandidateFormDrawer';

const COLUMNS: ColumnOption[] = [
  { key: 'candidateId', label: 'Candidate ID', required: true },
  { key: 'name', label: 'Candidate Name', required: true },
  { key: 'contact', label: 'Email & Phone' },
  { key: 'designation', label: 'Designation' },
  { key: 'status', label: 'Status', required: true },
  { key: 'actions', label: 'Actions', required: true },
];

const FILTER_STATUSES = [
  'Generate Letter',
  'Send',
  'Awaiting Response',
  'Rejected',
] as const;

interface StatusActionDropdownProps {
  candidate: OfferedCandidate;
  onGenerateLetter: () => void;
  onSendOffer: () => void;
}

/**
 * Custom portal dropdown so selecting the currently displayed option
 * ("Generate Letter" or "Send") always triggers its action directly.
 */
const StatusActionDropdown: React.FC<StatusActionDropdownProps> = ({
  candidate,
  onGenerateLetter,
  onSendOffer,
}) => {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 152,
  });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const isGenerated = Boolean(candidate.generatedOffer);
  const displayLabel = isGenerated ? 'Send' : 'Generate Letter';

  const updatePosition = () => {
    const btn = btnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const width = Math.max(152, rect.width);
    const estHeight = 76;
    const openUp = window.innerHeight - rect.bottom < estHeight + 8 && rect.top > estHeight + 8;
    setPosition({
      top: openUp ? rect.top - estHeight - 4 : rect.bottom + 4,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
      width,
    });
  };

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        btnRef.current &&
        !btnRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onScroll = () => setOpen(false);
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Status for ${getFullName(candidate)}`}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex min-w-[144px] items-center justify-between gap-2 rounded border px-2.5 py-1 text-xs font-medium focus:outline-none focus:border-blue-600 ${
          isGenerated
            ? 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100/70'
            : 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50'
        }`}
      >
        <span>{displayLabel}</span>
        <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{ top: position.top, left: position.left, width: position.width }}
            className="fixed z-[90] rounded-md border border-neutral-200 bg-white py-1 shadow-xl"
          >
            <button
              type="button"
              role="option"
              aria-selected={!isGenerated}
              onClick={() => {
                setOpen(false);
                onGenerateLetter();
              }}
              className={`block w-full px-3 py-1.5 text-left text-xs font-medium hover:bg-neutral-50 ${
                !isGenerated ? 'text-blue-700 bg-blue-50/50' : 'text-neutral-800'
              }`}
            >
              Generate Letter
            </button>
            <button
              type="button"
              role="option"
              aria-selected={isGenerated}
              disabled={!isGenerated}
              title={!isGenerated ? 'Generate the offer letter PDF first' : undefined}
              onClick={() => {
                if (!isGenerated) return;
                setOpen(false);
                onSendOffer();
              }}
              className={`block w-full px-3 py-1.5 text-left text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40 hover:bg-neutral-50 ${
                isGenerated ? 'text-blue-700 bg-blue-50/50' : 'text-neutral-800'
              }`}
            >
              Send
            </button>
          </div>,
          document.body,
        )}
    </>
  );
};

export const OfferedCandidatesPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    state,
    nextCandidateIdPreview,
    addOfferedCandidate,
    updateOfferedCandidate,
    deleteOfferedCandidate,
    sendOfferForCandidate,
    sendOfferReminder,
    pushToast,
  } = useHRMS();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [designationFilter, setDesignationFilter] = useState<string>('All');
  const [visibleColumns, setVisibleColumns] = useState<string[]>(COLUMNS.map((c) => c.key));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [formOpen, setFormOpen] = useState(false);
  const [editingCandidate, setEditingCandidate] = useState<OfferedCandidate | null>(null);
  const [deletingCandidate, setDeletingCandidate] = useState<OfferedCandidate | null>(null);
  const [viewingOfferCandidateId, setViewingOfferCandidateId] = useState<string | null>(null);

  const viewingOfferCandidate = useMemo(
    () => state.offeredCandidates.find((c) => c.id === viewingOfferCandidateId) ?? null,
    [state.offeredCandidates, viewingOfferCandidateId],
  );

  const designations = useMemo(() => {
    const unique = new Set(state.offeredCandidates.map((c) => c.designation));
    return Array.from(unique).sort();
  }, [state.offeredCandidates]);

  const getDisplayStatus = (c: OfferedCandidate) => {
    if (c.status === 'Rejected') return 'Rejected';
    if (c.status === 'Awaiting Response') return 'Awaiting Response';
    return c.generatedOffer ? 'Send' : 'Generate Letter';
  };

  const filteredCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    const statusOrder: Record<string, number> = {
      'Generate Letter': 0,
      Send: 1,
      'Awaiting Response': 2,
      Rejected: 3,
    };

    return state.offeredCandidates
      .filter((c) => {
        const fullName = getFullName(c).toLowerCase();
        const matchesSearch =
          !q ||
          c.candidateId.toLowerCase().includes(q) ||
          fullName.includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.designation.toLowerCase().includes(q);
        const displayStatus = getDisplayStatus(c);
        const matchesStatus = statusFilter === 'All' || displayStatus === statusFilter;
        const matchesDesignation =
          designationFilter === 'All' || c.designation === designationFilter;
        return matchesSearch && matchesStatus && matchesDesignation;
      })
      .sort((a, b) => {
        const orderA = statusOrder[getDisplayStatus(a)] ?? 99;
        const orderB = statusOrder[getDisplayStatus(b)] ?? 99;
        return orderA - orderB;
      });
  }, [state.offeredCandidates, search, statusFilter, designationFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredCandidates.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredCandidates.slice(start, start + pageSize);
  }, [filteredCandidates, safePage, pageSize]);

  const toggleColumn = (key: string) => {
    setVisibleColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const handleExportCsv = () => {
    exportToCsv(
      'offered_candidates.csv',
      [
        { key: 'candidateId', label: 'Candidate ID', getValue: (r) => r.candidateId },
        { key: 'name', label: 'Candidate Name', getValue: (r) => getFullName(r) },
        { key: 'email', label: 'Email', getValue: (r) => r.email },
        { key: 'phone', label: 'Phone', getValue: (r) => r.phone },
        { key: 'designation', label: 'Designation', getValue: (r) => r.designation },
        { key: 'annualCtc', label: 'Annual CTC', getValue: (r) => r.annualCtc },
        { key: 'dateOfJoining', label: 'Date of Joining', getValue: (r) => r.dateOfJoining },
        { key: 'status', label: 'Status', getValue: (r) => getDisplayStatus(r) },
      ],
      filteredCandidates,
    );
  };

  const buildRowActions = (candidate: OfferedCandidate): ActionMenuItem[] => {
    const items: ActionMenuItem[] = [];

    if (candidate.generatedOffer) {
      items.push({
        label: 'View Offer',
        icon: <Eye className="w-3.5 h-3.5" />,
        onClick: () => setViewingOfferCandidateId(candidate.id),
      });
    }

    items.push({
      label: 'Edit',
      icon: <Pencil className="w-3.5 h-3.5" />,
      onClick: () => {
        setEditingCandidate(candidate);
        setFormOpen(true);
      },
    });

    if (candidate.status === 'Awaiting Response') {
      items.push({
        label: 'Send Reminder',
        icon: <Bell className="w-3.5 h-3.5" />,
        onClick: () => sendOfferReminder(candidate.id),
      });
    }

    items.push({
      label: 'Delete',
      icon: <Trash2 className="w-3.5 h-3.5" />,
      destructive: true,
      onClick: () => setDeletingCandidate(candidate),
    });

    return items;
  };

  const showCol = (key: string) => visibleColumns.includes(key);

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold text-neutral-950 tracking-tight">
          Offered Candidates
        </h1>
        <button
          type="button"
          onClick={() => {
            setEditingCandidate(null);
            setFormOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Offered Candidate
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-neutral-200 bg-white px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search ID, name, email, phone..."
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
            <option value="All">All Statuses</option>
            {FILTER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>

          <select
            value={designationFilter}
            onChange={(e) => {
              setDesignationFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by designation"
            className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
          >
            <option value="All">All Designations</option>
            {designations.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <ColumnSelector
            columns={COLUMNS}
            visibleKeys={visibleColumns}
            onToggle={toggleColumn}
          />
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
          >
            <Download className="w-3.5 h-3.5 text-neutral-600" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                {showCol('candidateId') && <th className="px-3 py-2.5">Candidate ID</th>}
                {showCol('name') && <th className="px-3 py-2.5">Candidate Name</th>}
                {showCol('contact') && <th className="px-3 py-2.5">Email &amp; Phone</th>}
                {showCol('designation') && <th className="px-3 py-2.5">Designation</th>}
                {showCol('status') && <th className="px-3 py-2.5">Status</th>}
                {showCol('actions') && <th className="px-3 py-2.5 text-right w-16">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 text-xs">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleColumns.length}
                    className="px-3 py-10 text-center text-neutral-500"
                  >
                    No offered candidates found matching your criteria.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((candidate) => {
                  const isRejected = candidate.status === 'Rejected';
                  const isAwaiting = candidate.status === 'Awaiting Response';

                  return (
                    <tr key={candidate.id} className="hover:bg-neutral-50/80">
                      {showCol('candidateId') && (
                        <td className="px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                          {candidate.candidateId}
                        </td>
                      )}
                      {showCol('name') && (
                        <td className="px-3 py-2.5 font-medium text-neutral-950 whitespace-nowrap">
                          {getFullName(candidate)}
                        </td>
                      )}
                      {showCol('contact') && (
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="text-neutral-900">{candidate.email}</div>
                          <div className="text-[11px] text-neutral-500">{candidate.phone}</div>
                        </td>
                      )}
                      {showCol('designation') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {candidate.designation}
                        </td>
                      )}
                      {showCol('status') && (
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {isRejected ? (
                            <span className="inline-flex items-center rounded border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700">
                              Rejected
                            </span>
                          ) : isAwaiting ? (
                            <span className="inline-flex items-center rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                              Awaiting Response
                            </span>
                          ) : (
                            <StatusActionDropdown
                              candidate={candidate}
                              onGenerateLetter={() =>
                                navigate(`/offered-candidates/${candidate.id}/generate-letter`)
                              }
                              onSendOffer={() => sendOfferForCandidate(candidate.id)}
                            />
                          )}
                        </td>
                      )}
                      {showCol('actions') && (
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <ActionMenu
                            ariaLabel={`Actions for ${getFullName(candidate)}`}
                            items={buildRowActions(candidate)}
                          />
                        </td>
                      )}
                    </tr>
                  );
                })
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

      {/* Add / Edit Drawer */}
      <CandidateFormDrawer
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingCandidate(null);
        }}
        candidateIdPreview={nextCandidateIdPreview}
        editingCandidate={editingCandidate}
        onSave={(form) => {
          if (editingCandidate) {
            updateOfferedCandidate(editingCandidate.id, form);
          } else {
            addOfferedCandidate(form);
          }
        }}
      />

      {/* View Offer Drawer */}
      <Drawer
        open={Boolean(viewingOfferCandidate)}
        onClose={() => setViewingOfferCandidateId(null)}
        title="Offer Letter"
        subtitle={
          viewingOfferCandidate
            ? `${getFullName(viewingOfferCandidate)} — ${viewingOfferCandidate.designation} (${viewingOfferCandidate.offerNumber})`
            : undefined
        }
        widthClass="max-w-2xl"
        footer={
          viewingOfferCandidate && (
            <>
              <button
                type="button"
                onClick={() => setViewingOfferCandidateId(null)}
                className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    const fileName = generateOfferLetterPdf(viewingOfferCandidate, true);
                    pushToast('success', 'PDF Downloaded', `${fileName} downloaded.`);
                  } catch {
                    pushToast('error', 'Download Failed', 'Could not download offer letter PDF.');
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </button>
            </>
          )
        }
      >
        {viewingOfferCandidate && (
          <div className="rounded-md border border-neutral-200 bg-white shadow-sm overflow-hidden">
            <div className="h-1.5 w-full bg-blue-600" />
            <div className="p-5 sm:p-6 space-y-5 text-[12.5px] leading-relaxed text-neutral-900 font-sans">
              <div className="whitespace-pre-wrap">
                {populateOfferTemplate(viewingOfferCandidate)}
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-neutral-100">
                <a
                  href={`/offer-response/${viewingOfferCandidate.responseToken}?action=accept`}
                  className="inline-flex items-center justify-center rounded bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Accept Offer
                </a>
                <a
                  href={`/offer-response/${viewingOfferCandidate.responseToken}?action=reject`}
                  className="inline-flex items-center justify-center rounded border border-red-300 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
                >
                  Reject Offer
                </a>
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deletingCandidate)}
        title="Delete Offered Candidate"
        description={
          deletingCandidate
            ? `Are you sure you want to delete ${getFullName(deletingCandidate)} (${deletingCandidate.candidateId})? Any associated pending simulated reminders will also be removed.`
            : ''
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setDeletingCandidate(null)}
        onConfirm={() => {
          if (deletingCandidate) {
            deleteOfferedCandidate(deletingCandidate.id);
          }
          setDeletingCandidate(null);
        }}
      />
    </div>
  );
};
