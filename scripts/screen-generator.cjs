'use strict';

/**
 * screen-generator.cjs — Generates dedicated UI Screen pages strictly inside src/app/pages/screen-ui/<ScreenName>Page/
 * (NEVER inside src/components/ or src/app/pages/component-ui/).
 *
 * For every Figma UI Screen (kind: "screen", e.g., Login 360x760 inside "login page"), produces:
 *   - <ScreenName>Screen.tsx  (Pure, interactive, typed React TSX screen component)
 *   - <ScreenName>Page.tsx    (Route-isolated portal page wrapping ScreenPageTemplate + 4-tab Code Inspector)
 *   - <ScreenName>Page.ts     (Barrel export)
 *   - <ScreenName>Page.scss   (Token-bound SCSS referencing src/tokens/variables/ + Light/Dark mode)
 *   - <ScreenName>Page.html   (Clean semantic HTML5 markup matching the screen UI)
 *   - <ScreenName>Page.dart   (Clean Flutter StatefulWidget screen code matching the layout)
 */

const fs = require('node:fs');
const path = require('node:path');
const codeGenerator = require('./code-generator.cjs');
const { hashString, readJsonSafe, writeJsonSafe, writeFileIfChanged } = require('./sync-utils.cjs');

const getScreenPagesDir = () => path.join(process.cwd(), 'src', 'app', 'pages', 'screen-ui');
const getSyncedScreensFile = () => path.join(process.cwd(), 'src', 'figma', 'syncedScreens.json');

function loadSyncedScreens() {
  const parsed = readJsonSafe(getSyncedScreensFile(), {});
  return {
    lastUpdated: parsed?.lastUpdated || new Date().toISOString(),
    screens: Array.isArray(parsed?.screens) ? parsed.screens : []
  };
}

function saveSyncedScreens(data) {
  writeJsonSafe(getSyncedScreensFile(), {
    lastUpdated: new Date().toISOString(),
    screens: Array.isArray(data?.screens) ? data.screens : []
  });
}

function upsertSyncedScreen(screenMeta) {
  if (!screenMeta || !screenMeta.slug) return loadSyncedScreens();
  const data = loadSyncedScreens();
  const idx = data.screens.findIndex((s) => s.slug === screenMeta.slug);
  const cleanMeta = {
    id: screenMeta.id,
    kind: 'screen',
    slug: screenMeta.slug,
    name: screenMeta.name,
    pageName: screenMeta.pageName,
    figmaPageName: screenMeta.figmaPageName || screenMeta.pageName || 'Page 1',
    fileKey: screenMeta.fileKey,
    rawFileKey: screenMeta.rawFileKey || null,
    fileName: screenMeta.fileName || 'Figma File',
    fileSlug: screenMeta.fileSlug || codeGenerator.toKebabCase(screenMeta.fileName || 'figma-file'),
    width: Math.round(screenMeta.width || 360),
    height: Math.round(screenMeta.height || 760),
    hash: screenMeta.hash || '',
    updatedAt: screenMeta.updatedAt || new Date().toISOString()
  };
  if (idx >= 0) {
    data.screens[idx] = { ...data.screens[idx], ...cleanMeta };
  } else {
    data.screens.push(cleanMeta);
  }
  data.screens.sort((a, b) => String(a.name || a.slug).localeCompare(String(b.name || b.slug)));
  saveSyncedScreens(data);
  return data;
}

function removeSyncedScreen(slug) {
  if (!slug) return false;
  const data = loadSyncedScreens();
  const existing = data.screens.find((s) => s.slug === slug);
  const next = data.screens.filter((s) => s.slug !== slug);
  if (next.length !== data.screens.length) {
    saveSyncedScreens({ screens: next });
  }
  const pageName = existing?.pageName || `${codeGenerator.toPascalCase(slug)}Page`;
  const pageDir = path.join(getScreenPagesDir(), pageName);
  if (fs.existsSync(pageDir)) {
    fs.rmSync(pageDir, { recursive: true, force: true });
    console.log(`[ScreenGenerator] DELETED: src/app/pages/screen-ui/${pageName}`);
    return true;
  }
  return next.length !== data.screens.length;
}

function escapeJsStr(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r?\n/g, ' ')
    .trim();
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function collectTextNodesFromTree(node, out = []) {
  if (!node) return out;
  if (node.type === 'TEXT' && node.characters && String(node.characters).trim()) {
    out.push({
      text: String(node.characters).replace(/\s+/g, ' ').trim(),
      name: String(node.name || ''),
      fontSize: node.fontSize || 14,
      fontWeight: node.fontWeight || 400,
      color: node.textColor?.hex || null,
      y: node.y || 0
    });
  }
  if (Array.isArray(node.children)) {
    for (const c of node.children) collectTextNodesFromTree(c, out);
  }
  return out;
}

function isDarkOrBrandFill(hex) {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#') || hex.length < 7) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  // White / near-white / very light grey is NOT a primary fill
  return luma < 210;
}

function isBlueOrLinkColor(hex) {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#') || hex.length < 7) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return b > 140 && b > r + 35;
}

/**
 * Parse a Figma screen's recursive node tree into a rich, structured UI blueprint
 * (status bar, brand header, welcome/heading, inputs, checkbox/link row, buttons, cards, footer).
 */
