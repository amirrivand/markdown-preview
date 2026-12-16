import { memo, type RefObject, type UIEvent } from 'react';
import brandLogo from '../assets/brand-logo.png';
import type { DocModel } from '../lib/markdown';
import { Block, type InlineEditHandlers } from './Block';
import { Segments } from './Segments';

export function copyLabelFor(copied: string | null, key: string): string {
  return copied === key ? 'Copied' : copied === key + ':x' ? 'Blocked' : 'Copy';
}

interface PreviewProps extends InlineEditHandlers {
  model: DocModel;
  empty: boolean;
  guides: boolean;
  hoverKey: string | null;
  copied: string | null;
  scrollRef: RefObject<HTMLDivElement | null>;
  onScroll: (e: UIEvent<HTMLDivElement>) => void;
  onHover: (key: string | null) => void;
  onCopy: (text: string, key: string) => void;
}

export const Preview = memo(function Preview({
  model,
  empty,
  guides,
  hoverKey,
  copied,
  scrollRef,
  onScroll,
  onHover,
  onCopy,
  editable,
  editingKey,
  onStartEdit,
  onCommitEdit,
  onCancelEdit,
  getBlockSource,
}: PreviewProps) {
  return (
    <div className="scroll" id="pv-scroll" ref={scrollRef} onScroll={onScroll}>
      <article
        id="md-print-root"
        className="md"
        dir={model.docDir}
        lang={model.docDir === 'rtl' ? 'fa' : undefined}
        data-dir={model.docDir}
        data-guide={guides ? 'on' : 'off'}
        data-editing={editingKey ? 'true' : 'false'}
      >
        {empty && (
          <div className="empty">
            <img
              src={brandLogo}
              width={48}
              height={48}
              alt=""
              style={{ borderRadius: 12, boxShadow: '0 6px 18px rgba(15, 118, 110, 0.22)' }}
            />
            <div>Nothing to preview yet. Paste Markdown, load the sample, or start typing.</div>
            <div dir="rtl" lang="fa">
              هنوز چیزی برای نمایش نیست — Paste یا Sample را بزنید.
            </div>
          </div>
        )}
        {model.blocks.map((b) => (
          <Block
            key={b.key}
            b={b}
            guides={guides}
            hi={hoverKey === b.key || (editingKey != null && (editingKey === b.key || editingKey.startsWith(b.key + 'c')))}
            copyLabel={b.copyKey ? copyLabelFor(copied, b.copyKey) : ''}
            onHover={onHover}
            onCopy={onCopy}
            editable={editable}
            editingKey={editingKey}
            onStartEdit={onStartEdit}
            onCommitEdit={onCommitEdit}
            onCancelEdit={onCancelEdit}
            getBlockSource={getBlockSource}
          />
        ))}
        {model.footnotes.length > 0 && (
          <section className="fn" aria-label="Footnotes">
            <div className="fn-title">Footnotes</div>
            {model.footnotes.map((fn) => (
              <div key={fn.key} className="fn-item" id={fn.aid}>
                <span className="fn-mark">[{fn.n}]</span>
                <span>
                  <Segments segs={fn.segs} />
                </span>
              </div>
            ))}
          </section>
        )}
      </article>
    </div>
  );
});
