import type { StoredResume } from '../types/mail';

const DB_NAME = 'mailpulse_resumes_v1';
const STORE_NAME = 'resumes';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('by_user', 'userId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open resume store.'));
  });
}

export async function listStoredResumes(userId: string): Promise<StoredResume[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const index = tx.objectStore(STORE_NAME).index('by_user');
      const req = index.getAll(userId);
      req.onsuccess = () => {
        const items = (Array.isArray(req.result) ? req.result : []) as StoredResume[];
        resolve(items.sort((a, b) => b.createdAt - a.createdAt));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveStoredResume(resume: StoredResume): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(resume);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save resume locally.'));
  });
}

export async function deleteStoredResume(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete resume.'));
  });
}

export function findMatchingResume(
  resumes: StoredResume[],
  requestedName?: string
): StoredResume | undefined {
  if (!requestedName || !requestedName.trim() || resumes.length === 0) return undefined;
  const q = requestedName.trim().toLowerCase();
  return (
    resumes.find((r) => r.name.toLowerCase() === q || r.fileName.toLowerCase() === q) ||
    resumes.find(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.fileName.toLowerCase().includes(q) ||
        q.includes(r.name.toLowerCase())
    )
  );
}