function parseScreenBlueprint(screen) {
  const screenName = String(screen?.name || 'Screen').trim();
  const slug = screen?.slug || codeGenerator.toKebabCase(screenName);
  const isLoginScreen = /log\s*in|sign\s*in|auth/i.test(`${screenName} ${screen?.figmaPageName || screen?.pageName || ''}`);

  const blueprint = {
    statusBarTime: '12:30',
    hasStatusBar: (screen?.width || 360) <= 480,
    brandTitle: 'HDFC Bank',
    brandSubtitle: 'NetBanking',
    heading: '',
    subheading: '',
    inputs: [],
    checkboxLabel: '',
    forgotLinkText: '',
    buttons: [],
    links: [],
    cards: [],
    footerNote: ''
  };

  const tree = screen?.tree;
  const seenTexts = new Set();

  if (tree && Array.isArray(tree.children) && tree.children.length > 0) {
    const walkNode = (node) => {
      if (!node) return;
      const lowerName = String(node.name || '').toLowerCase();
      const texts = collectTextNodesFromTree(node);
      const joinedText = texts.map((t) => t.text).join(' ').trim();

      // 1. Status bar detection
      if (
        /status[\s-_]*bar|system[\s-_]*bar|top[\s-_]*bar/i.test(lowerName) ||
        (texts.length > 0 && /^\d{1,2}:\d{2}(\s?[AP]M)?$/i.test(texts[0].text) && (node.height || 0) <= 56)
      ) {
        const timeMatch = texts.find((t) => /^\d{1,2}:\d{2}/.test(t.text));
        if (timeMatch) blueprint.statusBarTime = timeMatch.text;
        blueprint.hasStatusBar = true;
        texts.forEach((t) => seenTexts.add(t.text));
        return;
      }

      // 2. Button detection
      const looksLikeButtonName = /\b(btn|button|cta|submit|login|log in|sign in|continue|mpin|next|confirm|pay)\b/i.test(lowerName);
      const looksLikeButtonContainer =
        (node.type === 'INSTANCE' || node.type === 'FRAME') &&
        texts.length >= 1 &&
        texts.length <= 2 &&
        (node.height || 0) >= 34 &&
        (node.height || 0) <= 68 &&
        (looksLikeButtonName || (isDarkOrBrandFill(node.backgroundColor?.hex) && (node.cornerRadius || 0) >= 4));

      if (looksLikeButtonContainer && joinedText && !/input|field|password|customer|email|phone|search|checkbox|remember/i.test(lowerName)) {
        const label = texts[0].text;
        if (label.length <= 42 && !blueprint.buttons.some((b) => b.label.toLowerCase() === label.toLowerCase())) {
          const isPrimary =
            isDarkOrBrandFill(node.backgroundColor?.hex) ||
            /primary/i.test(lowerName) ||
            (blueprint.buttons.length === 0 && !/secondary|outline|ghost|mpin|cancel|back/i.test(`${lowerName} ${label}`));
          blueprint.buttons.push({
            label,
            variant: isPrimary ? 'primary' : 'secondary'
          });
          texts.forEach((t) => seenTexts.add(t.text));
          return;
        }
      }

      // 3. Input field detection
      const looksLikeInput =
        /\b(input|field|textfield|text field|text-field|customer\s*id|user\s*id|password|passcode|email|phone|mobile|mpin|otp|search)\b/i.test(lowerName) &&
        (node.type === 'INSTANCE' || node.type === 'FRAME');

      if (looksLikeInput && texts.length >= 1 && texts.length <= 4) {
        const rawLabel = texts[0].text;
        const rawPlaceholder = texts[1]?.text || `Enter ${rawLabel}`;
        const combined = `${lowerName} ${rawLabel} ${rawPlaceholder}`.toLowerCase();
        const inputType = /password|passcode|pin|secret/.test(combined)
          ? 'password'
          : /email/.test(combined)
            ? 'email'
            : /phone|mobile/.test(combined)
              ? 'tel'
              : 'text';
        const id = codeGenerator.toKebabCase(rawLabel || lowerName);
        if (!blueprint.inputs.some((i) => i.id === id)) {
          blueprint.inputs.push({
            id,
            label: rawLabel.length <= 40 ? rawLabel : (inputType === 'password' ? 'Password' : 'Input'),
            placeholder: rawPlaceholder,
            inputType
          });
          texts.forEach((t) => seenTexts.add(t.text));
          return;
        }
      }

      // 4. Checkbox / Remember me detection
      if (/\b(checkbox|remember|keep me|agree|terms|toggle|switch)\b/i.test(lowerName) || /\bremember\s*me\b/i.test(joinedText)) {
        const cbText = texts.find((t) => !/forgot/i.test(t.text))?.text || 'Remember me';
        if (!blueprint.checkboxLabel) blueprint.checkboxLabel = cbText;
        const forgotInRow = texts.find((t) => /forgot|reset|trouble/i.test(t.text));
        if (forgotInRow && !blueprint.forgotLinkText) blueprint.forgotLinkText = forgotInRow.text;
        texts.forEach((t) => seenTexts.add(t.text));
        return;
      }

      // 5. Text node direct classification
      if (node.type === 'TEXT' && node.characters) {
        const txt = String(node.characters).replace(/\s+/g, ' ').trim();
        if (!txt || seenTexts.has(txt)) return;

        if (/^\d{1,2}:\d{2}(\s?[AP]M)?$/i.test(txt)) {
          blueprint.statusBarTime = txt;
          seenTexts.add(txt);
          return;
        }
        if (/forgot|reset password|need help|trouble logging/i.test(txt) && txt.length <= 48) {
          if (!blueprint.forgotLinkText) blueprint.forgotLinkText = txt;
          seenTexts.add(txt);
          return;
        }
        if (/secured|copyright|©|terms|privacy|protected|256-bit|hdfc bank ltd/i.test(txt)) {
          blueprint.footerNote = blueprint.footerNote ? `${blueprint.footerNote} · ${txt}` : txt;
          seenTexts.add(txt);
          return;
        }
        if (/\bhdfc\b/i.test(txt) && txt.length <= 32) {
          blueprint.brandTitle = txt;
          seenTexts.add(txt);
          return;
        }
        if ((node.fontSize >= 18 || node.fontWeight >= 600) && !blueprint.heading && txt.length <= 64) {
          blueprint.heading = txt;
          seenTexts.add(txt);
          return;
        }
        if (blueprint.heading && !blueprint.subheading && txt.length >= 12 && txt.length <= 120 && !isBlueOrLinkColor(node.textColor?.hex)) {
          blueprint.subheading = txt;
          seenTexts.add(txt);
          return;
        }
        if (isBlueOrLinkColor(node.textColor?.hex) && txt.length <= 40) {
          blueprint.links.push(txt);
          seenTexts.add(txt);
          return;
        }
        if (txt.length >= 4 && txt.length <= 140) {
          blueprint.cards.push({ title: txt, subtitle: '' });
          seenTexts.add(txt);
        }
        return;
      }

      // Recurse into child containers
      if (Array.isArray(node.children)) {
        for (const child of node.children) {
          walkNode(child);
        }
      }
    };

    for (const child of tree.children) {
      walkNode(child);
    }
  }

  // Enrich Login-style screens cleanly if Figma tree had minimal/partial labels
  if (isLoginScreen) {
    if (!blueprint.heading) blueprint.heading = 'Welcome back';
    if (!blueprint.subheading) blueprint.subheading = 'Sign in with your Customer ID and Password to continue.';
    if (blueprint.inputs.length === 0) {
      blueprint.inputs = [
        { id: 'customer-id', label: 'Customer ID', placeholder: 'Enter your Customer ID', inputType: 'text' },
        { id: 'password', label: 'Password', placeholder: 'Enter your password', inputType: 'password' }
      ];
    }
    if (!blueprint.checkboxLabel) blueprint.checkboxLabel = 'Remember me';
    if (!blueprint.forgotLinkText) blueprint.forgotLinkText = 'Forgot password?';
    if (blueprint.buttons.length === 0) {
      blueprint.buttons = [
        { label: 'Log in', variant: 'primary' },
        { label: 'Log in with MPIN', variant: 'secondary' }
      ];
    }
    if (!blueprint.footerNote) {
      blueprint.footerNote = 'Protected by 256-bit bank-grade encryption · HDFC Bank';
    }
  } else {
    if (!blueprint.heading) blueprint.heading = screenName;
    if (!blueprint.subheading) {
      blueprint.subheading = `Synced live from Figma (${screen?.fileName || 'Figma'} / ${screen?.figmaPageName || screen?.pageName || 'Page'})`;
    }
    if (blueprint.cards.length === 0 && Array.isArray(screen?.textSnippets) && screen.textSnippets.length > 0) {
      for (const snip of screen.textSnippets.slice(0, 6)) {
        if (!seenTexts.has(snip) && snip !== blueprint.statusBarTime && snip !== blueprint.heading) {
          blueprint.cards.push({ title: snip, subtitle: '' });
        }
      }
    }
    if (blueprint.buttons.length === 0) {
      blueprint.buttons.push({ label: 'Continue', variant: 'primary' });
    }
    if (!blueprint.footerNote) {
      blueprint.footerNote = `${screen?.fileName || 'HDFC Design System'} · ${screenName}`;
    }
  }

  return blueprint;
}

