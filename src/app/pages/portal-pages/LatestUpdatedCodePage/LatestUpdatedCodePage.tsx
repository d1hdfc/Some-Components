import { useMemo, useState } from 'react';
import type { SyncHistoryEntry, SyncStatus } from '../../../hooks/useSyncWebSocket';
import { componentDocumentation } from '../../../hooks/portalRegistry';
import { ComponentSourceInspector } from '../../component-ui/MarkdownView';
import './LatestUpdatedCodePage.scss';

interface LatestUpdatedCodePageProps {
  entries: SyncHistoryEntry[];
  syncStatus?: SyncStatus;
  onRequestPreSync?: (direction: 'figma-to-code' | 'code-to-figma' | 'figma-to-github') => void;
}

type ActionFilter = 'all' | 'added' | 'updated' | 'deleted';

function formatTimestamp(iso?: string): { relative: string; exact: string } {
  if (!iso) return { relative: 'Recently', exact: '' };
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { relative: 'Recently', exact: iso };

  const diffMs = Math.max(0, Date.now() - date.getTime());
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  const relative =
    mins < 60 ? `${mins}m ago` : mins < 1440 ? `${Math.floor(mins / 60)}h ago` : `${Math.floor(mins / 1440)}d ago`;

  const exact = date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
  return { relative, exact };
}

function getShortFileName(filePath: string): string {
  const parts = String(filePath || '').replace(/\\/g, '/').split('/');
  return parts[parts.length - 1] || filePath;
}

