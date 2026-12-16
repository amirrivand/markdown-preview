import { useEffect, useMemo, useState } from 'react';
import type { DocRecord, DocVersion, OpenTab } from '../lib/storage';

interface HistoryPanelProps {
  open: boolean;
  onClose: () => void;
  activeTab: OpenTab;
  editable: boolean;
  docs: DocRecord[];
  versionsByDoc: Record<string, DocVersion[]>;
  onLoadVersions: (docId: string) => Promise<DocVersion[]>;
  onSaveCurrent: (customTitle?: string) => Promise<DocRecord>;
  onOpenDoc: (docId: string) => void;
  onRestoreVersion: (version: DocVersion, target: 'current' | 'new') => void;
  onRenameDoc: (docId: string, newTitle: string) => Promise<void>;
  onDeleteDoc: (docId: string) => Promise<void>;
  onDeleteVersion: (docId: string, versionId: string) => Promise<void>;
}

function formatTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString();
  }
}

function snippetOf(src: string): string {
  const flat = src.replace(/\s+/g, ' ').trim();
  if (!flat) return '(empty)';
  return flat.length > 84 ? `${flat.slice(0, 83)}…` : flat;
}

export function HistoryPanel({
  open,
  onClose,
  activeTab,
  editable,
  docs,
  versionsByDoc,
  onLoadVersions,
  onSaveCurrent,
  onOpenDoc,
  onRestoreVersion,
  onRenameDoc,
  onDeleteDoc,
  onDeleteVersion,
}: HistoryPanelProps) {
  const [saveTitle, setSaveTitle] = useState(activeTab.title);
  const [query, setQuery] = useState('');
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);
  const [loadingDocId, setLoadingDocId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSaveTitle(activeTab.title);
      setConfirmDeleteId(null);
      setRenamingId(null);
    }
  }, [open, activeTab.id, activeTab.title]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter(
      (d) => d.title.toLowerCase().includes(q) || d.src.toLowerCase().includes(q),
    );
  }, [docs, query]);

  if (!open) return null;

  const toggleExpand = async (docId: string) => {
    if (expandedDocId === docId) {
      setExpandedDocId(null);
      return;
    }
    setExpandedDocId(docId);
    setLoadingDocId(docId);
    try {
      await onLoadVersions(docId);
    } finally {
      setLoadingDocId((cur) => (cur === docId ? null : cur));
    }
  };

  const handleSaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveCurrent(saveTitle);
  };

  const handleRenameSubmit = async (docId: string) => {
    const trimmed = renameDraft.trim();
    setRenamingId(null);
    if (trimmed) {
      await onRenameDoc(docId, trimmed);
    }
  };

  return (
    <div className="drawer-backdrop" onClick={onClose} role="presentation">
      <aside
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Document library and version history"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-head">
          <div className="drawer-title-wrap">
            <h2 className="drawer-title">History &amp; Library</h2>
            <span className="drawer-sub">Stored locally in your browser</span>
          </div>
          <button type="button" className="drawer-close" aria-label="Close history panel" onClick={onClose}>
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
            </svg>
          </button>
        </div>

        <form className="drawer-save" onSubmit={(e) => void handleSaveSubmit(e)}>
          <label className="drawer-label" htmlFor="history-save-title">
            {activeTab.docId ? 'Save new version of current document' : 'Save current tab to library'}
          </label>
          <div className="drawer-save-row">
            <input
              id="history-save-title"
              type="text"
              className="drawer-input"
              dir="auto"
              value={saveTitle}
              onChange={(e) => setSaveTitle(e.target.value)}
              placeholder="Document title…"
            />
            <button type="submit" className="tb tbp">
              Save
            </button>
          </div>
        </form>

        {docs.length > 0 && (
          <div className="drawer-search">
            <input
              type="search"
              className="drawer-input"
              dir="auto"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter saved documents…"
              aria-label="Filter saved documents"
            />
          </div>
        )}

        <div className="drawer-body">
          {docs.length === 0 ? (
            <div className="drawer-empty">
              <p>No saved documents yet.</p>
              <p dir="rtl" lang="fa">
                سند فعلی را ذخیره کنید تا در کتابخانه و تاریخچهٔ نسخه‌ها بماند.
              </p>
            </div>
          ) : filteredDocs.length === 0 ? (
            <div className="drawer-empty">
              <p>No documents match “{query}”.</p>
            </div>
          ) : (
            <ul className="doc-list">
              {filteredDocs.map((doc) => {
                const isActiveDoc = activeTab.docId === doc.id;
                const expanded = expandedDocId === doc.id;
                const versions = versionsByDoc[doc.id] ?? [];
                const isRenaming = renamingId === doc.id;
                const isConfirmingDelete = confirmDeleteId === doc.id;

                return (
                  <li key={doc.id} className="doc-item" data-active={isActiveDoc ? 'true' : 'false'}>
                    <div className="doc-item-main">
                      {isRenaming ? (
                        <form
                          className="doc-rename-form"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleRenameSubmit(doc.id);
                          }}
                        >
                          <input
                            type="text"
                            className="drawer-input"
                            dir="auto"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                          />
                          <button type="submit" className="mini-btn mini-btn-p">
                            OK
                          </button>
                          <button type="button" className="mini-btn" onClick={() => setRenamingId(null)}>
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          className="doc-item-open"
                          onClick={() => onOpenDoc(doc.id)}
                        >
                          <span className="doc-item-title" dir="auto">
                            {doc.title}
                          </span>
                          <span className="doc-item-meta">
                            {formatTime(doc.updatedAt)} · {doc.src.length.toLocaleString()} chars
                            {isActiveDoc ? ' · Open' : ''}
                          </span>
                          <span className="doc-item-snippet" dir="auto">
                            {snippetOf(doc.src)}
                          </span>
                        </button>
                      )}

                      {!isRenaming && (
                        <div className="doc-item-actions">
                          <button
                            type="button"
                            className="mini-btn"
                            data-on={expanded ? 'true' : 'false'}
                            aria-expanded={expanded}
                            onClick={() => void toggleExpand(doc.id)}
                          >
                            Versions
                          </button>
                          <button
                            type="button"
                            className="mini-btn"
                            onClick={() => {
                              setRenamingId(doc.id);
                              setRenameDraft(doc.title);
                              setConfirmDeleteId(null);
                            }}
                          >
                            Rename
                          </button>
                          {isConfirmingDelete ? (
                            <>
                              <button
                                type="button"
                                className="mini-btn mini-btn-x"
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  void onDeleteDoc(doc.id);
                                }}
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                className="mini-btn"
                                onClick={() => setConfirmDeleteId(null)}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="mini-btn mini-btn-x"
                              onClick={() => setConfirmDeleteId(doc.id)}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {expanded && (
                      <div className="ver-list">
                        {loadingDocId === doc.id ? (
                          <div className="ver-empty">Loading versions…</div>
                        ) : versions.length === 0 ? (
                          <div className="ver-empty">No versions recorded yet.</div>
                        ) : (
                          versions.map((ver, idx) => (
                            <div key={ver.id} className="ver-item">
                              <div className="ver-info">
                                <span className="ver-time">
                                  {idx === 0 ? 'Latest · ' : ''}
                                  {formatTime(ver.createdAt)}
                                </span>
                                <span className="ver-size">{ver.src.length.toLocaleString()} chars</span>
                              </div>
                              <div className="ver-snippet" dir="auto">
                                {snippetOf(ver.src)}
                              </div>
                              <div className="ver-actions">
                                <button
                                  type="button"
                                  className="mini-btn"
                                  onClick={() => onRestoreVersion(ver, 'new')}
                                >
                                  Open in new tab
                                </button>
                                <button
                                  type="button"
                                  className="mini-btn"
                                  disabled={!editable}
                                  title={editable ? 'Replace current tab content' : 'Enable Editable to restore into current tab'}
                                  onClick={() => onRestoreVersion(ver, 'current')}
                                >
                                  Restore here
                                </button>
                                <button
                                  type="button"
                                  className="mini-btn mini-btn-x"
                                  aria-label="Delete version"
                                  onClick={() => void onDeleteVersion(doc.id, ver.id)}
                                >
                                  ×
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