/**
 * 1. Generate clean standalone React TSX Screen component (<ScreenName>Screen.tsx)
 */
function generateScreenTsx(pascalName, kebabSlug, screen, bp) {
  const cls = `screen-${kebabSlug}`;
  const stateDecls = bp.inputs
    .map((inp) => {
      const varName = codeGenerator.toPascalCase(inp.id);
      const camel = varName.charAt(0).toLowerCase() + varName.slice(1);
      return `  const [${camel}, set${varName}] = useState('');`;
    })
    .join('\n');

  const hasPassword = bp.inputs.some((i) => i.inputType === 'password');
  const hasCheckbox = Boolean(bp.checkboxLabel);

  const inputsJsx = bp.inputs
    .map((inp) => {
      const varName = codeGenerator.toPascalCase(inp.id);
      const camel = varName.charAt(0).toLowerCase() + varName.slice(1);
      const isPwd = inp.inputType === 'password';
      return `          <div className="${cls}__field">
            <label htmlFor="${kebabSlug}-${inp.id}" className="${cls}__label">
              ${escapeHtml(inp.label)}
            </label>
            <div className="${cls}__input-wrap">
              <input
                id="${kebabSlug}-${inp.id}"
                type={${isPwd ? `showPassword ? 'text' : 'password'` : `'${inp.inputType}'`}}
                className="${cls}__input"
                placeholder="${escapeHtml(inp.placeholder)}"
                value={${camel}}
                onChange={(e) => set${varName}(e.target.value)}
                autoComplete="${isPwd ? 'current-password' : 'username'}"
              />${isPwd ? `
              <button
                type="button"
                className="${cls}__eye-btn"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>` : ''}
            </div>
          </div>`;
    })
    .join('\n\n');

  const optionsRowJsx = (hasCheckbox || bp.forgotLinkText)
    ? `
          <div className="${cls}__options-row">
            ${hasCheckbox ? `<label className="${cls}__checkbox">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              <span>${escapeHtml(bp.checkboxLabel)}</span>
            </label>` : '<span />'}
            ${bp.forgotLinkText ? `<button
              type="button"
              className="${cls}__link-btn"
              onClick={() => setStatusNotice('${escapeJsStr(bp.forgotLinkText)} flow triggered')}
            >
              ${escapeHtml(bp.forgotLinkText)}
            </button>` : ''}
          </div>`
    : '';

  const cardsJsx = bp.cards.length > 0 && bp.inputs.length === 0
    ? `
        <div className="${cls}__cards">
          ${bp.cards.slice(0, 6).map((c) => `<div className="${cls}__info-card">
            <strong>${escapeHtml(c.title)}</strong>${c.subtitle ? `\n            <p>${escapeHtml(c.subtitle)}</p>` : ''}
          </div>`).join('\n          ')}
        </div>`
    : '';

  const buttonsJsx = bp.buttons
    .map((btn, idx) => {
      const isSubmit = idx === 0 && bp.inputs.length > 0;
      const mod = btn.variant === 'primary' ? `${cls}__btn--primary` : `${cls}__btn--secondary`;
      return `            <button
              type="${isSubmit ? 'submit' : 'button'}"
              className="${cls}__btn ${mod}"${isSubmit ? '' : `\n              onClick={() => setStatusNotice('${escapeJsStr(btn.label)} selected')}`}
            >
              ${escapeHtml(btn.label)}
            </button>`;
    })
    .join('\n');

  return `// Generated from Figma Screen "${escapeJsStr(screen.name)}" (${screen.width}×${screen.height})
import React, { useState } from 'react';
import './${pascalName}Page.scss';

export interface ${pascalName}ScreenProps {
  onAction?: (actionLabel: string) => void;
}

export const ${pascalName}Screen: React.FC<${pascalName}ScreenProps> = ({ onAction }) => {
${stateDecls}${hasPassword ? `\n  const [showPassword, setShowPassword] = useState(false);` : ''}${hasCheckbox ? `\n  const [rememberMe, setRememberMe] = useState(true);` : ''}
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const label = '${escapeJsStr(bp.buttons[0]?.label || 'Submit')}';
    setStatusNotice(\`\${label} submitted successfully\`);
    onAction?.(label);
  };

  return (
    <div className="${cls}">
      ${bp.hasStatusBar ? `<div className="${cls}__status-bar" aria-hidden="true">
        <span className="${cls}__status-time">${escapeHtml(bp.statusBarTime)}</span>
        <span className="${cls}__status-icons">
          <span>5G</span>
          <span>100%</span>
        </span>
      </div>` : ''}

      <header className="${cls}__header">
        <div className="${cls}__brand">
          <span className="${cls}__brand-mark" aria-hidden="true">H</span>
          <div className="${cls}__brand-copy">
            <strong>${escapeHtml(bp.brandTitle)}</strong>
            <span>${escapeHtml(bp.brandSubtitle)}</span>
          </div>
        </div>
        <span className="${cls}__secure-badge">Secure</span>
      </header>

      <div className="${cls}__body">
        <div className="${cls}__hero">
          <h2 className="${cls}__title">${escapeHtml(bp.heading)}</h2>
          <p className="${cls}__subtitle">${escapeHtml(bp.subheading)}</p>
        </div>
${cardsJsx}
        <form className="${cls}__form" onSubmit={handleSubmit}>
${inputsJsx}${optionsRowJsx}

          {statusNotice && (
            <div className="${cls}__notice" role="status">
              {statusNotice}
            </div>
          )}

          <div className="${cls}__actions">
${buttonsJsx}
          </div>
        </form>
      </div>

      <footer className="${cls}__footer">
        <p>${escapeHtml(bp.footerNote)}</p>
      </footer>
    </div>
  );
};

export default ${pascalName}Screen;
`;
}

