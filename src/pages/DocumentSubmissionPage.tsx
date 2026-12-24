import React, { useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import type { StoredFileRef } from '../types/hrms';
import { downloadFileById, getFileFromStore, saveFileToStore } from '../services/fileStore';
import { formatDate, getFullName } from '../utils/formatters';

const ALLOWED_EXTENSIONS = ['.pdf', '.doc', '.docx', '.png', '.jpg', '.jpeg', '.txt'];

function isAllowedFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

interface PendingAdditionalDoc {
  tempId: string;
  label: string;
  fileRef: StoredFileRef;
}

export const DocumentSubmissionPage: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  const { state, submitCandidateDocuments } = useHRMS();

  const candidate = useMemo(
    () =>
      state.joiningCandidates.find(
        (jc) =>
          jc.documentsToken === token ||
          `doc-${jc.candidateId.toLowerCase()}` === token,
      ) ?? null,
    [state.joiningCandidates, token],
  );

  const [stagedFiles, setStagedFiles] = useState<Record<string, StoredFileRef>>({});
  const [additionalDocs, setAdditionalDocs] = useState<PendingAdditionalDoc[]>([]);
  const [newAddLabel, setNewAddLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const [previewTitle, setPreviewTitle] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string>('');
  const [previewText, setPreviewText] = useState<string>('');

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const addInputRef = useRef<HTMLInputElement>(null);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);

  const clearPreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPreviewTitle(null);
    setPreviewText('');
    setPreviewMime('');
  };

  const handlePreviewStored = async (
    fileRef: StoredFileRef | undefined,
    fallbackTitle: string,
    fallbackText: string,
  ) => {
    clearPreview();
    setPreviewTitle(fileRef?.fileName || fallbackTitle);
    if (fileRef?.fileId) {
      const rec = await getFileFromStore(fileRef.fileId);
      if (rec) {
        if (rec.mimeType.startsWith('image/') || rec.mimeType === 'application/pdf') {
          setPreviewMime(rec.mimeType);
          setPreviewUrl(URL.createObjectURL(rec.blob));
          return;
        }
        if (rec.mimeType.startsWith('text/')) {
          setPreviewText(await rec.blob.text());
          return;
        }
      }
    }
    setPreviewText(fallbackText);
  };

  const handleDocFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetDocId = activeDocId;
    e.target.value = '';
    setActiveDocId(null);
    if (!file || !targetDocId) return;

    if (!isAllowedFile(file)) {
      setErrorMsg(`Unsupported file format for "${file.name}". Allowed: ${ALLOWED_EXTENSIONS.join(', ')}.`);
      return;
    }

    setErrorMsg(null);
    const id = `sub-${targetDocId}-${Date.now()}`;
    const ref = await saveFileToStore(id, file);
    setStagedFiles((prev) => ({ ...prev, [targetDocId]: ref }));
  };

  const handleAddFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!isAllowedFile(file)) {
      setErrorMsg(`Unsupported file format for "${file.name}". Allowed: ${ALLOWED_EXTENSIONS.join(', ')}.`);
      return;
    }

    setErrorMsg(null);
    const id = `add-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const ref = await saveFileToStore(id, file);
    setAdditionalDocs((prev) => [
      ...prev,
      { tempId: id, label: newAddLabel.trim() || file.name, fileRef: ref },
    ]);
    setNewAddLabel('');
  };

  const handleSubmit = () => {
    if (!candidate) return;
    setErrorMsg(null);

    const requiredDocs = candidate.documentChecks.filter(
      (d) => !d.isAdditional && d.mandatory !== false,
    );
    const missingMandatory = requiredDocs.filter((d) => {
      const hasStaged = Boolean(stagedFiles[d.id]);
      const hasExistingValid =
        Boolean(d.submittedFile) && d.status !== 'Correction Required';
      return !hasStaged && !hasExistingValid;
    });

    if (missingMandatory.length > 0) {
      setErrorMsg(
        `Please upload completed copies for: ${missingMandatory.map((d) => d.label).join(', ')}.`,
      );
      return;
    }

    const res = submitCandidateDocuments(
      token,
      stagedFiles,
      additionalDocs.map((a) => ({ label: a.label, fileRef: a.fileRef })),
    );

    if (!res.success) {
      setErrorMsg(res.error || 'Submission failed.');
      return;
    }

    setStagedFiles({});
    setAdditionalDocs([]);
    setSubmitted(true);
  };

  const renderBrandHeader = () => (
    <div className="flex items-center gap-2.5 border-b border-neutral-200 px-6 py-4">
      <div className="flex h-8 w-8 items-center justify-center rounded bg-blue-600 text-white font-bold text-sm">
        iF
      </div>
      <div className="leading-tight">
        <div className="text-sm font-bold text-neutral-950">
          iFocus <span className="text-blue-600">Systec</span>
        </div>
        <div className="text-[10px] font-medium uppercase tracking-wider text-neutral-500">
          Candidate Document Submission
        </div>
      </div>
    </div>
  );

  if (!candidate) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
        <div className="w-full max-w-lg rounded-md border border-neutral-200 bg-white shadow-sm overflow-hidden">
          {renderBrandHeader()}
          <div className="p-6 flex items-start gap-2.5 text-red-700 text-xs">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-sm font-semibold">Invalid Submission Link</h1>
              <p className="text-neutral-600 mt-1">
                This document submission link could not be found. Please contact the iFocus Systec HR team.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
        <div className="w-full max-w-lg rounded-md border border-neutral-200 bg-white shadow-sm overflow-hidden">
          {renderBrandHeader()}
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-green-600 shrink-0 mt-0.5" />
              <div>
                <h1 className="text-sm font-semibold text-neutral-950">Documents Submitted</h1>
                <p className="text-xs text-neutral-600 mt-1">
                  Thank you, {getFullName(candidate)}. Your documents have been received and sent to our HR team for verification.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-neutral-100 text-xs">
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="text-blue-700 hover:underline font-medium"
              >
                View submitted documents
              </button>
              <Link to="/candidate-join" className="text-neutral-600 hover:underline">
                Return to HR Portal
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const requiredForms = candidate.documentChecks.filter((d) => !d.isAdditional && (!candidate.sentDocumentIds || candidate.sentDocumentIds.includes(d.id)));

  return (
    <div className="min-h-screen bg-neutral-50 py-8 px-4">
      <input
        ref={uploadInputRef}
        type="file"
        accept={ALLOWED_EXTENSIONS.join(',')}
        className="hidden"
        onChange={handleDocFileChange}
      />
      <input
        ref={addInputRef}
        type="file"
        accept={ALLOWED_EXTENSIONS.join(',')}
        className="hidden"
        onChange={handleAddFileChange}
      />

      <div className="mx-auto max-w-3xl rounded-md border border-neutral-200 bg-white shadow-sm overflow-hidden">
        {renderBrandHeader()}

        <div className="p-6 space-y-5">
          <div>
            <h1 className="text-base font-semibold text-neutral-950">
              {getFullName(candidate)} — {candidate.designation}
            </h1>
            <p className="text-xs text-neutral-600 mt-1">
              Download each form, complete and sign it, upload the completed version, and attach any supporting documents below. Accepted formats: PDF, DOC, DOCX, PNG, JPG, TXT.
            </p>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Required Forms Attached by HR */}
          <div className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-neutral-600">
              Required Forms
            </h2>
            <div className="divide-y divide-neutral-200 rounded border border-neutral-200 bg-white">
              {requiredForms.map((doc) => {
                const staged = stagedFiles[doc.id];
                const activeFile = staged || doc.submittedFile;
                const needsCorrection = doc.status === 'Correction Required';

                return (
                  <div key={doc.id} className="p-3.5 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-medium text-neutral-950">{doc.label}</span>
                          {doc.mandatory !== false && (
                            <span className="text-[10px] font-medium text-red-600">*</span>
                          )}
                          {doc.status && (
                            <span
                              className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                                doc.status === 'Verified'
                                  ? 'border-blue-200 bg-blue-50 text-blue-700'
                                  : doc.status === 'Correction Required'
                                    ? 'border-red-300 bg-red-50 text-red-700'
                                    : doc.status === 'Received'
                                      ? 'border-neutral-300 bg-neutral-100 text-neutral-800'
                                      : 'border-neutral-200 bg-white text-neutral-600'
                              }`}
                            >
                              {doc.status}
                            </span>
                          )}
                        </div>
                        {doc.originalFile && (
                          <div className="text-[11px] text-neutral-500 mt-0.5">
                            Original form: {doc.originalFile.fileName}
                          </div>
                        )}
                        {needsCorrection && doc.correctionReason && (
                          <div className="text-[11px] text-red-700 mt-1">
                            Correction reason: {doc.correctionReason}
                          </div>
                        )}
                        {activeFile && (
                          <div className="text-[11px] text-blue-700 mt-1">
                            {staged ? 'Selected: ' : 'Submitted: '}
                            {activeFile.fileName}
                            {!staged && doc.submittedAt ? ` (${formatDate(doc.submittedAt)})` : ''}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void downloadFileById(
                              doc.originalFile?.fileId,
                              doc.originalFile?.fileName || doc.label,
                              `${doc.label}\nOriginal form provided by iFocus Systec HR for ${getFullName(candidate)}.`,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2 py-1 text-[11px] font-medium text-neutral-800 hover:bg-neutral-50"
                        >
                          <Download className="w-3 h-3" />
                          Form
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setActiveDocId(doc.id);
                            uploadInputRef.current?.click();
                          }}
                          className="inline-flex items-center gap-1 rounded border border-blue-600 bg-white px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                        >
                          <Upload className="w-3 h-3" />
                          {activeFile ? 'Replace' : 'Upload'}
                        </button>

                        {activeFile && (
                          <button
                            type="button"
                            onClick={() =>
                              void handlePreviewStored(
                                activeFile,
                                activeFile.fileName,
                                `${doc.label}\nFile: ${activeFile.fileName}`,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2 py-1 text-[11px] font-medium text-neutral-800 hover:bg-neutral-50"
                          >
                            <Eye className="w-3 h-3" />
                            Preview
                          </button>
                        )}

                        {staged && (
                          <button
                            type="button"
                            onClick={() =>
                              setStagedFiles((prev) => {
                                const next = { ...prev };
                                delete next[doc.id];
                                return next;
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="w-3 h-3" />
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Add Additional Supporting Documents */}
          <div className="space-y-2 border-t border-neutral-200 pt-4">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-neutral-600">
              Additional Supporting Documents
            </h2>
            <p className="text-[11px] text-neutral-500">
              Upload identity proof, educational certificates, previous employment documents, or bank account proof.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newAddLabel}
                onChange={(e) => setNewAddLabel(e.target.value)}
                placeholder="Document label (e.g. PAN Card, Degree Certificate)"
                className="flex-1 min-w-[200px] rounded border border-neutral-300 px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => addInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded border border-blue-600 bg-white px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Additional Documents
              </button>
            </div>

            {additionalDocs.length > 0 && (
              <div className="divide-y divide-neutral-200 rounded border border-neutral-200 bg-white mt-2">
                {additionalDocs.map((item) => (
                  <div key={item.tempId} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-medium text-neutral-900 truncate">{item.label}</div>
                        <div className="text-[11px] text-neutral-500 truncate">{item.fileRef.fileName}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void handlePreviewStored(item.fileRef, item.label, `${item.label}\n${item.fileRef.fileName}`)
                        }
                        className="rounded border border-neutral-300 px-2 py-1 text-[11px] hover:bg-neutral-50"
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setAdditionalDocs((prev) => prev.filter((a) => a.tempId !== item.tempId))
                        }
                        className="rounded border border-red-200 px-2 py-1 text-[11px] text-red-700 hover:bg-red-50"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {previewTitle && (
            <div className="rounded border border-neutral-200 bg-neutral-50 p-4 space-y-2">
              <div className="flex items-center justify-between border-b border-neutral-200 pb-2">
                <span className="text-xs font-semibold text-neutral-900 truncate">{previewTitle}</span>
                <button
                  type="button"
                  onClick={clearPreview}
                  className="text-[11px] text-blue-700 hover:underline"
                >
                  Close preview
                </button>
              </div>
              {previewUrl && previewMime.startsWith('image/') && (
                <img src={previewUrl} alt={previewTitle} className="max-h-72 rounded border border-neutral-200" />
              )}
              {previewUrl && previewMime === 'application/pdf' && (
                <iframe title={previewTitle} src={previewUrl} className="w-full h-72 rounded border border-neutral-200" />
              )}
              {!previewUrl && (
                <pre className="whitespace-pre-wrap text-xs text-neutral-800 font-sans">{previewText}</pre>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-200">
            <button
              type="button"
              onClick={handleSubmit}
              className="rounded bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              Submit Documents
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
