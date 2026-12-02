import type { SyncedFigmaPage } from '../../hooks/portalRegistry';
import './FigmaScreenPageTemplate.scss';

export function FigmaScreenPageTemplate({ page }: { page: SyncedFigmaPage }) {
  const figmaUrl = page.rawFileKey
    ? `https://www.figma.com/design/${page.rawFileKey}/${encodeURIComponent(page.fileName)}?node-id=${encodeURIComponent(String(page.id || '').replace(':', '-'))}`
    : undefined;

  return (
    <main className={`docs-content figma-screen-page docs-figma-screen-${page.slug}`} id={page.slug}>
      <div className="docs-breadcrumbs">
        <a href="#dashboard">Dashboard</a>
        <span>/</span>
        <span>Figma Pages</span>
        <span>/</span>
        <strong>{page.name}</strong>
      </div>

      <header className="docs-heading figma-screen-header">
        <div className="figma-screen-header-top">
          <div>
            <p className="docs-eyebrow">
              FIGMA PAGE SYNC · {page.fileName.toUpperCase()}
            </p>
            <div className="docs-title-row">
              <h1>{page.name}</h1>
              <span className="figma-screen-file-pill">
                <span className="figma-screen-file-dot" />
                {page.fileName}
              </span>
              <code className="figma-screen-page-code">{page.pageName}</code>
            </div>
            <p className="docs-intro">
              Synced from Figma file <strong>{page.fileName}</strong> (<code>{page.fileKey}</code>) with{' '}
              <strong>{page.frameCount}</strong> top-level frame{page.frameCount === 1 ? '' : 's'} and{' '}
              <strong>{page.componentCount}</strong> component{page.componentCount === 1 ? '' : 's'}.
            </p>
          </div>

          {figmaUrl && (
            <a
              href={figmaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="figma-screen-open-btn"
            >
              Open Page in Figma ↗
            </a>
          )}
        </div>
      </header>

      <section className="docs-section">
        <div className="docs-section-heading">
          <div>
            <h2>Top-Level Frames &amp; Screens ({page.frames.length})</h2>
            <p>
              Layout structure, dimensions, palette tokens, and text hierarchy extracted live from Figma.
            </p>
          </div>
        </div>

        {page.frames.length === 0 ? (
          <div className="figma-screen-empty">
            No top-level frames detected on this Figma page yet.
          </div>
        ) : (
          <div className="figma-screen-frames-grid">
            {page.frames.map((frame) => (
              <article key={frame.id} className="figma-frame-card">
                <div className="figma-frame-card-head">
                  <div>
                    <h3>{frame.name}</h3>
                    <span className="figma-frame-meta">
                      {frame.type} · {frame.width} × {frame.height}px
                      {frame.layoutMode && frame.layoutMode !== 'NONE'
                        ? ` · ${frame.layoutMode.toLowerCase()}`
                        : ''}
                    </span>
                  </div>
                  <span className="figma-frame-children-badge">
                    {frame.childCount} layer{frame.childCount === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="figma-frame-preview-box">
                  <div className="figma-frame-wireframe">
                    <div className="figma-frame-wireframe-bar">
                      <span>{frame.name}</span>
                      <code>
                        r:{frame.cornerRadius}px · gap:{frame.itemSpacing}px
                      </code>
                    </div>
                    {frame.textSnippets && frame.textSnippets.length > 0 ? (
                      <ul className="figma-frame-text-list">
                        {frame.textSnippets.map((txt, idx) => (
                          <li key={idx}>{txt}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="figma-frame-no-text">Visual container / layout frame</p>
                    )}
                  </div>
                </div>

                <div className="figma-frame-card-foot">
                  <div className="figma-frame-specs">
                    <span>
                      Padding: <code>{frame.paddingTop}/{frame.paddingRight}/{frame.paddingBottom}/{frame.paddingLeft}px</code>
                    </span>
                    {frame.fontSize && (
                      <span>
                        Font: <code>{frame.fontSize}px</code>
                      </span>
                    )}
                  </div>
                  <div className="figma-frame-swatches">
                    {frame.backgroundColor && (
                      <span className="figma-swatch" title={`Background: ${frame.backgroundColor}`}>
                        <i style={{ backgroundColor: frame.backgroundColor }} />
                        <code>{frame.backgroundColor}</code>
                      </span>
                    )}
                    {frame.textColor && (
                      <span className="figma-swatch" title={`Text: ${frame.textColor}`}>
                        <i style={{ backgroundColor: frame.textColor }} />
                        <code>{frame.textColor}</code>
                      </span>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

export default FigmaScreenPageTemplate;