export function LatestUpdatedCodePage({
  entries,
  onRequestPreSync
}: LatestUpdatedCodePageProps) {
  const [filter, setFilter] = useState<ActionFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedDiffId, setExpandedDiffId] = useState<string | null>(null);
  const [selectedLiveSlug, setSelectedLiveSlug] = useState<string>(
    componentDocumentation[0]?.slug ?? 'button'
  );

  const safeEntries = Array.isArray(entries) ? entries : [];

  const counts = useMemo(() => {
    const added = safeEntries.filter((e) => (e.action || '').toLowerCase().startsWith('add')).length;
    const updated = safeEntries.filter((e) => (e.action || '').toLowerCase().startsWith('upd')).length;
    const deleted = safeEntries.filter((e) => (e.action || '').toLowerCase().startsWith('del')).length;
    return { all: safeEntries.length, added, updated, deleted };
  }, [safeEntries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return safeEntries.filter((entry) => {
      const act = (entry.action || '').toLowerCase();
      if (filter === 'added' && !act.startsWith('add')) return false;
      if (filter === 'updated' && !act.startsWith('upd')) return false;
      if (filter === 'deleted' && !act.startsWith('del')) return false;

      if (!q) return true;
      return (
        (entry.componentName || '').toLowerCase().includes(q) ||
        (entry.slug || '').toLowerCase().includes(q) ||
        (entry.summary || '').toLowerCase().includes(q) ||
        (entry.files || []).some((f) => f.path.toLowerCase().includes(q))
      );
    });
  }, [safeEntries, filter, searchQuery]);

  return (
    <main className="docs-content timeline-page" id="latest-updated-code">
      <div className="docs-breadcrumbs">
        <a href="#dashboard">Dashboard</a>
        <span>/</span>
        <strong>Latest Updated Code</strong>
      </div>

      {/* Page Header */}
      <header className="timeline-header">
        <div>
          <span className="timeline-eyebrow">CHRONOLOGICAL SYNC &amp; DIFF TIMELINE</span>
          <h1>Latest Updated Code</h1>
          <p>
            Every confirmed Figma ↔ Code update ordered chronologically with plain-English summaries
            and expandable file-level diffs.
          </p>
        </div>

        {onRequestPreSync && (
          <div className="timeline-header__actions">
            <button
              type="button"
              className="timeline-btn timeline-btn--navy"
              onClick={() => onRequestPreSync('figma-to-code')}
            >
              Scan Figma &rarr; Code
            </button>
            <button
              type="button"
              className="timeline-btn timeline-btn--primary"
              onClick={() => onRequestPreSync('code-to-figma')}
            >
              Scan Code &rarr; Figma
            </button>
          </div>
        )}
      </header>

      {/* Filter Toolbar */}
      <section className="timeline-shell" aria-label="Chronological Sync Update Timeline">
        <div className="timeline-toolbar">
          <div className="timeline-tabs" role="tablist" aria-label="Filter sync timeline by action">
            {(
              [
                { id: 'all', label: `All (${counts.all})` },
                { id: 'added', label: `Added (${counts.added})` },
                { id: 'updated', label: `Updated (${counts.updated})` },
                { id: 'deleted', label: `Deleted (${counts.deleted})` }
              ] as Array<{ id: ActionFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filter === tab.id}
                className={`timeline-tab${filter === tab.id ? ' is-active' : ''}`}
                onClick={() => setFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <input
            type="search"
            className="timeline-search"
            placeholder="Filter timeline by component, screen, or file..."
            aria-label="Filter sync timeline"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        {/* Vertical Timeline */}
        {filteredEntries.length === 0 ? (
          <div className="timeline-empty">
            No sync events match the current filter. Trigger a Figma ↔ Code scan to record new updates.
          </div>
        ) : (
          <ol className="timeline-list">
            {filteredEntries.map((item, idx) => {
              const act = (item.action || 'updated').toLowerCase();
              const tone = act.startsWith('add') ? 'added' : act.startsWith('del') ? 'deleted' : 'updated';
              const actionLabel = tone === 'added' ? 'Added' : tone === 'deleted' ? 'Deleted' : 'Updated';
              const dirLabel =
                item.direction === 'code-to-figma'
                  ? 'Code → Figma'
                  : item.direction === 'figma-to-github'
                    ? 'Figma → GitHub'
                    : 'Figma → Code';
              const time = formatTimestamp(item.timestamp);
              const fileChips = Array.from(
                new Set((item.files || []).map((f) => getShortFileName(f.path)))
              ).slice(0, 6);
              const hasDiff = Array.isArray(item.files) && item.files.some((f) => Boolean(f.diff));
              const isExpanded = expandedDiffId === item.id;

              return (
                <li key={item.id || idx} className="timeline-item">
                  <span className={`timeline-node timeline-node--${tone}`} aria-hidden="true" />
                  <article className="timeline-card">
                    <div className="timeline-card__top">
                      <div className="timeline-card__meta">
                        <span className={`timeline-pill timeline-pill--${tone}`}>{actionLabel}</span>
                        <strong className="timeline-card__slug">{item.slug || item.componentName}</strong>
                        {item.pageName && <code className="timeline-code-tag">{item.pageName}</code>}
                        <span className="timeline-dir-tag">{dirLabel}</span>
                      </div>
                      <time className="timeline-time" dateTime={item.timestamp} title={time.exact}>
                        {time.relative}
                        {time.exact ? ` · ${time.exact}` : ''}
                      </time>
                    </div>

                    <p className="timeline-card__summary">{item.summary}</p>

                    <div className="timeline-card__footer">
                      <div className="timeline-files">
                        {fileChips.map((chip) => (
                          <code key={chip} className="timeline-file-chip">
                            {chip}
                          </code>
                        ))}
                      </div>
                      {hasDiff && (
                        <button
                          type="button"
                          className="timeline-diff-btn"
                          onClick={() => setExpandedDiffId(isExpanded ? null : item.id)}
                          aria-expanded={isExpanded}
                        >
                          {isExpanded ? 'Hide Code Diff' : 'Inspect Code Diff'}
                        </button>
                      )}
                    </div>

                    {isExpanded && Array.isArray(item.files) && (
                      <div className="timeline-diffs">
                        {item.files
                          .filter((f) => Boolean(f.diff))
                          .map((f, fIdx) => (
                            <div key={fIdx} className="timeline-diff-box">
                              <div className="timeline-diff-box__head">
                                <code>{f.path}</code>
                                <span>{f.action}</span>
                              </div>
                              <pre>
                                <code>
                                  {f.diff.split('\n').map((line, lIdx) => (
                                    <span
                                      key={lIdx}
                                      className={`timeline-diff-line${
                                        line.startsWith('+')
                                          ? ' is-add'
                                          : line.startsWith('-')
                                            ? ' is-del'
                                            : ''
                                      }`}
                                    >
                                      {line}
                                    </span>
                                  ))}
                                </code>
                              </pre>
                            </div>
                          ))}
                      </div>
                    )}
                  </article>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* Active Component 5-File Bundle Inspector */}
      <section className="timeline-bundles" id="active-code-bundles">
        <div className="timeline-bundles__head">
          <div>
            <h2>Active Component Code Bundles</h2>
            <p>
              Inspect live 5-file bundles in <code>src/components/</code> mapped to{' '}
              <code>src/app/pages/component-ui/</code>.
            </p>
          </div>
          {selectedLiveSlug && (
            <a href={`#${selectedLiveSlug}`} className="timeline-btn timeline-btn--ghost">
              Open Live Preview &rarr;
            </a>
          )}
        </div>

        <div className="timeline-bundle-pills">
          {componentDocumentation.map((comp) => (
            <button
              key={comp.slug}
              type="button"
              className={`timeline-bundle-pill${selectedLiveSlug === comp.slug ? ' is-active' : ''}`}
              onClick={() => setSelectedLiveSlug(comp.slug)}
            >
              <span>{comp.title}</span>
              <code>src/components/{comp.slug}/</code>
            </button>
          ))}
        </div>

        {selectedLiveSlug && <ComponentSourceInspector slug={selectedLiveSlug} />}
      </section>
    </main>
  );
}

export default LatestUpdatedCodePage;
