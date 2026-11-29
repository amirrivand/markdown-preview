import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';

type Status = 'loading' | 'ready' | 'error';

let mermaidInit: Promise<typeof import('mermaid').default> | null = null;

const RTL_RE = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

/** Mermaid often emits width="100%" and animation dasharrays that detach arrowheads. */
function normalizeMermaidSvg(svg: string): string {
  let out = svg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    const vb = /viewBox\s*=\s*"([^"]+)"/i.exec(attrs);
    if (!vb) return `<svg${attrs}>`;
    const parts = vb[1].trim().split(/[\s,]+/).map(Number);
    const w = parts[2];
    const h = parts[3];
    if (!(w > 0 && h > 0)) return `<svg${attrs}>`;
    let next = attrs
      .replace(/\swidth\s*=\s*"[^"]*"/gi, '')
      .replace(/\sheight\s*=\s*"[^"]*"/gi, '')
      .replace(/\sstyle\s*=\s*"[^"]*"/gi, '');
    // Keep intrinsic pixel size so the grab viewport can pan oversized diagrams.
    // Print CSS scales SVGs to page width separately.
    next += ` width="${w}" height="${h}"`;
    return `<svg${next}>`;
  });
  // Drop leftover animation dash patterns that leave a gap before arrow markers.
  out = out.replace(/\sstroke-dasharray\s*=\s*"[^"]*"/gi, '');
  out = out.replace(/\sstroke-dashoffset\s*=\s*"[^"]*"/gi, '');
  out = out.replace(/stroke-dasharray\s*:\s*[^;"]+;?/gi, '');
  out = out.replace(/stroke-dashoffset\s*:\s*[^;"]+;?/gi, '');
  return out;
}

/** Mark Persian/Arabic label hosts as RTL so mixed EN/FA nodes read correctly. */
function applyLabelDirections(root: HTMLElement) {
  root.querySelectorAll('.nodeLabel, .edgeLabel, .label').forEach((el) => {
    const host = el as HTMLElement;
    if (RTL_RE.test(host.textContent || '')) {
      host.setAttribute('dir', 'rtl');
      host.style.direction = 'rtl';
      host.style.unicodeBidi = 'isolate';
      const fo = host.closest('foreignObject');
      if (fo) fo.setAttribute('direction', 'rtl');
      const wrap = host.closest('div');
      if (wrap) {
        wrap.setAttribute('dir', 'rtl');
        wrap.style.direction = 'rtl';
      }
    } else {
      host.setAttribute('dir', 'ltr');
    }
  });
}

function loadMermaid() {
  if (!mermaidInit) {
    mermaidInit = import('mermaid').then(({ default: mermaid }) => {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'loose',
        look: 'classic',
        theme: 'base',
        fontFamily: 'Vazirmatn, IBM Plex Mono, system-ui, sans-serif',
        flowchart: {
          htmlLabels: true,
          curve: 'basis',
          padding: 18,
          nodeSpacing: 48,
          rankSpacing: 56,
          diagramPadding: 14,
          wrappingWidth: 320,
          useMaxWidth: false,
        },
        sequence: {
          diagramMarginX: 24,
          diagramMarginY: 18,
          actorMargin: 56,
          messageMargin: 44,
          mirrorActors: false,
          useMaxWidth: false,
        },
        themeVariables: {
          primaryColor: '#EAF5F2',
          primaryTextColor: '#134E4A',
          primaryBorderColor: '#0F766E',
          secondaryColor: '#FFFEFA',
          tertiaryColor: '#F3F1EC',
          lineColor: '#0F766E',
          textColor: '#1A1F1C',
          mainBkg: '#EAF5F2',
          nodeBorder: '#0F766E',
          clusterBkg: '#F7F5F0',
          clusterBorder: '#C9C2B4',
          titleColor: '#134E4A',
          edgeLabelBackground: '#FFFEFA',
          actorBkg: '#EAF5F2',
          actorBorder: '#0F766E',
          actorTextColor: '#134E4A',
          actorLineColor: '#C9C2B4',
          signalColor: '#0F766E',
          signalTextColor: '#0F4C47',
          labelBoxBkgColor: '#EAF5F2',
          labelBoxBorderColor: '#0F766E',
          labelTextColor: '#134E4A',
          loopTextColor: '#134E4A',
          noteBkgColor: '#FFF8E8',
          noteTextColor: '#6B4E00',
          noteBorderColor: '#F0D48A',
          activationBkgColor: '#D8EDE7',
          activationBorderColor: '#0F766E',
          sequenceNumberColor: '#FFFEFA',
          fontSize: '14px',
        },
      });
      return mermaid;
    });
  }
  return mermaidInit;
}

/**
 * Renders Mermaid with dagre layout. Large diagrams are pan-grabbable
 * inside a capped viewport; print clones reset pan and scale to page width.
 */
export function MermaidDiagram({ source }: { source: string }) {
  const reactId = useId().replace(/:/g, '');
  const viewportRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; sl: number; st: number } | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [svg, setSvg] = useState('');
  const [error, setError] = useState('');
  const [grabbing, setGrabbing] = useState(false);
  const [canGrab, setCanGrab] = useState(false);

  useEffect(() => {
    const code = String(source || '').trim();
    if (!code) {
      setStatus('error');
      setError('Empty diagram');
      setSvg('');
      return;
    }

    let cancelled = false;
    setStatus('loading');
    setError('');

    void (async () => {
      try {
        const mermaid = await loadMermaid();
        if (cancelled) return;
        const id = `mmd-${reactId}-${Math.random().toString(36).slice(2, 9)}`;
        const { svg: rendered } = await mermaid.render(id, code);
        if (cancelled) return;
        setSvg(normalizeMermaidSvg(rendered));
        setStatus('ready');
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg || 'Failed to render diagram');
        setSvg('');
        setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [source, reactId]);

  useEffect(() => {
    if (status !== 'ready' || !surfaceRef.current) return;
    applyLabelDirections(surfaceRef.current);
    const vp = viewportRef.current;
    const measure = () => {
      if (!vp) return;
      setCanGrab(vp.scrollWidth > vp.clientWidth + 4 || vp.scrollHeight > vp.clientHeight + 4);
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (vp && ro) ro.observe(vp);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [status, svg]);

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const vp = viewportRef.current;
    if (!vp) return;
    if (vp.scrollWidth <= vp.clientWidth && vp.scrollHeight <= vp.clientHeight) return;
    drag.current = { x: e.clientX, y: e.clientY, sl: vp.scrollLeft, st: vp.scrollTop };
    setGrabbing(true);
    vp.setPointerCapture(e.pointerId);
  }, []);

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const vp = viewportRef.current;
    const d = drag.current;
    if (!vp || !d) return;
    vp.scrollLeft = d.sl - (e.clientX - d.x);
    vp.scrollTop = d.st - (e.clientY - d.y);
  }, []);

  const endDrag = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current = null;
    setGrabbing(false);
    try {
      viewportRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
  }, []);

  if (status === 'error') {
    return (
      <pre className="flow-err" dir="ltr">
        {error}
        {'\n\n'}
        {source}
      </pre>
    );
  }

  if (status === 'ready' && svg) {
    return (
      <div
        ref={viewportRef}
        className={`flow-grab${canGrab ? ' is-grabbable' : ''}${grabbing ? ' is-grabbing' : ''}`}
        data-print-flow="true"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div
          ref={surfaceRef}
          className="flow-svg"
          dir="ltr"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      </div>
    );
  }

  return (
    <div className="flow-pending" dir="ltr" aria-busy="true">
      Rendering diagram…
    </div>
  );
}
