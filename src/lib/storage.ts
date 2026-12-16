export interface DocMeta {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

export interface DocRecord extends DocMeta {
  src: string;
}

export interface DocVersion {
  id: string;
  docId: string;
  title: string;
  src: string;
  createdAt: number;
}

export interface OpenTab {
  id: string;
  docId: string | null;
  title: string;
  src: string;
  dirty: boolean;
  order: number;
}

const DB_NAME = 'locale-md-viewer-db';
const DB_VERSION = 1;
const STORE_DOCS = 'docs';
const STORE_VERSIONS = 'versions';
const STORE_TABS = 'tabs';
const VERSION_INDEX_BY_DOC = 'byDoc';
export const MAX_VERSIONS_PER_DOC = 50;

export function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Extract a concise document title from Markdown heading or first non-empty line. */
export function deriveTitle(src: string, fallback = 'Untitled'): string {
  const lines = src.split('\n');
  let inFrontMatter = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (i === 0 && line === '---') {
      inFrontMatter = true;
      continue;
    }
    if (inFrontMatter) {
      if (line === '---') inFrontMatter = false;
      continue;
    }
    if (!line) continue;
    const h = line.match(/^#{1,6}\s+(.+?)\s*#*$/);
    const candidate = (h ? h[1] : line)
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[`*_~]/g, '')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (candidate) {
      return candidate.length > 48 ? `${candidate.slice(0, 47).trimEnd()}…` : candidate;
    }
  }
  return fallback;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = window.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_DOCS)) {
            db.createObjectStore(STORE_DOCS, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(STORE_VERSIONS)) {
            const vs = db.createObjectStore(STORE_VERSIONS, { keyPath: 'id' });
            vs.createIndex(VERSION_INDEX_BY_DOC, 'docId', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_TABS)) {
            db.createObjectStore(STORE_TABS, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function loadAllDocs(): Promise<DocRecord[]> {
  const db = await openDb();
  if (!db) return [];
  try {
    const tx = db.transaction(STORE_DOCS, 'readonly');
    const items = (await reqToPromise(tx.objectStore(STORE_DOCS).getAll())) as DocRecord[];
    return items.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function putDoc(doc: DocRecord): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_DOCS, 'readwrite');
    tx.objectStore(STORE_DOCS).put(doc);
    await txDone(tx);
  } catch {
    /* ignore quota/storage error */
  }
}

export async function deleteDocAndVersions(docId: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction([STORE_DOCS, STORE_VERSIONS], 'readwrite');
    tx.objectStore(STORE_DOCS).delete(docId);
    const vs = tx.objectStore(STORE_VERSIONS);
    const idx = vs.index(VERSION_INDEX_BY_DOC);
    const keys = await reqToPromise(idx.getAllKeys(IDBKeyRange.only(docId)));
    for (const k of keys) {
      vs.delete(k);
    }
    await txDone(tx);
  } catch {
    /* ignore */
  }
}

export async function loadVersionsForDoc(docId: string): Promise<DocVersion[]> {
  const db = await openDb();
  if (!db) return [];
  try {
    const tx = db.transaction(STORE_VERSIONS, 'readonly');
    const idx = tx.objectStore(STORE_VERSIONS).index(VERSION_INDEX_BY_DOC);
    const items = (await reqToPromise(idx.getAll(IDBKeyRange.only(docId)))) as DocVersion[];
    return items.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function appendVersion(
  docId: string,
  title: string,
  src: string,
  cap = MAX_VERSIONS_PER_DOC,
): Promise<DocVersion> {
  const version: DocVersion = {
    id: makeId(),
    docId,
    title,
    src,
    createdAt: Date.now(),
  };
  const db = await openDb();
  if (!db) return version;
  try {
    const tx = db.transaction(STORE_VERSIONS, 'readwrite');
    const store = tx.objectStore(STORE_VERSIONS);
    store.put(version);
    const idx = store.index(VERSION_INDEX_BY_DOC);
    const existing = (await reqToPromise(idx.getAll(IDBKeyRange.only(docId)))) as DocVersion[];
    if (existing.length > cap) {
      existing.sort((a, b) => b.createdAt - a.createdAt);
      for (let i = cap; i < existing.length; i++) {
        store.delete(existing[i].id);
      }
    }
    await txDone(tx);
  } catch {
    /* ignore */
  }
  return version;
}

export async function deleteVersionRecord(versionId: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_VERSIONS, 'readwrite');
    tx.objectStore(STORE_VERSIONS).delete(versionId);
    await txDone(tx);
  } catch {
    /* ignore */
  }
}

export async function loadAllTabs(): Promise<OpenTab[]> {
  const db = await openDb();
  if (!db) return [];
  try {
    const tx = db.transaction(STORE_TABS, 'readonly');
    const items = (await reqToPromise(tx.objectStore(STORE_TABS).getAll())) as OpenTab[];
    return items.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  } catch {
    return [];
  }
}

export async function saveAllTabs(tabs: OpenTab[]): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_TABS, 'readwrite');
    const store = tx.objectStore(STORE_TABS);
    store.clear();
    tabs.forEach((t, index) => {
      store.put({ ...t, order: index });
    });
    await txDone(tx);
  } catch {
    /* ignore */
  }
}

export async function saveSingleTab(tab: OpenTab): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_TABS, 'readwrite');
    tx.objectStore(STORE_TABS).put(tab);
    await txDone(tx);
  } catch {
    /* ignore */
  }
}
