import { useEffect, useRef, useState } from 'react';
import { Button as ButtonComponent } from '../../../../components';
import type {
  ButtonSize,
  ButtonState,
  ButtonVariant,
  ButtonVisualType
} from '../../../../components/button/button.types';
import {
  ComponentSourceInspector,
  getComponentChangelogStatus
} from '../MarkdownView';
import '../ComponentDocTemplate.scss';
import './ButtonPage.scss';

const VARIANTS: ButtonVariant[] = ['primary', 'secondary', 'tertiary', 'link'];
const SIZES: ButtonSize[] = ['large', 'medium', 'small', 'xsmall'];
const STATES: ButtonState[] = ['default', 'hover', 'pressed', 'focus', 'disabled'];
const VISUAL_TYPES: ButtonVisualType[] = ['default', 'icon', 'gradient', 'white'];

const BUTTON_SOURCE_URL = 'https://github.com/d1hdfc/Some-Components/tree/main/src/components/button';
const BUTTON_FIGMA_URL = 'https://www.figma.com/design/NhsXzdYzA1O9TPQlRL3wC4/Some-Components?node-id=2617-4609';

function rgbToHex(rgb: string): string {
  const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (!m) return rgb;
  if (m[4] !== undefined && Number(m[4]) === 0) return 'transparent';
  const h = (n: string) => Number(n).toString(16).padStart(2, '0').toUpperCase();
  return `#${h(m[1])}${h(m[2])}${h(m[3])}`;
}

