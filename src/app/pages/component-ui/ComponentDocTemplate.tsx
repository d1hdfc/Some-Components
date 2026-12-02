import { createElement, useEffect, useRef, useState } from 'react';
import type { ComponentDocumentation } from '../../hooks/portalRegistry';
import {
  ComponentSourceInspector,
  getComponentChangelogStatus
} from './MarkdownView';
import './ComponentDocTemplate.scss';

const VARIANTS = ['primary', 'secondary', 'tertiary', 'outlined'] as const;
const SIZES = ['small', 'medium', 'large'] as const;

function rgbToHex(rgb: string): string {
  const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (!m) return rgb;
  if (m[4] !== undefined && Number(m[4]) === 0) return 'transparent';
  const h = (n: string) => Number(n).toString(16).padStart(2, '0').toUpperCase();
  return `#${h(m[1])}${h(m[2])}${h(m[3])}`;
}

function buildJsxSnippet(
  component: ComponentDocumentation,
  props: Record<string, unknown>
): string {
  const merged = { ...component.previewProps, ...props };
  const attrs = Object.entries(merged)
    .filter(([k, v]) => k !== 'children' && v !== false && v !== undefined)
    .map(([k, v]) => {
      if (typeof v === 'string') return `${k}="${v}"`;
      if (typeof v === 'boolean') return k;
      return `${k}={${JSON.stringify(v)}}`;
    });
  const open = `<${component.name}${attrs.length ? ` ${attrs.join(' ')}` : ''}`;
  const label = typeof component.previewChildren === 'string' ? component.previewChildren : '';
  return label ? `${open}>${label}</${component.name}>` : `${open} />`;
}