/**
 * 2. Generate token-bound SCSS (<ScreenName>Page.scss) with Light & Dark mode support
 */
function generateScreenScss(kebabSlug) {
  const cls = `screen-${kebabSlug}`;
  return `// Generated from Figma Screen by scripts/screen-generator.cjs
// Bound to semantic tokens in src/tokens/variables/ with safe fallbacks.

.${cls} {
  display: flex;
  flex-direction: column;
  min-height: 100%;
  width: 100%;
  background: var(--surface-root-light, #ffffff);
  color: var(--text-strong, #0f172a);
  font-family: var(--font-family-inter, 'Inter', system-ui, -apple-system, sans-serif);
  box-sizing: border-box;

  &__status-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--layout-spacing-sm, 8px) var(--layout-spacing-xl, 20px);
    font-size: var(--font-size-paragraph-xsm, 12px);
    font-weight: var(--font-weight-600, 600);
    color: var(--text-strong, #0f172a);
  }

  &__status-icons {
    display: inline-flex;
    align-items: center;
    gap: var(--layout-spacing-sm, 8px);
    font-size: var(--font-size-paragraph-2xs, 11px);
    color: var(--text-moderate, #475569);
  }

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--layout-spacing-md, 12px) var(--layout-spacing-xl, 20px);
    border-bottom: var(--layout-border-xs, 1px) solid var(--border-default, #e2e8f0);
  }

  &__brand {
    display: flex;
    align-items: center;
    gap: var(--layout-spacing-md, 10px);
  }

  &__brand-mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--layout-size-3xl, 32px);
    height: var(--layout-size-3xl, 32px);
    border-radius: var(--layout-radius-sm, 8px);
    background: var(--surface-primary-base, #1c3fca);
    color: var(--text-static, #ffffff);
    font-weight: var(--font-weight-700, 700);
    font-size: var(--font-size-paragraph-md, 15px);
  }

  &__brand-copy {
    display: flex;
    flex-direction: column;
    line-height: 1.2;

    strong {
      font-size: var(--font-size-paragraph-sm, 14px);
      font-weight: var(--font-weight-700, 700);
      color: var(--text-strong, #0f172a);
    }

    span {
      font-size: var(--font-size-paragraph-2xs, 11px);
      color: var(--text-subtle, #64748b);
    }
  }

  &__secure-badge {
    padding: var(--layout-spacing-2xs, 2px) var(--layout-spacing-sm, 8px);
    border-radius: var(--layout-radius-full, 999px);
    background: var(--feedback-background-color-success-subtle, #ecfdf5);
    color: var(--icon-success-default, #059669);
    font-size: var(--font-size-paragraph-2xs, 11px);
    font-weight: var(--font-weight-600, 600);
  }

  &__body {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--layout-spacing-xl, 20px);
    padding: var(--layout-spacing-2xl, 24px) var(--layout-spacing-xl, 20px);
  }

  &__hero {
    display: flex;
    flex-direction: column;
    gap: var(--layout-spacing-xs, 6px);
  }

  &__title {
    margin: 0;
    font-size: var(--font-size-heading-h4, 22px);
    font-weight: var(--font-weight-700, 700);
    letter-spacing: -0.02em;
    color: var(--text-strong, #0f172a);
  }

  &__subtitle {
    margin: 0;
    font-size: var(--font-size-paragraph-sm, 13px);
    line-height: 1.5;
    color: var(--text-moderate, #475569);
  }

  &__cards {
    display: flex;
    flex-direction: column;
    gap: var(--layout-spacing-md, 10px);
  }

  &__info-card {
    padding: var(--layout-spacing-md, 12px) var(--layout-spacing-lg, 14px);
    border-radius: var(--layout-radius-md, 10px);
    background: var(--cards-neutral-moderate, #f8fafc);
    border: var(--layout-border-xs, 1px) solid var(--border-default, #e2e8f0);
    font-size: var(--font-size-paragraph-sm, 13px);

    strong {
      display: block;
      color: var(--text-strong, #0f172a);
    }

    p {
      margin: var(--layout-spacing-xs, 4px) 0 0;
      color: var(--text-moderate, #475569);
    }
  }

  &__form {
    display: flex;
    flex-direction: column;
    gap: var(--layout-spacing-lg, 16px);
  }

  &__field {
    display: flex;
    flex-direction: column;
    gap: var(--layout-spacing-xs, 6px);
  }

  &__label {
    font-size: var(--font-size-paragraph-xsm, 12.5px);
    font-weight: var(--font-weight-600, 600);
    color: var(--text-strong, #0f172a);
  }

  &__input-wrap {
    position: relative;
    display: flex;
    align-items: center;
  }

  &__input {
    width: 100%;
    height: var(--button-size-medium-height, 44px);
    padding: var(--global-scale-0, 0px) var(--layout-spacing-md, 12px);
    border: var(--layout-border-xs, 1px) solid var(--border-default, #cbd5e1);
    border-radius: var(--layout-radius-sm, 8px);
    background: var(--surface-root-light, #ffffff);
    color: var(--text-strong, #0f172a);
    font-family: inherit;
    font-size: var(--font-size-paragraph-sm, 14px);
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
    box-sizing: border-box;

    &::placeholder {
      color: var(--text-subtle, #94a3b8);
    }

    &:focus {
      outline: none;
      border-color: var(--surface-primary-base, #1c3fca);
      box-shadow: 0 0 0 3px var(--surface-primary-alpha-base, rgba(28, 63, 202, 0.14));
    }
  }

  &__eye-btn {
    position: absolute;
    right: var(--layout-spacing-md, 10px);
    border: none;
    background: transparent;
    color: var(--color-interactive-primary, #1c3fca);
    font-size: var(--font-size-paragraph-xsm, 12px);
    font-weight: var(--font-weight-600, 600);
    cursor: pointer;
  }

  &__options-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--layout-spacing-sm, 8px);
    flex-wrap: wrap;
  }

  &__checkbox {
    display: inline-flex;
    align-items: center;
    gap: var(--layout-spacing-sm, 8px);
    font-size: var(--font-size-paragraph-xsm, 12.5px);
    color: var(--text-moderate, #475569);
    cursor: pointer;

    input {
      accent-color: var(--surface-primary-base, #1c3fca);
      width: 15px;
      height: 15px;
    }
  }

  &__link-btn {
    border: none;
    background: transparent;
    padding: 0;
    color: var(--color-interactive-primary, #1c3fca);
    font-size: var(--font-size-paragraph-xsm, 12.5px);
    font-weight: var(--font-weight-600, 600);
    cursor: pointer;

    &:hover {
      text-decoration: underline;
    }
  }

  &__notice {
    padding: var(--layout-spacing-sm, 8px) var(--layout-spacing-md, 12px);
    border-radius: var(--layout-radius-sm, 8px);
    background: var(--feedback-background-color-primary-subtle, #eff6ff);
    color: var(--text-primary-strong, #1d4ed8);
    font-size: var(--font-size-paragraph-xsm, 12px);
    font-weight: var(--font-weight-600, 600);
  }

  &__actions {
    display: flex;
    flex-direction: column;
    gap: var(--layout-spacing-md, 10px);
    margin-top: var(--layout-spacing-xs, 4px);
  }

  &__btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: var(--button-size-medium-height, 44px);
    padding: var(--global-scale-0, 0px) var(--layout-spacing-lg, 16px);
    border-radius: var(--button-size-medium-radius, var(--layout-radius-sm, 8px));
    font-family: inherit;
    font-size: var(--font-size-paragraph-sm, 14px);
    font-weight: var(--font-weight-600, 600);
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;

    &--primary {
      background: var(--button-primary-background-color-default, var(--surface-primary-base, #1c3fca));
      color: var(--button-primary-foreground-color-static, var(--text-static, #ffffff));
      border: var(--layout-border-xs, 1px) solid transparent;

      &:hover {
        background: var(--button-primary-background-color-hover, var(--surface-primary-dark, #112266));
      }
    }

    &--secondary {
      background: var(--button-secondary-background-color-default, var(--surface-root-light, #ffffff));
      color: var(--button-secondary-foreground-color-default, var(--color-interactive-primary, #1c3fca));
      border: var(--layout-border-xs, 1px) solid var(--button-secondary-border-color-default, var(--border-default, #cbd5e1));

      &:hover {
        background: var(--button-secondary-background-color-hover, var(--cards-neutral-moderate, #f8fafc));
      }
    }
  }

  &__footer {
    padding: var(--layout-spacing-lg, 16px) var(--layout-spacing-xl, 20px);
    border-top: var(--layout-border-xs, 1px) solid var(--border-default, #e2e8f0);
    text-align: center;

    p {
      margin: 0;
      font-size: var(--font-size-paragraph-2xs, 11px);
      color: var(--text-subtle, #64748b);
      line-height: 1.45;
    }
  }
}

[data-theme='dark'] .${cls} {
  background: var(--portal-surface-elevated, #111827);
  color: var(--portal-text, #f8fafc);

  &__status-bar,
  &__brand-copy strong,
  &__title,
  &__label {
    color: var(--portal-text, #f8fafc);
  }

  &__header,
  &__footer {
    border-color: var(--portal-border, #263147);
  }

  &__subtitle,
  &__checkbox,
  &__footer p,
  &__brand-copy span {
    color: var(--portal-text-secondary, #94a3b8);
  }

  &__input,
  &__info-card {
    background: var(--portal-surface, #0f172a);
    border-color: var(--portal-border, #334155);
    color: var(--portal-text, #f8fafc);
  }

  &__btn--secondary {
    background: var(--portal-surface, #0f172a);
    color: var(--portal-text, #f8fafc);
    border-color: var(--portal-border, #334155);

    &:hover {
      background: var(--portal-surface-subtle, #1e293b);
    }
  }

  &__link-btn,
  &__eye-btn {
    color: #93c5fd;
  }
}
`;
}

