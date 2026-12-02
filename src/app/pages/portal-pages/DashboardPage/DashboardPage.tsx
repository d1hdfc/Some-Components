import { useMemo } from 'react';
import {
  componentDocumentation,
  syncedFigmaPages,
  syncedFigmaScreens
} from '../../../hooks/portalRegistry';
import type { SyncHistoryEntry, SyncStatus } from '../../../hooks/useSyncWebSocket';
import './DashboardPage.scss';

interface DashboardPageProps {
  syncStatus: SyncStatus;
  historyEntries: SyncHistoryEntry[];
  onRequestPreSync?: (direction: 'figma-to-code' | 'code-to-figma' | 'figma-to-github') => void;
}

function formatRelativeShort(iso?: string): string {
  if (!iso) return 'No recent sync';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return 'Just now';
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function DashboardPage({
  syncStatus,
  historyEntries,
  onRequestPreSync
}: DashboardPageProps) {
  const isOnline = syncStatus === 'connected';
  const safeEntries = Array.isArray(historyEntries) ? historyEntries : [];

  const totalComponents = componentDocumentation.length;
  const totalScreens = syncedFigmaScreens.length + syncedFigmaPages.length;
  const totalPortalPages = 5;
  const totalAssets = totalComponents + totalScreens + totalPortalPages;

  const stats = useMemo(() => {
    let added = 0;
    let updated = 0;
    let deleted = 0;
    let f2c = 0;
    let c2f = 0;
    let f2g = 0;

    for (const entry of safeEntries) {
      const act = (entry.action || '').toLowerCase();
      if (act.startsWith('add')) added++;
      else if (act.startsWith('del')) deleted++;
      else updated++;

      if (entry.direction === 'code-to-figma') c2f++;
      else if (entry.direction === 'figma-to-github') f2g++;
      else f2c++;
    }

    const totalOps = Math.max(1, added + updated + deleted);
    const addedPct = Math.round((added / totalOps) * 100);
    const updatedPct = Math.round((updated / totalOps) * 100);
    const deletedPct = Math.max(0, 100 - addedPct - updatedPct);

    return { added, updated, deleted, f2c, c2f, f2g, totalOps: added + updated + deleted, addedPct, updatedPct, deletedPct };
  }, [safeEntries]);

  // SVG Donut chart geometry (r = 52, circumference = 2 * pi * 52 = 326.73)
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const addedLen = stats.totalOps > 0 ? (stats.added / stats.totalOps) * circumference : 0;
  const updatedLen = stats.totalOps > 0 ? (stats.updated / stats.totalOps) * circumference : 0;
  const deletedLen = stats.totalOps > 0 ? (stats.deleted / stats.totalOps) * circumference : 0;

  const latestSync = safeEntries[0] || null;
  const uniqueSources = useMemo(() => {
    const set = new Set<string>(['Some Components']);
    for (const scr of syncedFigmaScreens) {
      if (scr.fileName) set.add(scr.fileName);
    }
    for (const p of syncedFigmaPages) {
      if (p.fileName) set.add(p.fileName);
    }
    return Array.from(set);
  }, []);

  const maxBucket = Math.max(1, totalComponents, totalScreens, totalPortalPages);

  return (
    <main className="docs-content" id="dashboard">
      <section className="exec-dashboard" aria-label="Design System Overview Dashboard">
        {/* 1. Executive Hero Card */}
        <header className="exec-hero">
          <div className="exec-hero__left">
            <div className="exec-hero__badges">
              <span className="exec-pill exec-pill--brand">HDFC Design System Portal</span>
              <span className={`exec-pill ${isOnline ? 'exec-pill--online' : 'exec-pill--offline'}`}>
                <span className="exec-pill__dot" />
                {isOnline ? 'Bridge Active · ws://localhost:3055' : 'Bridge Offline · ws://localhost:3055'}
              </span>
            </div>
            <h1 className="exec-hero__title">
              Bi-Directional Figma ↔ Code Design System Hub
            </h1>
            <p className="exec-hero__desc">
              Confirmation-gated sync pipeline separating reusable components (
              <code>src/components/</code> &rarr; <code>component-ui/</code>), interactive Figma UI
              screens (<code>screen-ui/</code>), and semantic design tokens (
              <code>src/tokens/variables/</code>).
            </p>
          </div>

          {onRequestPreSync && (
            <div className="exec-hero__actions">
              <button
                type="button"
                className="exec-btn exec-btn--navy"
                onClick={() => onRequestPreSync('figma-to-code')}
              >
                Figma &rarr; Code
              </button>
              <button
                type="button"
                className="exec-btn exec-btn--primary"
                onClick={() => onRequestPreSync('code-to-figma')}
              >
                Code &rarr; Figma
              </button>
              <a href="#latest-updated-code" className="exec-btn exec-btn--ghost">
                Update Timeline &rarr;
              </a>
            </div>
          )}
        </header>

        {/* 2. 4-Column Executive KPI Cards */}
        <div className="exec-kpi-grid">
          <article className="exec-kpi exec-kpi--indigo">
            <span className="exec-kpi__label">Component Bundles</span>
            <strong className="exec-kpi__value">{totalComponents}</strong>
            <small className="exec-kpi__sub">
              5-file bundles (.tsx, .types.ts, .scss, .dart, .md)
            </small>
          </article>

          <article className="exec-kpi exec-kpi--violet">
            <span className="exec-kpi__label">UI Screens &amp; Pages</span>
            <strong className="exec-kpi__value">{totalScreens}</strong>
            <small className="exec-kpi__sub">
              Isolated in src/app/pages/screen-ui/ (TS · SASS · HTML · Dart)
            </small>
          </article>

          <article className="exec-kpi exec-kpi--emerald">
            <span className="exec-kpi__label">Token Architecture</span>
            <strong className="exec-kpi__value exec-kpi__value--sm">100% Semantic</strong>
            <small className="exec-kpi__sub">
              Bound to src/tokens/variables/ with Light &amp; Dark modes
            </small>
          </article>

          <article className="exec-kpi exec-kpi--amber">
            <span className="exec-kpi__label">Confirmed Sync Runs</span>
            <strong className="exec-kpi__value">{stats.totalOps}</strong>
            <small className="exec-kpi__sub">
              +{stats.added} added · ~{stats.updated} updated · -{stats.deleted} deleted
            </small>
          </article>
        </div>

        {/* 3. Data Visualizations & Analytics Charts Row */}
        <div className="exec-charts-grid">
          {/* Chart A: Sync Activity Donut + Direction Split */}
          <section className="exec-card" aria-label="Sync Activity Breakdown">
            <div className="exec-card__head">
              <div>
                <h2>Sync Activity Breakdown</h2>
                <p>Distribution of confirmed operations across Figma and VS Code.</p>
              </div>
              <a href="#latest-updated-code" className="exec-card__link">
                View Timeline &rarr;
              </a>
            </div>

            <div className="exec-donut-layout">
              <div className="exec-donut-wrap">
                <svg viewBox="0 0 140 140" className="exec-donut-svg" aria-hidden="true">
                  <circle
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke="var(--portal-surface-subtle)"
                    strokeWidth="14"
                  />
                  {stats.totalOps > 0 && (
                    <>
                      <circle
                        cx="70"
                        cy="70"
                        r={radius}
                        fill="none"
                        stroke="var(--portal-success)"
                        strokeWidth="14"
                        strokeDasharray={`${addedLen} ${circumference}`}
                        strokeDashoffset={0}
                        transform="rotate(-90 70 70)"
                      />
                      <circle
                        cx="70"
                        cy="70"
                        r={radius}
                        fill="none"
                        stroke="var(--portal-accent)"
                        strokeWidth="14"
                        strokeDasharray={`${updatedLen} ${circumference}`}
                        strokeDashoffset={-addedLen}
                        transform="rotate(-90 70 70)"
                      />
                      <circle
                        cx="70"
                        cy="70"
                        r={radius}
                        fill="none"
                        stroke="var(--portal-danger)"
                        strokeWidth="14"
                        strokeDasharray={`${deletedLen} ${circumference}`}
                        strokeDashoffset={-(addedLen + updatedLen)}
                        transform="rotate(-90 70 70)"
                      />
                    </>
                  )}
                </svg>
                <div className="exec-donut-center">
                  <strong>{stats.totalOps}</strong>
                  <span>Syncs</span>
                </div>
              </div>

              <div className="exec-legend">
                <div className="exec-legend__row">
                  <span className="exec-dot exec-dot--emerald" />
                  <span className="exec-legend__name">Added</span>
                  <div className="exec-bar-track">
                    <span className="exec-bar-fill exec-bar-fill--emerald" style={{ width: `${stats.addedPct}%` }} />
                  </div>
                  <strong>{stats.added}</strong>
                </div>
                <div className="exec-legend__row">
                  <span className="exec-dot exec-dot--indigo" />
                  <span className="exec-legend__name">Updated</span>
                  <div className="exec-bar-track">
                    <span className="exec-bar-fill exec-bar-fill--indigo" style={{ width: `${stats.updatedPct}%` }} />
                  </div>
                  <strong>{stats.updated}</strong>
                </div>
                <div className="exec-legend__row">
                  <span className="exec-dot exec-dot--rose" />
                  <span className="exec-legend__name">Deleted</span>
                  <div className="exec-bar-track">
                    <span className="exec-bar-fill exec-bar-fill--rose" style={{ width: `${stats.deletedPct}%` }} />
                  </div>
                  <strong>{stats.deleted}</strong>
                </div>

                <div className="exec-direction-strip">
                  <span>Figma &rarr; Code: <strong>{stats.f2c}</strong></span>
                  <span>Code &rarr; Figma: <strong>{stats.c2f}</strong></span>
                  <span>GitHub: <strong>{stats.f2g}</strong></span>
                </div>
              </div>
            </div>
          </section>

          {/* Chart B: Architecture & Domain Breakdown */}
          <section className="exec-card" aria-label="Portal Architecture Distribution">
            <div className="exec-card__head">
              <div>
                <h2>Portal Architecture Mix</h2>
                <p>Clean 3-bucket separation across {totalAssets} total pages.</p>
              </div>
              <span className="exec-badge">{uniqueSources.length} Figma Source{uniqueSources.length === 1 ? '' : 's'}</span>
            </div>

            <div className="exec-arch-bars">
              <div className="exec-arch-row">
                <div className="exec-arch-row__top">
                  <span>Component UI Pages (<code>component-ui/</code>)</span>
                  <strong>{totalComponents}</strong>
                </div>
                <div className="exec-bar-track exec-bar-track--lg">
                  <span
                    className="exec-bar-fill exec-bar-fill--indigo"
                    style={{ width: `${Math.round((totalComponents / maxBucket) * 100)}%` }}
                  />
                </div>
              </div>

              <div className="exec-arch-row">
                <div className="exec-arch-row__top">
                  <span>Figma Screen Pages (<code>screen-ui/</code>)</span>
                  <strong>{totalScreens}</strong>
                </div>
                <div className="exec-bar-track exec-bar-track--lg">
                  <span
                    className="exec-bar-fill exec-bar-fill--violet"
                    style={{ width: `${Math.round((totalScreens / maxBucket) * 100)}%` }}
                  />
                </div>
              </div>

              <div className="exec-arch-row">
                <div className="exec-arch-row__top">
                  <span>Core Portal Pages (<code>portal-pages/</code>)</span>
                  <strong>{totalPortalPages}</strong>
                </div>
                <div className="exec-bar-track exec-bar-track--lg">
                  <span
                    className="exec-bar-fill exec-bar-fill--emerald"
                    style={{ width: `${Math.round((totalPortalPages / maxBucket) * 100)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="exec-quick-links">
              {componentDocumentation.map((c) => (
                <a key={c.slug} href={`#${c.routeSlug}`} className="exec-quick-chip exec-quick-chip--comp">
                  {c.title}
                </a>
              ))}
              {syncedFigmaScreens.map((s) => (
                <a key={s.slug} href={`#${s.slug}`} className="exec-quick-chip exec-quick-chip--screen">
                  {s.name}
                </a>
              ))}
            </div>
          </section>
        </div>

        {/* 4. Sync Health & Workspace Summary Widget (No Timeline Clutter) */}
        <section className="exec-health-strip" aria-label="Sync Health and Latest Status">
          <div className="exec-health-item">
            <span className="exec-health-item__label">WebSocket Bridge</span>
            <strong className={isOnline ? 'is-online' : 'is-offline'}>
              {isOnline ? 'Connected (ws://localhost:3055)' : 'Disconnected'}
            </strong>
          </div>
          <div className="exec-health-item">
            <span className="exec-health-item__label">Isolated Figma Files</span>
            <strong>{uniqueSources.join(', ')}</strong>
          </div>
          <div className="exec-health-item">
            <span className="exec-health-item__label">Last Synced Target</span>
            <strong>
              {latestSync
                ? `${latestSync.slug || latestSync.componentName} · ${formatRelativeShort(latestSync.timestamp)}`
                : 'Up to date'}
            </strong>
          </div>
          <a href="#latest-updated-code" className="exec-btn exec-btn--ghost exec-health-cta">
            Inspect Code Diffs &rarr;
          </a>
        </section>

        {/* 5. 3-Column Pipeline Capabilities */}
        <div className="exec-pillars-grid">
          <article className="exec-pillar">
            <span className="exec-pillar__num exec-pillar__num--indigo">01</span>
            <div>
              <strong>Strict Component vs. Screen Routing</strong>
              <p>
                <code>COMPONENT</code> / <code>COMPONENT_SET</code> syncs to <code>src/components/</code>{' '}
                &amp; <code>component-ui/</code>; UI screens sync strictly to <code>screen-ui/</code>.
              </p>
            </div>
          </article>
          <article className="exec-pillar">
            <span className="exec-pillar__num exec-pillar__num--emerald">02</span>
            <div>
              <strong>Pre-Sync Diff &amp; &ldquo;Allow&rdquo; Gate</strong>
              <p>
                Every sync previews exact additions, edits, and deletions before writing files or
                modifying the Figma canvas.
              </p>
            </div>
          </article>
          <article className="exec-pillar">
            <span className="exec-pillar__num exec-pillar__num--violet">03</span>
            <div>
              <strong>Multi-File Workspace Isolation</strong>
              <p>
                State is tracked per <code>fileKey</code> so teammate Figma files sync cleanly
                without overwriting unrelated components.
              </p>
            </div>
          </article>
        </div>
      </section>
    </main>
  );
}

export default DashboardPage;