export function ButtonPage() {
  const [variant, setVariant] = useState<ButtonVariant>('primary');
  const [size, setSize] = useState<ButtonSize>('large');
  const [state, setState] = useState<ButtonState>('default');
  const [visualType, setVisualType] = useState<ButtonVisualType>('default');
  const [label, setLabel] = useState('Button');
  const [leftIcon, setLeftIcon] = useState(false);
  const [rightIcon, setRightIcon] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fullWidth, setFullWidth] = useState(false);
  const [copiedJsx, setCopiedJsx] = useState(false);

  const [matrixState, setMatrixState] = useState<ButtonState>('default');
  const [matrixType, setMatrixType] = useState<ButtonVisualType>('default');

  const stageRef = useRef<HTMLDivElement>(null);
  const [computed, setComputed] = useState({
    height: '–',
    padding: '–',
    radius: '–',
    fontSize: '–',
    bg: '–',
    color: '–'
  });

  const changelog = getComponentChangelogStatus('button');
  const isDarkPlayground = visualType === 'white';
  const isDarkMatrix = matrixType === 'white';

  useEffect(() => {
    const btn = stageRef.current?.querySelector('button');
    if (!btn) return;
    const style = window.getComputedStyle(btn);
    setComputed({
      height: `${Math.round(btn.getBoundingClientRect().height)}px`,
      padding: style.padding,
      radius: style.borderRadius,
      fontSize: style.fontSize,
      bg: rgbToHex(style.backgroundColor),
      color: rgbToHex(style.color)
    });
  }, [variant, size, state, visualType, label, leftIcon, rightIcon, loading, fullWidth]);

  const jsxSnippet = [
    '<Button',
    `variant="${variant}"`,
    `size="${size}"`,
    state !== 'default' ? `state="${state}"` : '',
    visualType !== 'default' ? `buttonType="${visualType}"` : '',
    leftIcon ? 'leftIcon' : '',
    rightIcon ? 'rightIcon' : '',
    loading ? 'loading' : '',
    fullWidth ? 'fullWidth' : ''
  ]
    .filter(Boolean)
    .join(' ') + (visualType === 'icon' ? ' />' : `>${label}</Button>`);

  const copyJsx = async () => {
    try {
      await navigator.clipboard.writeText(jsxSnippet);
      setCopiedJsx(true);
      window.setTimeout(() => setCopiedJsx(false), 1600);
    } catch { /* ignore */ }
  };

  return (
    <main className="docs-content comp-page" id="button">
      <div className="docs-breadcrumbs">
        <a href="#dashboard">Dashboard</a>
        <span>/</span>
        <span>Form Controls</span>
        <span>/</span>
        <strong>Button</strong>
      </div>

      {/* Top Header */}
      <header className="comp-header">
        <div className="comp-header__left">
          <div className="comp-header__title-row">
            <h1>Button</h1>
            <code className="comp-pill comp-pill--mono">src/components/button/</code>
            <span className={`comp-pill ${changelog.hasChanges ? 'comp-pill--accent' : 'comp-pill--success'}`}>
              {changelog.hasChanges ? 'Synced Changes' : 'In Sync'}
            </span>
          </div>
          <p className="comp-header__sub">
            Token-bound action button synced bi-directionally with Figma (<code>4 variants</code> ·{' '}
            <code>4 sizes</code> · <code>5 states</code> · <code>4 visual types</code>).
          </p>
        </div>

        <div className="comp-header__links">
          <a href={BUTTON_SOURCE_URL} target="_blank" rel="noopener noreferrer" className="comp-link-btn">
            GitHub Source ↗
          </a>
          <a href={BUTTON_FIGMA_URL} target="_blank" rel="noopener noreferrer" className="comp-link-btn comp-link-btn--primary">
            Open in Figma ↗
          </a>
        </div>
      </header>

      {/* SECTION 1: UI & Code Only */}
      <section className="comp-section" id="ui-and-code">
        <div className="comp-section__head">
          <span className="comp-section__num">01</span>
          <div>
            <h2>UI &amp; Code</h2>
            <p>Live Button variants paired directly with the 5-file component bundle.</p>
          </div>
        </div>

        <div className="comp-ui-stage">
          <div className="comp-ui-stage__row">
            {VARIANTS.map((v) => (
              <div key={v} className="comp-ui-stage__cell">
                <ButtonComponent variant={v} size="medium">
                  {v.charAt(0).toUpperCase() + v.slice(1)}
                </ButtonComponent>
                <span>{v}</span>
              </div>
            ))}
            <div className="comp-ui-stage__cell">
              <ButtonComponent variant="primary" size="medium" buttonType="gradient">
                Gradient
              </ButtonComponent>
              <span>gradient</span>
            </div>
            <div className="comp-ui-stage__cell">
              <ButtonComponent variant="primary" size="medium" buttonType="icon" leftIcon aria-label="Icon button" />
              <span>icon</span>
            </div>
          </div>
        </div>

        <ComponentSourceInspector slug="button" />
      </section>

      {/* SECTION 2: Try it out (Interactive Figma & Code Inspector) */}
      <section className="comp-section" id="playground">
        <div className="comp-section__head">
          <span className="comp-section__num">02</span>
          <div>
            <h2>Try it out (Interactive Figma &amp; Code Inspector)</h2>
            <p>Customize every Figma variant property and inspect live computed token metrics.</p>
          </div>
        </div>

        <div className="comp-playground">
          <div className="comp-playground__controls">
            <label className="comp-field">
              <span>Variant</span>
              <select value={variant} onChange={(e) => setVariant(e.target.value as ButtonVariant)}>
                {VARIANTS.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
            <label className="comp-field">
              <span>Size</span>
              <select value={size} onChange={(e) => setSize(e.target.value as ButtonSize)}>
                {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="comp-field">
              <span>State</span>
              <select value={state} onChange={(e) => setState(e.target.value as ButtonState)}>
                {STATES.map((st) => <option key={st} value={st}>{st}</option>)}
              </select>
            </label>
            <label className="comp-field">
              <span>Type</span>
              <select value={visualType} onChange={(e) => setVisualType(e.target.value as ButtonVisualType)}>
                {VISUAL_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="comp-field">
              <span>Label</span>
              <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} />
            </label>
            <label className="comp-check">
              <input type="checkbox" checked={leftIcon} onChange={(e) => setLeftIcon(e.target.checked)} />
              <span>Left Icon</span>
            </label>
            <label className="comp-check">
              <input type="checkbox" checked={rightIcon} onChange={(e) => setRightIcon(e.target.checked)} />
              <span>Right Icon</span>
            </label>
            <label className="comp-check">
              <input type="checkbox" checked={loading} onChange={(e) => setLoading(e.target.checked)} />
              <span>Loading</span>
            </label>
            <label className="comp-check">
              <input type="checkbox" checked={fullWidth} onChange={(e) => setFullWidth(e.target.checked)} />
              <span>Full Width</span>
            </label>
          </div>

          <div className="comp-playground__body">
            <div
              className={`comp-playground__canvas${isDarkPlayground ? ' comp-playground__canvas--dark' : ''}`}
              ref={stageRef}
            >
              <ButtonComponent
                variant={variant}
                size={size}
                state={state}
                buttonType={visualType}
                leftIcon={leftIcon}
                rightIcon={rightIcon}
                loading={loading}
                fullWidth={fullWidth}
              >
                {label}
              </ButtonComponent>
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
            <p>Complete visual matrix of Variant &times; Size combinations across States and Types.</p>
          </div>
        </div>

        <div className="comp-matrix-toolbar">
          <div className="comp-seg-group" role="group" aria-label="Matrix visual type">
            {VISUAL_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                className={matrixType === t ? 'is-active' : ''}
                onClick={() => setMatrixType(t)}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="comp-seg-group" role="group" aria-label="Matrix state">
            {STATES.map((st) => (
              <button
                key={st}
                type="button"
                className={matrixState === st ? 'is-active' : ''}
                onClick={() => setMatrixState(st)}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className={`comp-matrix-wrap${isDarkMatrix ? ' comp-matrix-wrap--dark' : ''}`}>
          <table className="comp-matrix-table">
            <thead>
              <tr>
                <th>Variant</th>
                {SIZES.map((s) => (
                  <th key={s}>{s.toUpperCase()}</th>
                ))}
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
                      <ButtonComponent
                        variant={v}
                        size={s}
                        state={matrixState}
                        buttonType={matrixType}
                        leftIcon={matrixType === 'icon'}
                      >
                        Button
                      </ButtonComponent>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

export default ButtonPage;