/**
 * 3. Generate clean semantic HTML5 markup (<ScreenName>Page.html)
 */
function generateScreenHtml(kebabSlug, screen, bp) {
  const cls = `screen-${kebabSlug}`;
  const inputsHtml = bp.inputs
    .map(
      (inp) => `        <div class="${cls}__field">
          <label for="${kebabSlug}-${inp.id}" class="${cls}__label">${escapeHtml(inp.label)}</label>
          <input
            id="${kebabSlug}-${inp.id}"
            name="${inp.id}"
            type="${inp.inputType}"
            class="${cls}__input"
            placeholder="${escapeHtml(inp.placeholder)}"
          />
        </div>`
    )
    .join('\n');

  const optionsHtml = (bp.checkboxLabel || bp.forgotLinkText)
    ? `\n        <div class="${cls}__options-row">
          ${bp.checkboxLabel ? `<label class="${cls}__checkbox"><input type="checkbox" checked /> <span>${escapeHtml(bp.checkboxLabel)}</span></label>` : ''}
          ${bp.forgotLinkText ? `<a href="#forgot" class="${cls}__link-btn">${escapeHtml(bp.forgotLinkText)}</a>` : ''}
        </div>`
    : '';

  const buttonsHtml = bp.buttons
    .map(
      (btn, i) => `          <button type="${i === 0 && bp.inputs.length > 0 ? 'submit' : 'button'}" class="${cls}__btn ${cls}__btn--${btn.variant}">
            ${escapeHtml(btn.label)}
          </button>`
    )
    .join('\n');

  return `<!-- Generated from Figma Screen "${escapeHtml(screen.name)}" (${screen.width}x${screen.height}) -->
<section class="${cls}" aria-label="${escapeHtml(screen.name)} screen">
  ${bp.hasStatusBar ? `<div class="${cls}__status-bar">
    <span>${escapeHtml(bp.statusBarTime)}</span>
    <span>5G · 100%</span>
  </div>` : ''}

  <header class="${cls}__header">
    <div class="${cls}__brand">
      <span class="${cls}__brand-mark">H</span>
      <div class="${cls}__brand-copy">
        <strong>${escapeHtml(bp.brandTitle)}</strong>
        <span>${escapeHtml(bp.brandSubtitle)}</span>
      </div>
    </div>
    <span class="${cls}__secure-badge">Secure</span>
  </header>

  <main class="${cls}__body">
    <div class="${cls}__hero">
      <h1 class="${cls}__title">${escapeHtml(bp.heading)}</h1>
      <p class="${cls}__subtitle">${escapeHtml(bp.subheading)}</p>
    </div>

    <form class="${cls}__form">
${inputsHtml}${optionsHtml}

      <div class="${cls}__actions">
${buttonsHtml}
      </div>
    </form>
  </main>

  <footer class="${cls}__footer">
    <p>${escapeHtml(bp.footerNote)}</p>
  </footer>
</section>
`;
}

