import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { SyncedFigmaScreen } from '../../hooks/portalRegistry';
import './ScreenPageTemplate.scss';

export type ScreenCodeTab = 'ts' | 'sass' | 'html' | 'dart';
export type ViewportMode = 'mobile' | 'full';
export type ViewMode = 'split' | 'preview' | 'code';

export interface ScreenPageTemplateProps {
  screen: SyncedFigmaScreen;
  preview: ReactNode;
  code: {
    ts: string;
    sass: string;
    html: string;
    dart: string;
  };
  filenames: {
    ts: string;
    sass: string;
    html: string;
    dart: string;
  };
}

const CODE_TABS: Array<{ id: ScreenCodeTab; label: string; badge: string }> = [
  { id: 'ts', label: 'TS', badge: 'React TSX' },
  { id: 'sass', label: 'SASS', badge: 'Token-Bound' },
  { id: 'html', label: 'HTML', badge: 'HTML5' },
  { id: 'dart', label: 'Dart', badge: 'Flutter' }
];

export function ScreenPageTemplate({
  screen,
  preview,
  code,
  filenames
}: ScreenPageTemplateProps) {
  const [viewportMode, setViewportMode] = useState<ViewportMode>('mobile');
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [activeTab, setActiveTab] = useState<ScreenCodeTab>('ts');
  const [copied, setCopied] = useState(false);

  const frameWidth = Math.round(screen.width || 360);
  const frameHeight = Math.round(screen.height || 760);
  const mobileViewportWidth = Math.min(Math.max(frameWidth, 320), 460);

  const figmaUrl = useMemo(() => {
    const key = screen.rawFileKey || (screen.fileKey && !screen.fileKey.startsWith('local:') ? screen.fileKey : null);
    if (!key) return null;
    const nodeParam = screen.id ? `?node-id=${encodeURIComponent(String(screen.id).replace(':', '-'))}` : '';
    return `https://www.figma.com/design/${key}${nodeParam}`;
  }, [screen.rawFileKey, screen.fileKey, screen.id]);

  const activeCode = code[activeTab] || '';
  const activeFilename = filenames[activeTab] || '';
  const activeTabMeta = CODE_TABS.find((t) => t.id === activeTab) || CODE_TABS[0];
  const codeLines = useMemo(() => activeCode.replace(/\r\n/g, '\n').split('\n'), [activeCode]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback textarea copy
      const ta = document.createElement('textarea');
      ta.value = activeCode;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  const showPreview = viewMode === 'split' || viewMode === 'preview';
  const showCode = viewMode === 'split' || viewMode === 'code';

  return (
    <main className="docs-main screen-page-view">
      {/* Top Breadcrumb */}
      <nav className="docs-breadcrumbs" aria-label="Breadcrumb">
        <a href="#dashboard">Dashboard</a>
        <span>/</span>
        <span>Pages &amp; Screens</span>
        <span>/</span>
        <span aria-current="page">{screen.name}</span>
      </nav>

      {/* Top Screen Metadata & Controls Bar */}
      <header className="screen-page-topbar">
        <div className="screen-page-topbar__info">
          <div className="screen-page-topbar__title-row">
            <h1 className="screen-page-topbar__title">{screen.name}</h1>
            <code className="screen-page-topbar__route-pill">{screen.pageName}</code>
            <span className="screen-page-topbar__kind-pill">UI Screen</span>
          </div>

          <div className="screen-page-topbar__meta-row">
            <span className="screen-page-topbar__source-badge">
              <span className="screen-page-topbar__source-dot" />
              Figma: {screen.fileName} / {screen.figmaPageName}
            </span>
            <span className="screen-page-topbar__dims-pill">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <path d="M9 3v18" />
              </svg>
              {frameWidth} × {frameHeight}
            </span>
            {figmaUrl && (
              <a
                href={figmaUrl}
                target="_blank"
                rel="noreferrer"
                className="screen-page-topbar__figma-link"
              >
                Open in Figma
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                  <polyline points="15 3 21 3 21 9" />
                  <line x1="10" y1="14" x2="21" y2="3" />
                </svg>
              </a>
            )}
          </div>
        </div>

        <div className="screen-page-topbar__controls">
          {/* Viewport Preview Switcher */}
          {showPreview && (
            <div className="screen-segmented" role="group" aria-label="Viewport preview width">
              <button
                type="button"
                className={`screen-segmented__btn${viewportMode === 'mobile' ? ' is-active' : ''}`}
                onClick={() => setViewportMode('mobile')}
                aria-pressed={viewportMode === 'mobile'}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="5" y="2" width="14" height="20" rx="2" />
                  <line x1="12" y1="18" x2="12.01" y2="18" />
                </svg>
                Mobile {mobileViewportWidth}px
              </button>
              <button
                type="button"
                className={`screen-segmented__btn${viewportMode === 'full' ? ' is-active' : ''}`}
                onClick={() => setViewportMode('full')}
                aria-pressed={viewportMode === 'full'}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="3" width="20" height="14" rx="2" />
                  <line x1="8" y1="21" x2="16" y2="21" />
                  <line x1="12" y1="17" x2="12" y2="21" />
                </svg>
                Full Width
              </button>
            </div>
          )}

          {/* View Mode Toggle */}
          <div className="screen-segmented" role="group" aria-label="Layout view mode">
            <button
              type="button"
              className={`screen-segmented__btn${viewMode === 'split' ? ' is-active' : ''}`}
              onClick={() => setViewMode('split')}
              aria-pressed={viewMode === 'split'}
            >
              Preview + Code
            </button>
            <button
              type="button"
              className={`screen-segmented__btn${viewMode === 'preview' ? ' is-active' : ''}`}
              onClick={() => setViewMode('preview')}
              aria-pressed={viewMode === 'preview'}
            >
              Preview Only
            </button>
            <button
              type="button"
              className={`screen-segmented__btn${viewMode === 'code' ? ' is-active' : ''}`}
              onClick={() => setViewMode('code')}
              aria-pressed={viewMode === 'code'}
            >
              Code Only
            </button>
          </div>
        </div>
      </header>

      {/* Main Split / Single Workspace */}
      <div className={`screen-workspace screen-workspace--${viewMode}`}>
        {/* Visual Canvas Preview Pane */}
        {showPreview && (
          <section className="screen-pane screen-pane--preview" aria-label="Interactive screen preview">
            <div className="screen-pane__header">
              <div className="screen-pane__title-wrap">
                <span className="screen-pane__live-dot" />
                <span className="screen-pane__title">Live Visual Preview</span>
                <span className="screen-pane__sub">
                  {viewportMode === 'mobile'
                    ? `${mobileViewportWidth}px × ${frameHeight}px Mobile Frame`
                    : 'Responsive Full Width'}
                </span>
              </div>
              <span className="screen-pane__tag">Interactive React UI</span>
            </div>

            <div className={`screen-canvas screen-canvas--${viewportMode}`}>
              <div
                className={`screen-device-shell screen-device-shell--${viewportMode}`}
                style={
                  viewportMode === 'mobile'
                    ? { width: `${mobileViewportWidth}px`, minHeight: `${Math.min(frameHeight, 760)}px` }
                    : undefined
                }
              >
                {preview}
              </div>
            </div>
          </section>
        )}

        {/* 4-Tab Code Inspector Pane */}
        {showCode && (
          <section className="screen-pane screen-pane--code" aria-label="Screen source code inspector">
            <div className="screen-code-toolbar">
              <div className="screen-code-tabs" role="tablist" aria-label="Code language tabs">
                {CODE_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    className={`screen-code-tab${activeTab === tab.id ? ' is-active' : ''}`}
                    onClick={() => setActiveTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="screen-code-toolbar__right">
                <span className="screen-code-badge">{activeTabMeta.badge}</span>
                <code className="screen-code-filename">{activeFilename}</code>
                <button
                  type="button"
                  className={`screen-copy-btn${copied ? ' is-copied' : ''}`}
                  onClick={handleCopy}
                >
                  {copied ? (
                    <>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                      Copied
                    </>
                  ) : (
                    <>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                      </svg>
                      Copy Code
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="screen-code-body" role="tabpanel">
              <pre className="screen-code-pre">
                <code>
                  {codeLines.map((line, index) => (
                    <span className="screen-code-line" key={index}>
                      <span className="screen-code-ln" aria-hidden="true">
                        {index + 1}
                      </span>
                      <span className="screen-code-text">{line || ' '}</span>
                    </span>
                  ))}
                </code>
              </pre>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

export default ScreenPageTemplate;

