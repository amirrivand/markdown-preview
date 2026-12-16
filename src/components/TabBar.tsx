import { memo } from 'react';
import type { OpenTab } from '../lib/storage';

interface TabBarProps {
  tabs: OpenTab[];
  activeTabId: string;
  onSelect: (tabId: string) => void;
  onCreate: () => void;
  onClose: (tabId: string) => void;
}

export const TabBar = memo(function TabBar({
  tabs,
  activeTabId,
  onSelect,
  onCreate,
  onClose,
}: TabBarProps) {
  return (
    <div className="tabbar" role="tablist" aria-label="Open documents">
      <div className="tabbar-list">
        {tabs.map((tab) => {
          const active = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              className="doc-tab"
              data-active={active ? 'true' : 'false'}
              role="tab"
              aria-selected={active}
            >
              <button
                type="button"
                className="doc-tab-btn"
                title={tab.title}
                onClick={() => onSelect(tab.id)}
              >
                {tab.dirty && (
                  <span className="doc-tab-dot" aria-label="Unsaved changes" title="Unsaved changes" />
                )}
                <span className="doc-tab-title" dir="auto">
                  {tab.title}
                </span>
              </button>
              <button
                type="button"
                className="doc-tab-close"
                aria-label={`Close ${tab.title}`}
                title="Close tab"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose(tab.id);
                }}
              >
                <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                  <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
                </svg>
              </button>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        className="tabbar-add"
        aria-label="New tab"
        title="New tab"
        onClick={onCreate}
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M8 3v10M3 8h10" />
        </svg>
      </button>
    </div>
  );
});