/**
 * 4. Generate clean Flutter StatefulWidget screen (<ScreenName>Page.dart)
 */
function generateScreenDart(pascalName, screen, bp) {
  const widgetName = `${pascalName}Screen`;
  const controllers = bp.inputs
    .map((inp) => {
      const camel = codeGenerator.toPascalCase(inp.id);
      const name = `${camel.charAt(0).toLowerCase()}${camel.slice(1)}Controller`;
      return `  final TextEditingController _${name} = TextEditingController();`;
    })
    .join('\n');

  const disposeCalls = bp.inputs
    .map((inp) => {
      const camel = codeGenerator.toPascalCase(inp.id);
      const name = `${camel.charAt(0).toLowerCase()}${camel.slice(1)}Controller`;
      return `    _${name}.dispose();`;
    })
    .join('\n');

  const fieldsDart = bp.inputs
    .map((inp) => {
      const camel = codeGenerator.toPascalCase(inp.id);
      const name = `${camel.charAt(0).toLowerCase()}${camel.slice(1)}Controller`;
      const isPwd = inp.inputType === 'password';
      return `              Text(
                '${escapeJsStr(inp.label)}',
                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 6),
              TextField(
                controller: _${name},
                obscureText: ${isPwd ? '_obscurePassword' : 'false'},
                decoration: InputDecoration(
                  hintText: '${escapeJsStr(inp.placeholder)}',
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),${isPwd ? `
                  suffixIcon: TextButton(
                    onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                    child: Text(_obscurePassword ? 'Show' : 'Hide'),
                  ),` : ''}
                ),
              ),
              const SizedBox(height: 16),`;
    })
    .join('\n');

  const buttonsDart = bp.buttons
    .map((btn) =>
      btn.variant === 'primary'
        ? `              SizedBox(
                width: double.infinity,
                height: 44,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF1C3FCA),
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                  ),
                  onPressed: () {},
                  child: const Text('${escapeJsStr(btn.label)}'),
                ),
              ),
              const SizedBox(height: 10),`
        : `              SizedBox(
                width: double.infinity,
                height: 44,
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: const Color(0xFF1C3FCA),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                  ),
                  onPressed: () {},
                  child: const Text('${escapeJsStr(btn.label)}'),
                ),
              ),
              const SizedBox(height: 10),`
    )
    .join('\n');

  return `// Generated from Figma Screen "${escapeJsStr(screen.name)}" (${screen.width}x${screen.height})
import 'package:flutter/material.dart';

class ${widgetName} extends StatefulWidget {
  const ${widgetName}({Key? key}) : super(key: key);

  @override
  State<${widgetName}> createState() => _${widgetName}State();
}

class _${widgetName}State extends State<${widgetName}> {
${controllers}
  bool _obscurePassword = true;
  bool _rememberMe = true;

  @override
  void dispose() {
${disposeCalls}
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('${escapeJsStr(bp.brandTitle)} · ${escapeJsStr(bp.brandSubtitle)}'),
        elevation: 0,
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                '${escapeJsStr(bp.heading)}',
                style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 6),
              const Text(
                '${escapeJsStr(bp.subheading)}',
                style: TextStyle(fontSize: 13, color: Colors.black54),
              ),
              const SizedBox(height: 20),
${fieldsDart}
${bp.checkboxLabel || bp.forgotLinkText ? `              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      Checkbox(
                        value: _rememberMe,
                        onChanged: (v) => setState(() => _rememberMe = v ?? false),
                      ),
                      const Text('${escapeJsStr(bp.checkboxLabel || 'Remember me')}'),
                    ],
                  ),
                  TextButton(
                    onPressed: () {},
                    child: const Text('${escapeJsStr(bp.forgotLinkText || 'Forgot password?')}'),
                  ),
                ],
              ),
              const SizedBox(height: 16),` : ''}
${buttonsDart}
              const SizedBox(height: 20),
              const Center(
                child: Text(
                  '${escapeJsStr(bp.footerNote)}',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 11, color: Colors.black45),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
`;
}

