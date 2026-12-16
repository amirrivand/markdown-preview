import { useCallback, useEffect, useRef, useState } from 'react';
import { sample } from '../lib/markdown';
import { decodeShareToken, extractShareTokenFromHash } from '../lib/shareToken';
import {
  appendVersion,
  deleteDocAndVersions,
  deleteVersionRecord,
  deriveTitle,
  loadAllDocs,
  loadAllTabs,
  loadVersionsForDoc,
  makeId,
  putDoc,
  saveAllTabs,
  saveSingleTab,
  type DocRecord,
  type DocVersion,
  type OpenTab,
} from '../lib/storage';

export const LS_LEGACY_SRC = 'rtl-md-viewer:v2';
const LS_ACTIVE_TAB = 'locale-md-viewer:activeTab';
const AUTOSNAPSHOT_MS = 3 * 60 * 1000;

function readPref(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writePref(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

function makeInitialBootTab(): OpenTab {
  const legacy = readPref(LS_LEGACY_SRC);
  const src = legacy !== null && legacy.trim() !== '' ? legacy : sample();
  return {
    id: 'boot-tab',
    docId: null,
    title: deriveTitle(src),
    src,
    dirty: false,
    order: 0,
  };
}

function clearLocationHash() {
  try {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  } catch {
    /* ignore */
  }
}

export interface DocumentStoreCallbacks {
  onSharedTabOpened?: (title: string) => void;
  onShareDecodeFailed?: () => void;
}

export function useDocumentStore(callbacks?: DocumentStoreCallbacks) {
  const bootTabRef = useRef<OpenTab | null>(null);
  if (!bootTabRef.current) {
    bootTabRef.current = makeInitialBootTab();
  }

  const [tabs, setTabs] = useState<OpenTab[]>(() => [bootTabRef.current!]);
  const [activeTabId, setActiveTabId] = useState<string>(() => bootTabRef.current!.id);
  const [docs, setDocs] = useState<DocRecord[]>([]);
  const [versionsByDoc, setVersionsByDoc] = useState<Record<string, DocVersion[]>>({});
  const [hydrated, setHydrated] = useState(false);

  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const activeIdRef = useRef(activeTabId);
  activeIdRef.current = activeTabId;
  const docsRef = useRef(docs);
  docsRef.current = docs;
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  const saveTabTimer = useRef<number | undefined>(undefined);
  const lastSnapshotSrc = useRef<Map<string, string>>(new Map());
  const userEditedBeforeHydrate = useRef(false);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];

  const openSharedToken = useCallback(async (token: string) => {
    const decoded = await decodeShareToken(token);
    clearLocationHash();
    if (decoded === null) {
      callbacksRef.current?.onShareDecodeFailed?.();
      return;
    }
    const title = deriveTitle(decoded, 'Shared');
    const newTab: OpenTab = {
      id: makeId(),
      docId: null,
      title,
      src: decoded,
      dirty: true,
      order: tabsRef.current.length,
    };
    const nextTabs = [...tabsRef.current, newTab];
    tabsRef.current = nextTabs;
    setTabs(nextTabs);
    setActiveTabId(newTab.id);
    activeIdRef.current = newTab.id;
    writePref(LS_ACTIVE_TAB, newTab.id);
    void saveAllTabs(nextTabs);
    callbacksRef.current?.onSharedTabOpened?.(title);
  }, []);

  // Hydrate from IndexedDB on boot (plus legacy LS_SRC migration and #t= share token).
  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      const [loadedTabs, loadedDocs] = await Promise.all([loadAllTabs(), loadAllDocs()]);
      if (cancelled) return;

      let finalDocs = loadedDocs;
      let finalTabs = loadedTabs;

      if (finalTabs.length === 0) {
        const legacy = readPref(LS_LEGACY_SRC);
        if (legacy !== null && legacy.trim() !== '' && finalDocs.length === 0) {
          const now = Date.now();
          const title = deriveTitle(legacy);
          const migratedDoc: DocRecord = {
            id: makeId(),
            title,
            src: legacy,
            createdAt: now,
            updatedAt: now,
          };
          await putDoc(migratedDoc);
          await appendVersion(migratedDoc.id, title, legacy);
          lastSnapshotSrc.current.set(migratedDoc.id, legacy);
          finalDocs = [migratedDoc];
          finalTabs = [
            {
              id: makeId(),
              docId: migratedDoc.id,
              title,
              src: legacy,
              dirty: false,
              order: 0,
            },
          ];
          await saveAllTabs(finalTabs);
        } else if (finalDocs.length > 0) {
          const latest = finalDocs[0];
          finalTabs = [
            {
              id: makeId(),
              docId: latest.id,
              title: latest.title,
              src: latest.src,
              dirty: false,
              order: 0,
            },
          ];
          await saveAllTabs(finalTabs);
        } else {
          const initialSrc = userEditedBeforeHydrate.current
            ? tabsRef.current[0]?.src ?? sample()
            : sample();
          finalTabs = [
            {
              id: makeId(),
              docId: null,
              title: deriveTitle(initialSrc),
              src: initialSrc,
              dirty: userEditedBeforeHydrate.current,
              order: 0,
            },
          ];
          await saveAllTabs(finalTabs);
        }
      }

      if (cancelled) return;

      for (const d of finalDocs) {
        lastSnapshotSrc.current.set(d.id, d.src);
      }

      const savedActiveId = readPref(LS_ACTIVE_TAB);
      let nextActiveId =
        savedActiveId && finalTabs.some((t) => t.id === savedActiveId)
          ? savedActiveId
          : finalTabs[0].id;

      // Check share token in URL hash on boot.
      const bootToken = extractShareTokenFromHash(window.location.hash);
      let sharedTitle: string | null = null;
      let shareFailed = false;
      if (bootToken) {
        const decoded = await decodeShareToken(bootToken);
        clearLocationHash();
        if (cancelled) return;
        if (decoded !== null) {
          sharedTitle = deriveTitle(decoded, 'Shared');
          const sharedTab: OpenTab = {
            id: makeId(),
            docId: null,
            title: sharedTitle,
            src: decoded,
            dirty: true,
            order: finalTabs.length,
          };
          finalTabs = [...finalTabs, sharedTab];
          nextActiveId = sharedTab.id;
          await saveAllTabs(finalTabs);
        } else {
          shareFailed = true;
        }
      }

      if (cancelled) return;

      tabsRef.current = finalTabs;
      docsRef.current = finalDocs;
      activeIdRef.current = nextActiveId;
      setDocs(finalDocs);
      setTabs(finalTabs);
      setActiveTabId(nextActiveId);
      writePref(LS_ACTIVE_TAB, nextActiveId);
      setHydrated(true);

      if (sharedTitle) {
        callbacksRef.current?.onSharedTabOpened?.(sharedTitle);
      } else if (shareFailed) {
        callbacksRef.current?.onShareDecodeFailed?.();
      }
    }

    void hydrate();

    return () => {
      cancelled = true;
    };
  }, []);

  // Also listen for #t= links opened while the app is already running.
  useEffect(() => {
    if (!hydrated) return;
    const onHashChange = () => {
      const token = extractShareTokenFromHash(window.location.hash);
      if (token) {
        void openSharedToken(token);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [hydrated, openSharedToken]);

  const flushAutoSnapshot = useCallback(async (tab: OpenTab | undefined) => {
    if (!tab || !tab.docId || !tab.dirty) return;
    const prev = lastSnapshotSrc.current.get(tab.docId);
    if (prev === tab.src) return;
    const doc = docsRef.current.find((d) => d.id === tab.docId);
    if (!doc) return;
    const version = await appendVersion(tab.docId, doc.title, tab.src);
    lastSnapshotSrc.current.set(tab.docId, tab.src);
    setVersionsByDoc((cur) => {
      if (!cur[tab.docId!]) return cur;
      return { ...cur, [tab.docId!]: [version, ...cur[tab.docId!]].slice(0, 50) };
    });
  }, []);

  // Throttled autosave snapshot for dirty linked docs (every 3 min + on tab blur/hide).
  useEffect(() => {
    if (!hydrated) return;
    const interval = window.setInterval(() => {
      const cur = tabsRef.current.find((t) => t.id === activeIdRef.current);
      void flushAutoSnapshot(cur);
    }, AUTOSNAPSHOT_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        const cur = tabsRef.current.find((t) => t.id === activeIdRef.current);
        void flushAutoSnapshot(cur);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [hydrated, flushAutoSnapshot]);

  useEffect(
    () => () => {
      window.clearTimeout(saveTabTimer.current);
    },
    [],
  );

  const setActiveTabSrc = useCallback((updater: string | ((prev: string) => string)) => {
    userEditedBeforeHydrate.current = true;
    setTabs((prevTabs) => {
      const idx = prevTabs.findIndex((t) => t.id === activeIdRef.current);
      const targetIdx = idx >= 0 ? idx : 0;
      const target = prevTabs[targetIdx];
      if (!target) return prevTabs;

      const nextSrc = typeof updater === 'function' ? updater(target.src) : updater;
      if (nextSrc === target.src) return prevTabs;

      const updated: OpenTab = {
        ...target,
        src: nextSrc,
        dirty: true,
        title: target.docId ? target.title : deriveTitle(nextSrc),
      };
      const nextTabs = prevTabs.slice();
      nextTabs[targetIdx] = updated;

      window.clearTimeout(saveTabTimer.current);
      saveTabTimer.current = window.setTimeout(() => {
        void saveSingleTab(updated);
      }, 250);

      return nextTabs;
    });
  }, []);

  const selectTab = useCallback(
    (tabId: string) => {
      if (tabId === activeIdRef.current) return;
      const prevTab = tabsRef.current.find((t) => t.id === activeIdRef.current);
      void flushAutoSnapshot(prevTab);
      activeIdRef.current = tabId;
      setActiveTabId(tabId);
      writePref(LS_ACTIVE_TAB, tabId);
    },
    [flushAutoSnapshot],
  );

  const createTab = useCallback(
    (opts?: { title?: string; src?: string; docId?: string | null; dirty?: boolean }) => {
      const src = opts?.src ?? '';
      const newTab: OpenTab = {
        id: makeId(),
        docId: opts?.docId ?? null,
        title: opts?.title ?? deriveTitle(src),
        src,
        dirty: opts?.dirty ?? false,
        order: tabsRef.current.length,
      };
      const nextTabs = [...tabsRef.current, newTab];
      tabsRef.current = nextTabs;
      setTabs(nextTabs);
      activeIdRef.current = newTab.id;
      setActiveTabId(newTab.id);
      writePref(LS_ACTIVE_TAB, newTab.id);
      void saveAllTabs(nextTabs);
      return newTab;
    },
    [],
  );

  const closeTab = useCallback((tabId: string) => {
    const curTabs = tabsRef.current;
    const idx = curTabs.findIndex((t) => t.id === tabId);
    if (idx < 0) return;

    let nextTabs = curTabs.filter((t) => t.id !== tabId).map((t, i) => ({ ...t, order: i }));
    let nextActive = activeIdRef.current;

    if (nextTabs.length === 0) {
      const fresh: OpenTab = {
        id: makeId(),
        docId: null,
        title: 'Untitled',
        src: '',
        dirty: false,
        order: 0,
      };
      nextTabs = [fresh];
      nextActive = fresh.id;
    } else if (nextActive === tabId) {
      const fallback = nextTabs[Math.min(idx, nextTabs.length - 1)];
      nextActive = fallback.id;
    }

    tabsRef.current = nextTabs;
    activeIdRef.current = nextActive;
    setTabs(nextTabs);
    setActiveTabId(nextActive);
    writePref(LS_ACTIVE_TAB, nextActive);
    void saveAllTabs(nextTabs);
  }, []);

  const saveCurrentTab = useCallback(async (customTitle?: string): Promise<DocRecord> => {
    window.clearTimeout(saveTabTimer.current);
    const curTabs = tabsRef.current;
    const tab = curTabs.find((t) => t.id === activeIdRef.current) ?? curTabs[0];
    const now = Date.now();
    const cleanedTitle = customTitle?.trim();

    const existingDoc = tab.docId ? docsRef.current.find((d) => d.id === tab.docId) : undefined;
    const doc: DocRecord = existingDoc
      ? {
          ...existingDoc,
          title: cleanedTitle || existingDoc.title,
          src: tab.src,
          updatedAt: now,
        }
      : {
          id: makeId(),
          title: cleanedTitle || deriveTitle(tab.src),
          src: tab.src,
          createdAt: now,
          updatedAt: now,
        };

    await putDoc(doc);
    const version = await appendVersion(doc.id, doc.title, tab.src);
    lastSnapshotSrc.current.set(doc.id, tab.src);

    const nextDocs = [doc, ...docsRef.current.filter((d) => d.id !== doc.id)].sort(
      (a, b) => b.updatedAt - a.updatedAt,
    );
    docsRef.current = nextDocs;
    setDocs(nextDocs);

    setVersionsByDoc((cur) => {
      const prev = cur[doc.id] ?? [];
      return { ...cur, [doc.id]: [version, ...prev].slice(0, 50) };
    });

    const nextTabs = tabsRef.current.map((t) =>
      t.id === tab.id ? { ...t, docId: doc.id, title: doc.title, dirty: false } : t,
    );
    tabsRef.current = nextTabs;
    setTabs(nextTabs);
    await saveAllTabs(nextTabs);
    return doc;
  }, []);

  const loadVersions = useCallback(async (docId: string): Promise<DocVersion[]> => {
    const items = await loadVersionsForDoc(docId);
    setVersionsByDoc((cur) => ({ ...cur, [docId]: items }));
    return items;
  }, []);

  const openDocInTab = useCallback(
    (docId: string) => {
      const existingTab = tabsRef.current.find((t) => t.docId === docId);
      if (existingTab) {
        selectTab(existingTab.id);
        return;
      }
      const doc = docsRef.current.find((d) => d.id === docId);
      if (!doc) return;
      createTab({
        docId: doc.id,
        title: doc.title,
        src: doc.src,
        dirty: false,
      });
    },
    [createTab, selectTab],
  );

  const restoreVersion = useCallback(
    (version: DocVersion, target: 'current' | 'new') => {
      if (target === 'new') {
        createTab({
          docId: null,
          title: `${version.title} (v)`,
          src: version.src,
          dirty: true,
        });
        return;
      }
      setActiveTabSrc(version.src);
    },
    [createTab, setActiveTabSrc],
  );

  const renameDoc = useCallback(async (docId: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    const doc = docsRef.current.find((d) => d.id === docId);
    if (!doc) return;
    const updated: DocRecord = { ...doc, title: trimmed, updatedAt: Date.now() };
    await putDoc(updated);
    const nextDocs = docsRef.current
      .map((d) => (d.id === docId ? updated : d))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    docsRef.current = nextDocs;
    setDocs(nextDocs);

    const nextTabs = tabsRef.current.map((t) => (t.docId === docId ? { ...t, title: trimmed } : t));
    tabsRef.current = nextTabs;
    setTabs(nextTabs);
    await saveAllTabs(nextTabs);
  }, []);

  const deleteDoc = useCallback(async (docId: string) => {
    await deleteDocAndVersions(docId);
    lastSnapshotSrc.current.delete(docId);
    const nextDocs = docsRef.current.filter((d) => d.id !== docId);
    docsRef.current = nextDocs;
    setDocs(nextDocs);
    setVersionsByDoc((cur) => {
      if (!(docId in cur)) return cur;
      const copy = { ...cur };
      delete copy[docId];
      return copy;
    });

    const nextTabs = tabsRef.current.map((t) =>
      t.docId === docId ? { ...t, docId: null, dirty: true } : t,
    );
    tabsRef.current = nextTabs;
    setTabs(nextTabs);
    await saveAllTabs(nextTabs);
  }, []);

  const deleteVersion = useCallback(async (docId: string, versionId: string) => {
    await deleteVersionRecord(versionId);
    setVersionsByDoc((cur) => {
      const list = cur[docId];
      if (!list) return cur;
      return { ...cur, [docId]: list.filter((v) => v.id !== versionId) };
    });
  }, []);

  return {
    hydrated,
    tabs,
    activeTabId: activeTab.id,
    activeTab,
    docs,
    versionsByDoc,
    setActiveTabSrc,
    selectTab,
    createTab,
    closeTab,
    saveCurrentTab,
    loadVersions,
    openDocInTab,
    restoreVersion,
    renameDoc,
    deleteDoc,
    deleteVersion,
  };
}
