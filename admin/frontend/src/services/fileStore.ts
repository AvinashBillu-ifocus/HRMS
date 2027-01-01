import { onboardingFormUrl } from '../templates/onboardingForms';

/**
 * Minimal IndexedDB-backed binary file store for frontend-only document uploads.
 * Metadata is stored separately in localStorage inside HRMSState.
 */

const DB_NAME = 'ifocus_hrms_files_v1';
const STORE_NAME = 'files';
const DB_VERSION = 1;

export interface StoredFileRecord {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  blob: Blob;
  uploadedAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveFileToStore(id: string, file: File): Promise<{
  fileId: string;
  fileName: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
}> {
  const uploadedAt = new Date().toISOString();
  const db = await openDb();
  const record: StoredFileRecord = {
    id,
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    blob: file,
    uploadedAt,
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  db.close();
  return {
    fileId: id,
    fileName: file.name,
    mimeType: record.mimeType,
    size: file.size,
    uploadedAt,
  };
}

export async function getFileFromStore(id: string): Promise<StoredFileRecord | null> {
  try {
    const db = await openDb();
    const record = await new Promise<StoredFileRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as StoredFileRecord) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

export async function deleteFileFromStore(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore delete failures gracefully
  }
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadFileById(
  fileId: string | undefined,
  fallbackName: string,
  fallbackContent: string,
): Promise<void> {
  const formUrl = !fileId && onboardingFormUrl(fallbackName);
  if (formUrl) {
    const link = document.createElement('a');
    link.href = formUrl;
    link.download = fallbackName;
    link.click();
    return;
  }
  if (fileId) {
    const record = await getFileFromStore(fileId);
    if (record) {
      triggerBlobDownload(record.blob, record.name || fallbackName);
      return;
    }
  }
  const fallbackBlob = new Blob([fallbackContent], { type: 'text/plain;charset=utf-8;' });
  triggerBlobDownload(
    fallbackBlob,
    fallbackName.includes('.') ? fallbackName : `${fallbackName.replace(/[^a-zA-Z0-9]+/g, '_')}.txt`,
  );
}