/**
 * 5. Generate Portal Page wrapper (<ScreenName>Page.tsx) using ScreenPageTemplate
 */
function generatePortalPageWrapperTsx(pascalName, kebabSlug) {
  const fullPageName = `${pascalName}Page`;
  return `// Generated by scripts/screen-generator.cjs (Figma Screen).
import { syncedFigmaScreens } from '../../../hooks/portalRegistry';
import { ScreenPageTemplate } from '../ScreenPageTemplate';
import { ${pascalName}Screen } from './${pascalName}Screen';
import tsCode from './${pascalName}Screen.tsx?raw';
import sassCode from './${fullPageName}.scss?raw';
import htmlCode from './${fullPageName}.html?raw';
import dartCode from './${fullPageName}.dart?raw';

export const screenSlug = ${JSON.stringify(kebabSlug)};

export function ${fullPageName}() {
  const screen = syncedFigmaScreens.find((entry) => entry.slug === screenSlug);
  if (!screen) return null;

  return (
    <ScreenPageTemplate
      screen={screen}
      preview={<${pascalName}Screen />}
      code={{
        ts: tsCode,
        sass: sassCode,
        html: htmlCode,
        dart: dartCode
      }}
      filenames={{
        ts: '${pascalName}Screen.tsx',
        sass: '${fullPageName}.scss',
        html: '${fullPageName}.html',
        dart: '${fullPageName}.dart'
      }}
    />
  );
}

export default ${fullPageName};
`;
}

