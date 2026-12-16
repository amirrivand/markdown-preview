import { BrandMark } from './BrandMark';
import { HistoryPanel } from './HistoryPanel';
import { Preview } from './Preview';
import { SourceEditor } from './SourceEditor';
import { TabBar } from './TabBar';
import { MODES, type ViewerState } from '../hooks/useViewerState';

export function MobileViewer(v: ViewerState) {
  const hlFrom = v.hoverBlock ? v.hoverBlock.from : 0;
  const hlTo = v.hoverBlock ? v.hoverBlock.to : 0;
  const onSource = v.mobileTab === 'source';

  return (
    <div
      className="shell shell-mob"
      data-view="mobile"
      data-tab={v.mobileTab}
      data-preview-fs={v.previewFullscreen ? 'true' : 'false'}
    >
      <header className="mob-top">
        <div className="brand brand-mob">
          <BrandMark />
          <div className="brand-text">
            <span className="brand-title">Locale MarkDown</span>
            <span className="brand-sub" dir="rtl" lang="fa">
              نمایشگر مارک‌داون محلی
            </span>
          </div>
        </div>
        <div className="mob-top-tools">
          <button
            type="button"
            role="switch"
            aria-checked={v.editable}
            className="sw sw-compact"
            data-on={v.editable ? 'true' : 'false'}
            aria-label={v.editable ? 'Editing enabled' : 'Read-only mode'}
            onClick={v.toggleEditable}
          >
            <span className="sw-track" aria-hidden="true">
              <span className="sw-thumb" />
            </span>
            <span className="sw-lb">Edit</span>
          </button>
          <button
            type="button"
            className="tb tb-compact"
            data-on={v.historyOpen ? 'true' : 'false'}
            aria-expanded={v.historyOpen}
            aria-label="Open history and document library"
            onClick={v.toggleHistory}
          >
            History{v.docs.length > 0 ? ` (${v.docs.length})` : ''}
          </button>
          <button
            type="button"
            className="tb tb-compact"
            data-on={v.previewFullscreen ? 'true' : 'false'}
            aria-pressed={v.previewFullscreen}
            aria-label={v.previewFullscreen ? 'Exit fullscreen preview' : 'Fullscreen preview'}
            onClick={() => void v.togglePreviewFullscreen()}
          >
            Full
          </button>
        </div>
      </header>

      <TabBar
        tabs={v.tabs}
        activeTabId={v.activeTabId}
        onSelect={v.selectTab}
        onCreate={v.createTab}
        onClose={v.closeTab}
      />

      <div className="mob-tabs" role="tablist" aria-label="Editor view">
        <button
          type="button"
          role="tab"
          id="tab-source"
          aria-selected={onSource}
          aria-controls="panel-source"
          className="mob-tab"
          data-on={onSource ? 'true' : 'false'}
          onClick={() => v.setMobileTab('source')}
        >
          Source
        </button>
        <button
          type="button"
          role="tab"
          id="tab-preview"
          aria-selected={!onSource}
          aria-controls="panel-preview"
          className="mob-tab"
          data-on={!onSource ? 'true' : 'false'}
          onClick={() => v.setMobileTab('preview')}
        >
          Preview
        </button>
      </div>

      <main className="mob-stage">
        <section
          className="mob-panel pane ed"
          id="panel-source"
          role="tabpanel"
          aria-labelledby="tab-source"
          hidden={!onSource}
          aria-hidden={!onSource}
        >
          <div className="ph mob-ph">
            <span className="pt">Source</span>
            {!v.editable && <span className="lock-pill">Read-only</span>}
            <div className="ph-actions">
              <button type="button" className="tbd" aria-label={`Editor text direction: ${v.edDirLabel}`} onClick={v.cycleEdDir}>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M2 5h10M9 2l3 3-3 3M14 11H4M7 8l-3 3 3 3" />
                </svg>
                {v.edDirLabel}
              </button>
            </div>
          </div>
          <SourceEditor
            id="md-src-mob"
            src={v.src}
            edDir={v.edDir}
            edScroll={v.edScroll}
            hlFrom={hlFrom}
            hlTo={hlTo}
            taRef={v.taRef}
            onInput={v.onInput}
            onScroll={v.onEdScrollSolo}
            onCaret={v.onEdCaret}
            readOnly={!v.editable || !!v.editingKey}
          />
        </section>

        <section
          className="mob-panel pane pv"
          id="panel-preview"
          role="tabpanel"
          aria-labelledby="tab-preview"
          hidden={onSource}
          aria-hidden={onSource}
        >
          <Preview
            model={v.model}
            empty={!v.src.trim()}
            guides={v.guides}
            hoverKey={v.hoverKey}
            copied={v.copied}
            scrollRef={v.pvRef}
            onScroll={v.onPvScrollSolo}
            onHover={v.setHoverKey}
            onCopy={v.copyText}
            editable={v.editable}
            editingKey={v.editingKey}
            onStartEdit={v.startInlineEdit}
            onCommitEdit={v.commitInlineEdit}
            onCancelEdit={v.cancelInlineEdit}
            getBlockSource={v.getBlockSource}
          />
        </section>
      </main>

      <footer className="mob-dock" aria-label="Actions">
        <div className="mob-dir" role="group" aria-label="Preview direction">
          {MODES.map((m) => (
            <button
              key={m.key}
              type="button"
              className="mob-chip"
              data-on={v.mode === m.key ? 'true' : 'false'}
              aria-pressed={v.mode === m.key}
              title={m.hint}
              onClick={() => v.setMode(m.key)}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="mob-actions mob-actions-4">
          <button
            type="button"
            className="mob-btn"
            data-on={v.activeTab.dirty ? 'true' : 'false'}
            aria-label="Save document"
            onClick={() => void v.saveActiveDoc()}
          >
            {v.saveLabel}
          </button>
          <button
            type="button"
            className="mob-btn"
            aria-label="Share document link"
            onClick={() => void v.shareCurrentTab()}
          >
            {v.shareLabel}
          </button>
          <button
            type="button"
            className="mob-btn"
            disabled={!v.editable}
            aria-label="Paste from clipboard"
            onClick={v.doPaste}
          >
            {v.pasteLabel}
          </button>
          <button type="button" className="mob-btn" aria-label="Copy Markdown source" onClick={v.copySrc}>
            {v.copySrcLabel}
          </button>
          <button
            type="button"
            className="mob-btn"
            disabled={!v.editable}
            aria-label="Load sample document"
            onClick={v.loadSample}
          >
            Sample
          </button>
          <button
            type="button"
            className="mob-btn"
            data-on={v.guides ? 'true' : 'false'}
            aria-pressed={v.guides}
            aria-label="Show direction guides"
            onClick={v.toggleGuides}
          >
            Guides
          </button>
          <button
            type="button"
            className="mob-btn mob-btn-x"
            disabled={!v.editable}
            aria-label="Clear source"
            onClick={v.clearAll}
          >
            Clear
          </button>
          <button type="button" className="mob-btn mob-btn-p" aria-label="Export preview as PDF" onClick={v.exportPdf}>
            PDF
          </button>
          <button
            type="button"
            className="mob-btn"
            data-on={v.previewFullscreen ? 'true' : 'false'}
            aria-pressed={v.previewFullscreen}
            aria-label={v.previewFullscreen ? 'Exit fullscreen preview' : 'Fullscreen preview'}
            onClick={() => void v.togglePreviewFullscreen()}
          >
            {v.previewFullscreen ? 'Exit FS' : 'Full'}
          </button>
        </div>
      </footer>

      <HistoryPanel
        open={v.historyOpen}
        onClose={() => v.setHistoryOpen(false)}
        activeTab={v.activeTab}
        editable={v.editable}
        docs={v.docs}
        versionsByDoc={v.versionsByDoc}
        onLoadVersions={v.loadVersions}
        onSaveCurrent={v.saveActiveDoc}
        onOpenDoc={v.openDocFromHistory}
        onRestoreVersion={v.restoreVersion}
        onRenameDoc={v.renameDoc}
        onDeleteDoc={v.deleteDoc}
        onDeleteVersion={v.deleteVersion}
      />

      {v.previewFullscreen && (
        <button
          type="button"
          className="fs-exit"
          aria-label="Exit fullscreen preview"
          title="Exit fullscreen (Esc)"
          onClick={() => void v.togglePreviewFullscreen()}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5.5 2.5H3.5v2M10.5 2.5h2v2M5.5 13.5H3.5v-2M10.5 13.5h2v-2" />
          </svg>
          Exit
        </button>
      )}

      {v.notice && (
        <div className="toast" data-tone={v.notice.tone} role="status" aria-live="polite" onClick={v.dismissNotice}>
          {v.notice.text}
        </div>
      )}
    </div>
  );
}