export function ComponentDocTemplate({
  component
}: {
  component: ComponentDocumentation;
}) {
  const [variant, setVariant] = useState<string>(String(component.previewProps.variant ?? 'primary'));
  const [size, setSize] = useState<string>(String(component.previewProps.size ?? 'medium'));
  const [disabled, setDisabled] = useState<boolean>(Boolean(component.previewProps.disabled ?? false));
  const [loading, setLoading] = useState<boolean>(Boolean(component.previewProps.loading ?? false));
  const [copiedJsx, setCopiedJsx] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const [computed, setComputed] = useState({
    height: '–',
    padding: '–',
    radius: '–',
    fontSize: '–',
    bg: '–',
    color: '–'
  });

  const liveProps = { ...component.previewProps, variant, size, disabled, loading };
  const jsxSnippet = buildJsxSnippet(component, { variant, size, disabled, loading });
  const changelog = getComponentChangelogStatus(component.slug);
  const sourceUrl = `https://github.com/d1hdfc/Some-Components/tree/main/src/components/${component.slug}`;

  useEffect(() => {
    const el = stageRef.current?.firstElementChild as HTMLElement | null;
    if (!el) return;
    const style = window.getComputedStyle(el);
    setComputed({
      height: `${Math.round(el.getBoundingClientRect().height)}px`,
      padding: style.padding,
      radius: style.borderRadius,
      fontSize: style.fontSize,
      bg: rgbToHex(style.backgroundColor),
      color: rgbToHex(style.color)
    });
  }, [variant, size, disabled, loading, component.slug]);

  const copyJsx = async () => {
    try {
      await navigator.clipboard.writeText(jsxSnippet);
      setCopiedJsx(true);
      window.setTimeout(() => setCopiedJsx(false), 1600);
    } catch { /* ignore */ }
  };

  return (
    <main className="docs-content comp-page" id={component.routeSlug}>
      <div className="docs-breadcrumbs">
        <a href="#dashboard">Dashboard</a>
        <span>/</span>
        <span>Components</span>
        <span>/</span>
        <strong>{component.title}</strong>
      </div>

      {/* Top Header */}
      <header className="comp-header">
        <div className="comp-header__left">
          <div className="comp-header__title-row">
            <h1>{component.title}</h1>
            <code className="comp-pill comp-pill--mono">src/components/{component.slug}/</code>
            <span className={`comp-pill ${changelog.hasChanges ? 'comp-pill--accent' : 'comp-pill--success'}`}>
              {changelog.hasChanges ? 'Synced Changes' : 'In Sync'}
            </span>
          </div>
          <p className="comp-header__sub">
            Reusable 5-file design system component (<code>.tsx</code>, <code>.types.ts</code>,{' '}
            <code>.scss</code>, <code>.dart</code>, <code>.md</code>) bound to semantic tokens.
          </p>
        </div>

        <div className="comp-header__links">
          <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="comp-link-btn">
            GitHub Source ↗
          </a>
          {component.figmaUrl && (
            <a href={component.figmaUrl} target="_blank" rel="noopener noreferrer" className="comp-link-btn comp-link-btn--primary">
              Open in Figma ↗
            </a>
          )}
        </div>
      </header>

      {/* SECTION 1: UI & Code Only */}
      <section className="comp-section" id="ui-and-code">
        <div className="comp-section__head">
          <span className="comp-section__num">01</span>
          <div>
            <h2>UI &amp; Code</h2>
            <p>Live rendered component preview alongside its 5-file multi-platform source bundle.</p>
          </div>
        </div>

        <div className="comp-ui-stage">
          <div className="comp-ui-stage__row">
            {VARIANTS.map((v) => (
              <div key={v} className="comp-ui-stage__cell">
                {createElement(
                  component.component,
                  { ...component.previewProps, variant: v, size: 'medium' },
                  component.previewChildren
                )}
                <span>{v}</span>
              </div>
            ))}
          </div>
        </div>

        <ComponentSourceInspector slug={component.slug} />
      </section>

      {/* SECTION 2: Try it out (Interactive Figma & Code Inspector) */}
      <section className="comp-section" id="playground">
        <div className="comp-section__head">
          <span className="comp-section__num">02</span>
          <div>
            <h2>Try it out (Interactive Figma &amp; Code Inspector)</h2>
            <p>Test props interactively and inspect live computed Figma layout &amp; token metrics.</p>
          </div>
        </div>

        <div className="comp-playground">
          <div className="comp-playground__controls">
            <label className="comp-field">
              <span>Variant</span>
              <select value={variant} onChange={(e) => setVariant(e.target.value)}>
                {VARIANTS.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </label>
            <label className="comp-field">
              <span>Size</span>
              <select value={size} onChange={(e) => setSize(e.target.value)}>
                {SIZES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="comp-check">
              <input type="checkbox" checked={disabled} onChange={(e) => setDisabled(e.target.checked)} />
              <span>Disabled</span>
            </label>
            <label className="comp-check">
              <input type="checkbox" checked={loading} onChange={(e) => setLoading(e.target.checked)} />
              <span>Loading</span>
            </label>
          </div>

          <div className="comp-playground__body">
            <div className="comp-playground__canvas" ref={stageRef}>
              {createElement(component.component, liveProps, component.previewChildren)}
            </div>

            <div className="comp-inspector-grid">
              <div className="comp-spec-tile"><span>Height</span><code>{computed.height}</code></div>
              <div className="comp-spec-tile"><span>Radius</span><code>{computed.radius}</code></div>
              <div className="comp-spec-tile"><span>Font Size</span><code>{computed.fontSize}</code></div>
              <div className="comp-spec-tile"><span>Padding</span><code>{computed.padding}</code></div>
              <div className="comp-spec-tile">
                <span>Fill</span>
                <code><i className="comp-swatch" style={{ background: computed.bg }} />{computed.bg}</code>
              </div>
              <div className="comp-spec-tile">
                <span>Text</span>
                <code><i className="comp-swatch" style={{ background: computed.color }} />{computed.color}</code>
              </div>
            </div>
          </div>

          <div className="comp-jsx-bar">
            <code>{jsxSnippet}</code>
            <button type="button" className="comp-copy-btn" onClick={copyJsx}>
              {copiedJsx ? 'Copied' : 'Copy JSX'}
            </button>
          </div>
        </div>
      </section>

      {/* SECTION 3: Figma Component Variant Matrix */}
      <section className="comp-section" id="figma-matrix">
        <div className="comp-section__head">
          <span className="comp-section__num">03</span>
          <div>
            <h2>Figma Component Variant Matrix</h2>
            <p>Structured matrix of {component.title} variants across sizes and states.</p>
          </div>
        </div>

        <div className="comp-matrix-wrap">
          <table className="comp-matrix-table">
            <thead>
              <tr>
                <th>Variant</th>
                {SIZES.map((s) => (
                  <th key={s}>{s.toUpperCase()}</th>
                ))}
                <th>DISABLED</th>
              </tr>
            </thead>
            <tbody>
              {VARIANTS.map((v) => (
                <tr key={v}>
                  <td className="comp-matrix-label">
                    <strong>{v}</strong>
                  </td>
                  {SIZES.map((s) => (
                    <td key={s}>
                      {createElement(
                        component.component,
                        { ...component.previewProps, variant: v, size: s },
                        component.previewChildren
                      )}
                    </td>
                  ))}
                  <td>
                    {createElement(
                      component.component,
                      { ...component.previewProps, variant: v, size: 'medium', disabled: true },
                      component.previewChildren
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

export default ComponentDocTemplate;