/**
 * Main entry: Generate all Screen UI files strictly inside src/app/pages/screen-ui/<ScreenName>Page/
 * and register metadata in src/figma/syncedScreens.json.
 */
function generateScreenFiles(screenRecord) {
  if (!screenRecord || !screenRecord.name) return null;
  const slug = screenRecord.slug ? codeGenerator.toKebabCase(screenRecord.slug) : codeGenerator.toKebabCase(screenRecord.name);
  const pascalName = codeGenerator.toPascalCase(slug);
  const fullPageName = `${pascalName}Page`;
  const pageDir = path.join(getScreenPagesDir(), fullPageName);
  fs.mkdirSync(pageDir, { recursive: true });

  const bp = parseScreenBlueprint({ ...screenRecord, slug });
  const screenTsx = generateScreenTsx(pascalName, slug, screenRecord, bp);
  const screenScss = generateScreenScss(slug);
  const screenHtml = generateScreenHtml(slug, screenRecord, bp);
  const screenDart = generateScreenDart(pascalName, screenRecord, bp);
  const pageWrapperTsx = generatePortalPageWrapperTsx(pascalName, slug);
  const pageBarrelTs = `// Generated by scripts/screen-generator.cjs (Figma Screen).\nexport { ${fullPageName}, default, screenSlug } from './${fullPageName}.tsx';\nexport { ${pascalName}Screen } from './${pascalName}Screen.tsx';\n`;

  writeFileIfChanged(path.join(pageDir, `${pascalName}Screen.tsx`), screenTsx);
  writeFileIfChanged(path.join(pageDir, `${fullPageName}.scss`), screenScss);
  writeFileIfChanged(path.join(pageDir, `${fullPageName}.html`), screenHtml);
  writeFileIfChanged(path.join(pageDir, `${fullPageName}.dart`), screenDart);
  writeFileIfChanged(path.join(pageDir, `${fullPageName}.tsx`), pageWrapperTsx);
  writeFileIfChanged(path.join(pageDir, `${fullPageName}.ts`), pageBarrelTs);

  const contentHash = hashString(JSON.stringify({
    name: screenRecord.name,
    width: screenRecord.width,
    height: screenRecord.height,
    blueprint: bp
  }));

  upsertSyncedScreen({
    ...screenRecord,
    slug,
    pageName: fullPageName,
    figmaPageName: screenRecord.figmaPageName || screenRecord.pageName || 'Page 1',
    hash: contentHash,
    updatedAt: new Date().toISOString()
  });

  console.log(`[ScreenGenerator] GENERATED SCREEN: src/app/pages/screen-ui/${fullPageName}/ (${pascalName}Screen.tsx, ${fullPageName}.scss, .html, .dart)`);

  return {
    slug,
    pascalName,
    pageName: fullPageName,
    hash: contentHash,
    files: [
      `src/app/pages/screen-ui/${fullPageName}/${pascalName}Screen.tsx`,
      `src/app/pages/screen-ui/${fullPageName}/${fullPageName}.scss`,
      `src/app/pages/screen-ui/${fullPageName}/${fullPageName}.html`,
      `src/app/pages/screen-ui/${fullPageName}/${fullPageName}.dart`,
      `src/app/pages/screen-ui/${fullPageName}/${fullPageName}.tsx`
    ]
  };
}

module.exports = {
  loadSyncedScreens,
  saveSyncedScreens,
  upsertSyncedScreen,
  removeSyncedScreen,
  parseScreenBlueprint,
  generateScreenFiles,
  hashString
};

