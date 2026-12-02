'use strict';

const fs = require('node:fs');
const path = require('node:path');
const codeGenerator = require('./code-generator.cjs');
const codeParser = require('./code-parser.cjs');
const docsGenerator = require('./docs-generator.cjs');
const screenGenerator = require('./screen-generator.cjs');
const {
  BALANCED_CSS_VALUE_RE_SRC,
  hashString,
  readJsonSafe,
  writeJsonSafe,
  loadSyncState,
  saveSyncState,
  rgbObjToHex,
  colorsAreDifferent,
  parseVariantString
} = require('./sync-utils.cjs');

const getComponentsDir = () => path.join(process.cwd(), 'src', 'components');
const getPagesDir = () => path.join(process.cwd(), 'src', 'app', 'pages');
const getComponentPagesDir = () => path.join(getPagesDir(), 'component-ui');
const getScreenPagesDir = () => path.join(getPagesDir(), 'screen-ui');
const getTokensVariablesDir = () => path.join(process.cwd(), 'src', 'tokens', 'variables');
const getHistoryFile = () => path.join(process.cwd(), 'src', 'figma', 'syncHistory.json');
const getSyncedPagesFile = () => path.join(process.cwd(), 'src', 'figma', 'syncedPages.json');

const PRIMARY_FILE_KEY = 'NhsXzdYzA1O9TPQlRL3wC4';
const RESERVED_PORTAL_SLUGS = new Set([
  'dashboard',
  'overview',
  'latest-updated-code',
  'updated-code',
  'installation-and-token',
  'installation',
  'tokens',
  'header',
  'sidebar',
  'button'
]);

function loadSyncedPages() {
  const parsed = readJsonSafe(getSyncedPagesFile(), {});
  return {
    lastUpdated: parsed?.lastUpdated || new Date().toISOString(),
    pages: Array.isArray(parsed?.pages) ? parsed.pages : []
  };
}

function saveSyncedPages(data) {
  writeJsonSafe(getSyncedPagesFile(), {
    lastUpdated: new Date().toISOString(),
    pages: Array.isArray(data?.pages) ? data.pages : []
  });
}

function upsertSyncedFigmaPage(pageRecord) {
  if (!pageRecord || !pageRecord.slug) return loadSyncedPages();
  const data = loadSyncedPages();
  const idx = data.pages.findIndex((p) => p.slug === pageRecord.slug);
  if (idx >= 0) {
    data.pages[idx] = { ...data.pages[idx], ...pageRecord };
  } else {
    data.pages.push(pageRecord);
  }
  data.pages.sort((a, b) => String(a.name || a.slug).localeCompare(String(b.name || b.slug)));
  saveSyncedPages(data);
  return data;
}

function removeSyncedFigmaPage(slug) {
  if (!slug) return false;
  const data = loadSyncedPages();
  const next = data.pages.filter((p) => p.slug !== slug);
  if (next.length !== data.pages.length) {
    saveSyncedPages({ pages: next });
    return true;
  }
  return false;
}

function resolveEffectiveFileKey(payload = {}, syncState = null) {
  const rawKey = String(payload?.fileKey || '').trim();
  if (rawKey) return rawKey;
  const rawName = String(payload?.fileName || '').trim();
  if (rawName) {
    if (/some[\s-_]*components/i.test(rawName)) return PRIMARY_FILE_KEY;
    if (/ui[\s-_]*components|foundations/i.test(rawName)) return 'CXxUbHl3oMzt9Bzv3SKv75';
    return `local:${codeGenerator.toKebabCase(rawName).replace(/^comp-/, '')}`;
  }
  return syncState?.primaryFileKey || PRIMARY_FILE_KEY;
}

function resolveEffectiveFileSlug(payload = {}, fileKey = '') {
  if (payload?.fileSlug && String(payload.fileSlug).trim()) {
    return codeGenerator.toKebabCase(payload.fileSlug).replace(/^comp-/, '') || 'figma-file';
  }
  if (payload?.fileName && String(payload.fileName).trim()) {
    return codeGenerator.toKebabCase(payload.fileName).replace(/^comp-/, '') || 'figma-file';
  }
  return codeGenerator.toKebabCase(fileKey || 'figma-file').replace(/^comp-/, '') || 'figma-file';
}

function hydrateMultiFileState(syncState) {
  if (!syncState || typeof syncState !== 'object') {
    return { version: null, primaryFileKey: PRIMARY_FILE_KEY, files: {}, components: {} };
  }
  syncState.primaryFileKey = syncState.primaryFileKey || PRIMARY_FILE_KEY;
  syncState.files = syncState.files || {};
  syncState.components = syncState.components || {};

  if (!syncState.files[syncState.primaryFileKey]) {
    syncState.files[syncState.primaryFileKey] = {
      fileKey: syncState.primaryFileKey,
      fileName: 'Some Components',
      fileSlug: 'some-components',
      branch: 'main',
      isExternal: false,
      componentSlugs: [],
      screenSlugs: [],
      pageSlugs: [],
      lastSync: syncState.lastSync || null
    };
  }

  for (const [, entry] of Object.entries(syncState.components)) {
    if (!entry) continue;
    const ownerKey = entry.sourceFileKey || syncState.primaryFileKey;
    entry.sourceFileKey = ownerKey;
    if (!entry.sourceFileName) {
      entry.sourceFileName = ownerKey === syncState.primaryFileKey ? 'Some Components' : (entry.fileSlug || ownerKey);
    }
    if (!syncState.files[ownerKey]) {
      syncState.files[ownerKey] = {
        fileKey: ownerKey,
        fileName: entry.sourceFileName,
        fileSlug: entry.fileSlug || codeGenerator.toKebabCase(entry.sourceFileName).replace(/^comp-/, ''),
        branch: ownerKey === syncState.primaryFileKey ? 'main' : codeGenerator.sanitizeFileBranchName(entry.sourceFileName, ownerKey),
        isExternal: ownerKey !== syncState.primaryFileKey,
        componentSlugs: [],
        screenSlugs: [],
        pageSlugs: [],
        lastSync: entry.updatedAt || null
      };
    }
    if (!Array.isArray(syncState.files[ownerKey].screenSlugs)) {
      syncState.files[ownerKey].screenSlugs = [];
    }
    const kebab = entry.kebab || codeGenerator.toKebabCase(entry.name || '');
    if (kebab && !syncState.files[ownerKey].componentSlugs.includes(kebab)) {
      syncState.files[ownerKey].componentSlugs.push(kebab);
    }
  }

  for (const fRec of Object.values(syncState.files)) {
    if (fRec && !Array.isArray(fRec.screenSlugs)) {
      fRec.screenSlugs = [];
    }
  }

  return syncState;
}

function ensureFileRecordInState(syncState, meta = {}) {
  hydrateMultiFileState(syncState);
  const fileKey = resolveEffectiveFileKey(meta, syncState);
  const fileName = meta.fileName || syncState.files[fileKey]?.fileName || 'Figma File';
  const fileSlug = resolveEffectiveFileSlug({ fileSlug: meta.fileSlug, fileName }, fileKey);
  const isPrimary = fileKey === syncState.primaryFileKey || fileKey === PRIMARY_FILE_KEY || fileKey === 'CXxUbHl3oMzt9Bzv3SKv75';

  const existing = syncState.files[fileKey] || {};
  syncState.files[fileKey] = {
    ...existing,
    fileKey,
    fileName,
    fileSlug,
    repoUrl: meta.repoUrl || existing.repoUrl || 'https://github.com/d1hdfc/Some-Components.git',
    repoName: meta.repoName || existing.repoName || 'd1hdfc/Some-Components',
    branch: meta.branch || existing.branch || (isPrimary ? 'main' : codeGenerator.sanitizeFileBranchName(fileName, fileKey)),
    isExternal: meta.isExternal !== undefined ? meta.isExternal : !isPrimary,
    componentSlugs: Array.isArray(existing.componentSlugs) ? existing.componentSlugs : [],
    screenSlugs: Array.isArray(existing.screenSlugs) ? existing.screenSlugs : [],
    pageSlugs: Array.isArray(existing.pageSlugs) ? existing.pageSlugs : [],
    lastSync: meta.lastSync || existing.lastSync || new Date().toISOString()
  };
  return syncState.files[fileKey];
}

function getOwnerFileKeyForComponent(kebab, syncState) {
  hydrateMultiFileState(syncState);
  // 1. Explicit ownership in syncState.files
  for (const [fKey, fRec] of Object.entries(syncState.files || {})) {
    if (Array.isArray(fRec.componentSlugs) && fRec.componentSlugs.includes(kebab)) {
      return fKey;
    }
  }
  // 2. Explicit ownership in syncState.components
  for (const [, entry] of Object.entries(syncState.components || {})) {
    if (!entry) continue;
    const eKebab = entry.kebab || codeGenerator.toKebabCase(entry.name || '');
    if (eKebab === kebab && entry.sourceFileKey) {
      return entry.sourceFileKey;
    }
  }
  // 3. If the folder already exists on disk without an external owner, protect it as primary project's
  if (fs.existsSync(path.join(getComponentsDir(), kebab))) {
    return syncState.primaryFileKey || PRIMARY_FILE_KEY;
  }
  return null;
}

/**
 * Resolve a collision-free component folder slug for a given Figma file.
 * If another Figma file already owns `<baseKebab>`, automatically namespace with `<fileSlug>-<baseKebab>`
 * so external/teammate files NEVER overwrite unrelated projects' components.
 */
function resolveIsolatedComponentSlug(rawName, incomingFileKey, fileSlug, syncState) {
  const baseKebab = codeGenerator.toKebabCase(rawName);
  if (!baseKebab || baseKebab === 'assets') {
    return { slug: '', namespaced: false, originalSlug: '' };
  }
  const owner = getOwnerFileKeyForComponent(baseKebab, syncState);
  if (owner && owner !== incomingFileKey) {
    const namespaced = codeGenerator.toKebabCase(`${fileSlug}-${baseKebab}`);
    return { slug: namespaced, namespaced: true, originalSlug: baseKebab };
  }
  return { slug: baseKebab, namespaced: false, originalSlug: baseKebab };
}

/**
 * Resolve a collision-free screen slug for a given Figma UI Screen (kind: "screen").
 * Ensures screens NEVER collide with reserved portal routes, component slugs, or another file's screen.
 */
function resolveIsolatedScreenSlug(rawName, incomingFileKey, fileSlug, existingScreens = [], componentSlugsSet = new Set()) {
  const baseSlug = codeGenerator.toKebabCase(rawName);
  if (!baseSlug || baseSlug === 'assets') {
    return { slug: '', namespaced: false, originalSlug: '' };
  }
  const existingOwner = existingScreens.find((s) => s.slug === baseSlug);
  const ownedByOtherFile = existingOwner && existingOwner.fileKey && existingOwner.fileKey !== incomingFileKey;
  const collidesWithReservedOrComp = RESERVED_PORTAL_SLUGS.has(baseSlug) || componentSlugsSet.has(baseSlug);

  if (ownedByOtherFile || collidesWithReservedOrComp) {
    let candidate = codeGenerator.toKebabCase(`${fileSlug}-${baseSlug}`);
    if (RESERVED_PORTAL_SLUGS.has(candidate) || componentSlugsSet.has(candidate)) {
      candidate = codeGenerator.toKebabCase(`${candidate}-screen`);
    }
    return { slug: candidate, namespaced: true, originalSlug: baseSlug };
  }
  return { slug: baseSlug, namespaced: false, originalSlug: baseSlug };
}

function computeScreenHash(screenObj, slug) {
  const bp = screenGenerator.parseScreenBlueprint({ ...screenObj, slug });
  return screenGenerator.hashString(JSON.stringify({
    name: screenObj.name,
    width: screenObj.width,
    height: screenObj.height,
    blueprint: bp
  }));
}

/**
 * Build normalized Figma Page records (for pages with top-level frames/screens)
 * that do not duplicate single-component pages or pages already synced as dedicated Screens.
 */
function buildSyncableFigmaPages(payload, componentSlugsSet, incomingFileKey, fileSlug, syncState, coveredScreenPageNames = new Set()) {
  const rawPages = Array.isArray(payload?.pages) ? payload.pages : [];
  if (rawPages.length === 0) return [];

  const existingSynced = loadSyncedPages().pages;
  const results = [];
  const usedSlugs = new Set();

  for (const page of rawPages) {
    if (!page || !page.name || page.isIgnored) continue;
    // Skip pages whose top-level screen frames are already dedicated Screens in payload.screens[]
    if (coveredScreenPageNames && coveredScreenPageNames.has(String(page.name).trim().toLowerCase())) {
      continue;
    }
    const frames = Array.isArray(page.frames) ? page.frames : [];
    if (frames.length === 0) continue;

    const baseSlug = codeGenerator.toKebabCase(page.name);
    if (!baseSlug || baseSlug === 'component') continue;

    // Skip single-component wrapper pages (e.g., page "Button" containing only the Button component)
    const nonComponentFrames = frames.filter((f) => f.type === 'FRAME' || f.type === 'SECTION');
    if (componentSlugsSet.has(baseSlug) && nonComponentFrames.length === 0) {
      continue;
    }
    if (componentSlugsSet.has(baseSlug) && frames.length <= 2) {
      continue;
    }
    // Also skip if the ONLY top-level frame matches a component already being generated with the exact same slug
    if (
      frames.length === 1 &&
      componentSlugsSet.has(codeGenerator.toKebabCase(frames[0].name))
    ) {
      continue;
    }

    let slug = baseSlug;
    const existingOwnerPage = existingSynced.find((p) => p.slug === slug);
    const collidesWithOtherFile = existingOwnerPage && existingOwnerPage.fileKey && existingOwnerPage.fileKey !== incomingFileKey;
    const collidesWithReservedOrComp = RESERVED_PORTAL_SLUGS.has(slug) || componentSlugsSet.has(slug) || usedSlugs.has(slug);

    if (collidesWithOtherFile || collidesWithReservedOrComp) {
      slug = codeGenerator.toKebabCase(`${fileSlug}-${baseSlug}`);
      if (RESERVED_PORTAL_SLUGS.has(slug) || componentSlugsSet.has(slug) || usedSlugs.has(slug)) {
        slug = codeGenerator.toKebabCase(`${slug}-screen`);
      }
    }

    usedSlugs.add(slug);
    const pageName = `${codeGenerator.toPascalCase(slug)}Page`;
    const normalizedFrames = frames.slice(0, 24).map((f) => ({
      id: f.id,
      name: f.name,
      type: f.type,
      width: f.width || 0,
      height: f.height || 0,
      layoutMode: f.layoutMode || 'NONE',
      cornerRadius: f.cornerRadius || 0,
      paddingLeft: f.paddingLeft || 0,
      paddingRight: f.paddingRight || 0,
      paddingTop: f.paddingTop || 0,
      paddingBottom: f.paddingBottom || 0,
      itemSpacing: f.itemSpacing || 0,
      fontSize: f.fontSize || null,
      backgroundColor: f.backgroundColor?.hex || null,
      textColor: f.textColor?.hex || null,
      borderColor: f.borderColor?.hex || null,
      childCount: f.childCount || 0,
      textSnippets: Array.isArray(f.textSnippets) ? f.textSnippets.slice(0, 8) : []
    }));

    const contentHash = hashString(JSON.stringify({ name: page.name, frames: normalizedFrames }));
    results.push({
      id: page.id,
      slug,
      name: page.name,
      pageName,
      fileKey: incomingFileKey,
      rawFileKey: payload.rawFileKey || (incomingFileKey.startsWith('local:') ? null : incomingFileKey),
      fileName: payload.fileName || syncState?.files?.[incomingFileKey]?.fileName || 'Figma File',
      fileSlug,
      frameCount: normalizedFrames.length,
      componentCount: page.componentCount || 0,
      frames: normalizedFrames,
      hash: contentHash,
      updatedAt: new Date().toISOString()
    });
  }

  return results;
}

function loadSyncHistory() {
  const parsed = readJsonSafe(getHistoryFile(), {});
  return {
    lastUpdated: parsed?.lastUpdated || new Date().toISOString(),
    entries: Array.isArray(parsed?.entries) ? parsed.entries : []
  };
}

function saveSyncHistory(history) {
  writeJsonSafe(getHistoryFile(), history);
}

function appendSyncHistoryEntries(newEntries) {
  if (!Array.isArray(newEntries) || newEntries.length === 0) return loadSyncHistory();
  const history = loadSyncHistory();
  const existing = Array.isArray(history.entries) ? history.entries : [];
  history.lastUpdated = new Date().toISOString();
  history.entries = [...newEntries, ...existing].slice(0, 40);
  saveSyncHistory(history);
  return history;
}

/**
 * Read the 5 files of a component + its page file from disk
 */
function readComponentBundleSnapshot(kebab) {
  const compDir = path.join(getComponentsDir(), kebab);
  const pascal = codeGenerator.toPascalCase(kebab);
  const pageName = `${pascal}Page`;
  const pageDir = path.join(getComponentPagesDir(), pageName);

  const readSafe = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '');
  const tsx = readSafe(path.join(compDir, `${kebab}.tsx`));
  const types = readSafe(path.join(compDir, `${kebab}.types.ts`));
  const scss = readSafe(path.join(compDir, `${kebab}.scss`));
  const dart = readSafe(path.join(compDir, `${kebab}.dart`));
  const md = readSafe(path.join(compDir, `${kebab}.md`));
  const pageTsx = readSafe(path.join(pageDir, `${pageName}.tsx`));

  const combinedHash = hashString(`${tsx}\n---\n${types}\n---\n${scss}\n---\n${dart}`);
  return {
    kebab,
    pascal,
    pageName,
    exists: fs.existsSync(compDir) && Boolean(tsx),
    pageExists: fs.existsSync(pageDir) && Boolean(pageTsx),
    combinedHash,
    hashes: {
      tsx: hashString(tsx),
      types: hashString(types),
      scss: hashString(scss),
      dart: hashString(dart),
      md: hashString(md)
    },
    files: { tsx, types, scss, dart, md, pageTsx }
  };
}

/**
 * Compute a concise unified line diff between two file strings
 */
function computeConciseDiff(beforeText, afterText, maxLines = 18) {
  const beforeLines = String(beforeText || '').replace(/\r\n/g, '\n').split('\n');
  const afterLines = String(afterText || '').replace(/\r\n/g, '\n').split('\n');

  if (!beforeText && afterText) {
    return afterLines
      .filter((l) => l.trim().length > 0)
      .slice(0, maxLines)
      .map((l) => `+ ${l}`)
      .join('\n');
  }
  if (beforeText && !afterText) {
    return beforeLines
      .filter((l) => l.trim().length > 0)
      .slice(0, maxLines)
      .map((l) => `- ${l}`)
      .join('\n');
  }

  const beforeSet = new Set(beforeLines.map((l) => l.trim()));
  const afterSet = new Set(afterLines.map((l) => l.trim()));

  const diffOut = [];
  for (const line of beforeLines) {
    const t = line.trim();
    if (t && !t.startsWith('//') && !t.startsWith('> Last updated:') && !afterSet.has(t)) {
      diffOut.push(`- ${line}`);
    }
  }
  for (const line of afterLines) {
    const t = line.trim();
    if (t && !t.startsWith('//') && !t.startsWith('> Last updated:') && !beforeSet.has(t)) {
      diffOut.push(`+ ${line}`);
    }
  }

  return diffOut.slice(0, maxLines).join('\n');
}

/**
 * Dry-run check of what properties changed on a Figma component compared to local code
 */
function inspectFigmaVsCodeComponentChanges(compNode, fallbackPageName = '') {
  if (!compNode) return [];
  let rawName = compNode.parentComponentName || compNode.name;
  if (!rawName) return [];
  if (rawName.includes('=')) {
    rawName = compNode.pageName || fallbackPageName || 'button';
  }

  const kebab = codeGenerator.toKebabCase(rawName);
  const compDir = path.join(getComponentsDir(), kebab);
  if (!fs.existsSync(compDir)) return [];

  const currentParsed = codeParser.parseComponentDir(kebab);
  const changes = [];

  const variantNodes = [];
  const topVariantProps = (compNode.variantProps && Object.keys(compNode.variantProps).length > 0)
    ? compNode.variantProps
    : (compNode.name && compNode.name.includes('=') ? parseVariantString(compNode.name) : {});

  if (Object.keys(topVariantProps).length > 0) {
    variantNodes.push({
      ...compNode,
      variantProps: topVariantProps,
      isSelected: Boolean(compNode.isSelected)
    });
  }

  if (Array.isArray(compNode.children) && compNode.children.length > 0) {
    const hydratedChildren = compNode.children.map((c) => ({
      ...c,
      variantProps: (c.variantProps && Object.keys(c.variantProps).length > 0)
        ? c.variantProps
        : parseVariantString(c.name)
    }));
    const selectedChildren = hydratedChildren.filter((c) => c.isSelected);
    const otherChildren = hydratedChildren.filter((c) => !c.isSelected);
    variantNodes.push(...selectedChildren, ...otherChildren);
  }

  if (variantNodes.length > 0) {
    const checkedSizes = new Set();
    const checkedVariantStates = new Set();

    for (const vNode of variantNodes) {
      const vProps = vNode.variantProps || {};
      const sizeKey = (vProps.size || vProps.sizes || '').toLowerCase();
      const styleKey = (vProps.style || vProps.variant || '').toLowerCase();
      const stateKey = (vProps.state || 'default').toLowerCase();
      const typeKey = (vProps.type || 'default').toLowerCase();

      const isCanonicalSizeVariant = !styleKey || styleKey === 'primary';
      if (sizeKey && currentParsed.sizesMap?.[sizeKey] && (vNode.isSelected || (isCanonicalSizeVariant && stateKey === 'default' && typeKey === 'default'))) {
        const sizeSpec = currentParsed.sizesMap[sizeKey];

        if (typeof vNode.fontSize === 'number' && vNode.fontSize > 0 && !checkedSizes.has(`${sizeKey}:font-size`)) {
          checkedSizes.add(`${sizeKey}:font-size`);
          if (sizeSpec['font-sizePx'] !== undefined && Math.round(vNode.fontSize) !== Math.round(sizeSpec['font-sizePx'])) {
            changes.push(`${sizeKey} font-size (${Math.round(sizeSpec['font-sizePx'])}px → ${Math.round(vNode.fontSize)}px)`);
          }
        }

        if (typeof vNode.height === 'number' && vNode.height > 0 && !checkedSizes.has(`${sizeKey}:height`)) {
          checkedSizes.add(`${sizeKey}:height`);
          if (sizeSpec.heightPx !== undefined && Math.round(vNode.height) !== Math.round(sizeSpec.heightPx)) {
            changes.push(`${sizeKey} height (${Math.round(sizeSpec.heightPx)}px → ${Math.round(vNode.height)}px)`);
          }
        }

        if (typeof vNode.paddingLeft === 'number' && vNode.paddingLeft >= 0 && typeKey !== 'icon' && !checkedSizes.has(`${sizeKey}:padding`)) {
          checkedSizes.add(`${sizeKey}:padding`);
          if (sizeSpec.paddingPx !== undefined && Math.round(vNode.paddingLeft) !== Math.round(sizeSpec.paddingPx)) {
            changes.push(`${sizeKey} horizontal padding (${Math.round(sizeSpec.paddingPx)}px → ${Math.round(vNode.paddingLeft)}px)`);
          }
        }

        if (typeof vNode.cornerRadius === 'number' && vNode.cornerRadius >= 0 && !checkedSizes.has(`${sizeKey}:radius`)) {
          checkedSizes.add(`${sizeKey}:radius`);
          if (sizeSpec.radiusPx !== undefined && Math.round(vNode.cornerRadius) !== Math.round(sizeSpec.radiusPx)) {
            changes.push(`${sizeKey} corner radius (${Math.round(sizeSpec.radiusPx)}px → ${Math.round(vNode.cornerRadius)}px)`);
          }
        }

        if (typeof vNode.itemSpacing === 'number' && vNode.itemSpacing >= 0 && !checkedSizes.has(`${sizeKey}:gap`)) {
          checkedSizes.add(`${sizeKey}:gap`);
          if (sizeSpec.gapPx !== undefined && Math.round(vNode.itemSpacing) !== Math.round(sizeSpec.gapPx)) {
            changes.push(`${sizeKey} gap (${Math.round(sizeSpec.gapPx)}px → ${Math.round(vNode.itemSpacing)}px)`);
          }
        }
      }

      const isCanonicalColorVariant = !sizeKey || sizeKey === 'large';
      if (styleKey && currentParsed.variantsMap?.[styleKey] && (vNode.isSelected || (isCanonicalColorVariant && typeKey === 'default'))) {
        const variantSpec = currentParsed.variantsMap[styleKey];
        const statePrefix = stateKey === 'hover' ? 'hover-'
          : (stateKey === 'pressed' || stateKey === 'active') ? 'active-'
            : stateKey === 'disabled' ? 'disabled-'
              : '';

        const bgPropName = `${statePrefix}background`;
        const currentBgRgb = variantSpec[`${bgPropName}Rgb`] || (statePrefix === '' ? variantSpec['background-colorRgb'] : null);
        const currentBgHex = rgbObjToHex(currentBgRgb);
        const incomingBgHex = vNode.backgroundColor?.hex;

        if (incomingBgHex && !checkedVariantStates.has(`${styleKey}:${bgPropName}`)) {
          checkedVariantStates.add(`${styleKey}:${bgPropName}`);
          if (currentBgHex && colorsAreDifferent(incomingBgHex, currentBgHex)) {
            changes.push(`${styleKey} ${stateKey !== 'default' ? `${stateKey} ` : ''}background color (${currentBgHex} → ${incomingBgHex})`);
          }
        }
      }
    }
  } else {
    if (
      typeof compNode.fontSize === 'number' &&
      compNode.fontSize > 0 &&
      currentParsed.fontSize &&
      Math.round(compNode.fontSize) !== Math.round(currentParsed.fontSize)
    ) {
      changes.push(`font-size (${Math.round(currentParsed.fontSize)}px → ${Math.round(compNode.fontSize)}px)`);
    }
  }

  return changes;
}

/**
 * Dry-run check of what token values in payload.tokenMap differ from local src/tokens/variables/*.scss
 */
function inspectTokenMapChanges(tokenMap) {
  if (!tokenMap || typeof tokenMap !== 'object') return [];
  const tokensVarsDir = getTokensVariablesDir();
  const changedTokens = [];

  const checkFile = (filePath, incomingMap) => {
    if (!fs.existsSync(filePath) || !incomingMap || typeof incomingMap !== 'object') return;
    const content = fs.readFileSync(filePath, 'utf8');
    for (const [rawKey, newVal] of Object.entries(incomingMap)) {
      if (!newVal || typeof newVal !== 'string') continue;
      const escapedKey = rawKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const entryRegex = new RegExp(`(["']${escapedKey}["']\\s*:\\s*)(${BALANCED_CSS_VALUE_RE_SRC})`);
      const m = content.match(entryRegex);
      if (m) {
        const cleanOld = m[2].trim();
        const cleanNew = newVal.trim();
        if (cleanOld !== cleanNew && !(cleanOld.startsWith('var(--') && !cleanNew.startsWith('var(--'))) {
          changedTokens.push(`--${rawKey} (${cleanOld} → ${cleanNew})`);
        }
      }
    }
  };

  if (tokenMap.semantics) checkFile(path.join(tokensVarsDir, 'semantics.scss'), tokenMap.semantics);
  if (tokenMap.alias) checkFile(path.join(tokensVarsDir, 'alias.scss'), tokenMap.alias);
  if (tokenMap.layout) checkFile(path.join(tokensVarsDir, 'layout.scss'), tokenMap.layout);

  return changedTokens;
}

/**
 * Compute granular Pre-Sync Diff for FIGMA -> CODE (or FIGMA -> GITHUB)
 * Only returns components/tokens that actually have additions, edits, or deletions.
 */
function computeFigmaToCodeDiff(payload = {}) {
  const pendingChanges = [];
  const componentsDir = getComponentsDir();
  const componentPagesDir = getComponentPagesDir();
  const screenPagesDir = getScreenPagesDir();

  // First ensure any raw local component folders in src/components/ are normalized
  try {
    codeGenerator.generateForExistingComponents();
  } catch { /* ignore */ }

  const syncState = hydrateMultiFileState(loadSyncState());
  const incomingFileKey = resolveEffectiveFileKey(payload, syncState);
  const fileName = payload?.fileName || syncState.files?.[incomingFileKey]?.fileName || 'Figma File';
  const fileSlug = resolveEffectiveFileSlug(payload, incomingFileKey);
  const isPrimaryFile = incomingFileKey === syncState.primaryFileKey || incomingFileKey === PRIMARY_FILE_KEY;

  codeParser.invalidateTokenCache();

  // If triggered from the Portal when no live canvas payload was sent yet, fall back to src/figma/components.json
  let effectiveComponents = Array.isArray(payload?.components) ? payload.components : [];
  if (effectiveComponents.length === 0 && isPrimaryFile && !Array.isArray(payload?.pages)) {
    try {
      const catalogPath = path.join(process.cwd(), 'src', 'figma', 'components.json');
      if (fs.existsSync(catalogPath)) {
        const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
        if (Array.isArray(catalog.components)) {
          effectiveComponents = catalog.components.map((c) => ({
            id: c.nodeId || c.key,
            name: c.name,
            type: c.type || 'COMPONENT_SET',
            pageName: c.pageName || 'Canvas',
            description: c.description || ''
          }));
        }
      }
    } catch { /* ignore */ }
  }

  // 1. Check Token Variable Changes (only when the Figma file defines local Variables)
  const changedTokens = inspectTokenMapChanges(payload?.tokenMap);
  if (changedTokens.length > 0) {
    pendingChanges.push({
      id: 'tokens:variables',
      slug: 'tokens',
      itemType: 'tokens',
      sourceFileKey: incomingFileKey,
      sourceFileName: fileName,
      componentName: 'Design Tokens',
      pageName: 'semantics.scss',
      action: 'update',
      direction: 'figma-to-code',
      title: `Update Design Tokens (${changedTokens.length})`,
      summary: `tokens: updated ${changedTokens.slice(0, 3).join(', ')}${changedTokens.length > 3 ? ` (+${changedTokens.length - 3} more)` : ''}`,
      details: changedTokens.slice(0, 10),
      files: ['src/tokens/variables/semantics.scss', 'src/tokens/variables/alias.scss', 'src/tokens/variables/layout.scss']
    });
  }

  // 2. Deduplicate incoming Figma components with per-fileKey collision isolation
  const dedupedByKebab = new Map();
  for (const comp of effectiveComponents) {
    if (!comp || !(comp.id || comp.nodeId) || !comp.name) continue;
    const isolated = resolveIsolatedComponentSlug(comp.name, incomingFileKey, fileSlug, syncState);
    if (!isolated.slug || isolated.slug === 'assets') continue;
    const existing = dedupedByKebab.get(isolated.slug);
    if (!existing || (comp.type === 'COMPONENT_SET' && existing.type !== 'COMPONENT_SET')) {
      dedupedByKebab.set(isolated.slug, {
        ...comp,
        id: comp.id || comp.nodeId,
        targetSlug: isolated.slug,
        wasNamespaced: isolated.namespaced
      });
    }
  }

  // Merge selectedItems property edits into dedupedByKebab
  const selectedEditsByKebab = new Map();
  if (Array.isArray(payload?.selectedItems)) {
    for (const item of payload.selectedItems) {
      const resolvedName = (item.parentComponentName || item.name || '').includes('=')
        ? (item.pageName || payload.currentPageName || 'button')
        : (item.parentComponentName || item.name);
      if (!resolvedName) continue;
      const isolated = resolveIsolatedComponentSlug(resolvedName, incomingFileKey, fileSlug, syncState);
      if (!isolated.slug) continue;
      const itemChanges = inspectFigmaVsCodeComponentChanges({ ...item, name: isolated.slug }, payload.currentPageName);
      if (itemChanges.length > 0) {
        const prev = selectedEditsByKebab.get(isolated.slug) || [];
        selectedEditsByKebab.set(isolated.slug, Array.from(new Set([...prev, ...itemChanges])));
      }
    }
  }

  const seenKebabs = new Set();
  for (const [kebab, comp] of dedupedByKebab.entries()) {
    seenKebabs.add(kebab);
    const pascal = codeGenerator.toPascalCase(kebab);
    const pageName = `${pascal}Page`;
    const compDir = path.join(componentsDir, kebab);
    const pageDir = path.join(componentPagesDir, pageName);

    const hasAllFiveFiles =
      fs.existsSync(compDir) &&
      fs.existsSync(path.join(compDir, `${kebab}.tsx`)) &&
      fs.existsSync(path.join(compDir, `${kebab}.types.ts`)) &&
      fs.existsSync(path.join(compDir, `${kebab}.scss`)) &&
      fs.existsSync(path.join(compDir, `${kebab}.dart`)) &&
      fs.existsSync(path.join(compDir, `${kebab}.md`));
    const hasPage = kebab === 'button'
      ? fs.existsSync(path.join(componentPagesDir, 'ButtonPage', 'ButtonPage.tsx'))
      : fs.existsSync(path.join(pageDir, `${pageName}.tsx`));

    if (!hasAllFiveFiles || !hasPage) {
      const namespaceNote = comp.wasNamespaced ? ` (isolated from "${fileName}")` : '';
      pendingChanges.push({
        id: comp.id,
        slug: kebab,
        kind: 'component',
        itemType: 'component',
        sourceFileKey: incomingFileKey,
        sourceFileName: fileName,
        componentName: pascal,
        pageName,
        action: 'add',
        direction: 'figma-to-code',
        title: `Add Component & Page: ${kebab} (${pageName})`,
        summary: `${kebab}: scaffold 5-file bundle in src/components/${kebab}/ & register ${pageName} in src/app/pages/component-ui/${namespaceNote}`,
        details: [
          `Source Figma file: "${fileName}" (${incomingFileKey})`,
          `Create src/components/${kebab}/${kebab}.tsx, .types.ts, .scss, .dart, .md`,
          `Create src/app/pages/component-ui/${pageName}/${pageName}.tsx, .ts, .scss & register route #${kebab}`
        ],
        files: [
          `src/components/${kebab}/${kebab}.tsx`,
          `src/components/${kebab}/${kebab}.types.ts`,
          `src/components/${kebab}/${kebab}.scss`,
          `src/components/${kebab}/${kebab}.dart`,
          `src/components/${kebab}/${kebab}.md`,
          `src/app/pages/component-ui/${pageName}/${pageName}.tsx`
        ]
      });
    } else {
      // Check if this specific component has style/token/property changes in Figma
      const styleChanges = [
        ...(selectedEditsByKebab.get(kebab) || []),
        ...inspectFigmaVsCodeComponentChanges({ ...comp, name: kebab }, payload?.currentPageName)
      ];
      const uniqueStyleChanges = Array.from(new Set(styleChanges));

      // Also check if Figma metadata / variant specs / description changed in docs state
      let docChanges = [];
      try {
        const docsStateFile = path.join(process.cwd(), '.figma-docs-state.json');
        if (fs.existsSync(docsStateFile)) {
          const docsState = JSON.parse(fs.readFileSync(docsStateFile, 'utf8'));
          const prevDocSnap = docsState[kebab]?.snapshot;
          if (prevDocSnap) {
            const nextDocSnap = docsGenerator.buildSnapshot(comp);
            docChanges = docsGenerator.diffSnapshots(prevDocSnap, nextDocSnap);
          }
        }
      } catch { /* ignore */ }

      const allCompChanges = Array.from(new Set([...uniqueStyleChanges, ...docChanges]));
      if (allCompChanges.length > 0) {
        const shortList = allCompChanges.slice(0, 2).map((s) => s.replace(/`/g, '')).join('; ');
        const extra = allCompChanges.length > 2 ? ` (+${allCompChanges.length - 2} more)` : '';
        pendingChanges.push({
          id: comp.id,
          slug: kebab,
          kind: 'component',
          itemType: 'component',
          sourceFileKey: incomingFileKey,
          sourceFileName: fileName,
          componentName: pascal,
          pageName,
          action: 'update',
          direction: 'figma-to-code',
          title: `Update: ${kebab} (.scss, .md)`,
          summary: `${kebab}: updated ${shortList}${extra}`,
          details: allCompChanges.map((s) => s.replace(/`/g, '')),
          files: uniqueStyleChanges.length > 0
            ? [`src/components/${kebab}/${kebab}.scss`, `src/components/${kebab}/${kebab}.md`, 'src/tokens/variables/semantics.scss']
            : [`src/components/${kebab}/${kebab}.md`]
        });
      }
    }
  }

  // 2b. Check Figma UI Screens (kind: "screen", top-level FRAMEs that are NOT COMPONENT / COMPONENT_SET)
  //     Screens NEVER live in src/components/; they generate dedicated src/app/pages/<ScreenName>Page/ bundles.
  const incomingScreens = Array.isArray(payload?.screens) ? payload.screens : [];
  const existingSyncedScreens = screenGenerator.loadSyncedScreens().screens;
  const existingScreenBySlug = new Map(existingSyncedScreens.map((s) => [s.slug, s]));
  const seenScreenSlugs = new Set();
  const coveredScreenPageNames = new Set();

  const dedupedScreens = new Map();
  for (const scr of incomingScreens) {
    if (!scr || !scr.name) continue;
    const isolated = resolveIsolatedScreenSlug(
      scr.name,
      incomingFileKey,
      fileSlug,
      existingSyncedScreens,
      seenKebabs
    );
    if (!isolated.slug) continue;
    if (!dedupedScreens.has(isolated.slug)) {
      dedupedScreens.set(isolated.slug, {
        ...scr,
        slug: isolated.slug,
        wasNamespaced: isolated.namespaced
      });
    }
    const figPageLabel = String(scr.figmaPageName || scr.pageName || '').trim().toLowerCase();
    if (figPageLabel) coveredScreenPageNames.add(figPageLabel);
  }

  for (const [slug, scr] of dedupedScreens.entries()) {
    seenScreenSlugs.add(slug);
    const pascal = codeGenerator.toPascalCase(slug);
    const pageName = `${pascal}Page`;
    const figmaPageName = scr.figmaPageName || scr.pageName || 'Page 1';
    const width = Math.round(scr.width || 360);
    const height = Math.round(scr.height || 760);
    const prevScreen = existingScreenBySlug.get(slug);
    const pageDir = path.join(screenPagesDir, pageName);
    const hasScreenFiles =
      fs.existsSync(path.join(pageDir, `${pageName}.tsx`)) &&
      fs.existsSync(path.join(pageDir, `${pascal}Screen.tsx`)) &&
      fs.existsSync(path.join(pageDir, `${pageName}.scss`)) &&
      fs.existsSync(path.join(pageDir, `${pageName}.html`)) &&
      fs.existsSync(path.join(pageDir, `${pageName}.dart`));
    const nextHash = computeScreenHash(scr, slug);

    if (!prevScreen || !hasScreenFiles) {
      const namespaceNote = scr.wasNamespaced ? ` (isolated from "${fileName}")` : '';
      pendingChanges.push({
        id: `screen:${scr.id || slug}`,
        slug,
        kind: 'screen',
        itemType: 'screen',
        sourceFileKey: incomingFileKey,
        sourceFileName: fileName,
        componentName: scr.name,
        pageName,
        figmaPageName,
        width,
        height,
        action: 'add',
        direction: 'figma-to-code',
        title: `Add UI Screen: ${scr.name} (${pageName})`,
        summary: `${slug}: generate dedicated UI screen page in src/app/pages/screen-ui/${pageName}/ (${width}×${height}) from "${fileName} / ${figmaPageName}"${namespaceNote}`,
        details: [
          `Source: Figma "${fileName} / ${figmaPageName}" (${width}×${height} frame)`,
          `Create ${pascal}Screen.tsx, ${pageName}.scss, ${pageName}.html, ${pageName}.dart & ${pageName}.tsx`,
          `Register under PAGES & SCREENS in sidebar (#${slug}) — placed in src/app/pages/screen-ui/`
        ],
        files: [
          `src/app/pages/screen-ui/${pageName}/${pascal}Screen.tsx`,
          `src/app/pages/screen-ui/${pageName}/${pageName}.scss`,
          `src/app/pages/screen-ui/${pageName}/${pageName}.html`,
          `src/app/pages/screen-ui/${pageName}/${pageName}.dart`,
          `src/app/pages/screen-ui/${pageName}/${pageName}.tsx`
        ]
      });
    } else if (prevScreen.hash !== nextHash) {
      pendingChanges.push({
        id: `screen:${scr.id || slug}`,
        slug,
        kind: 'screen',
        itemType: 'screen',
        sourceFileKey: incomingFileKey,
        sourceFileName: fileName,
        componentName: scr.name,
        pageName,
        figmaPageName,
        width,
        height,
        action: 'update',
        direction: 'figma-to-code',
        title: `Update UI Screen: ${scr.name} (${pageName})`,
        summary: `${slug}: update ${pageName} (${width}×${height}) in src/app/pages/screen-ui/ from "${fileName} / ${figmaPageName}"`,
        details: [
          `Updated Figma screen frame "${scr.name}" (${width}×${height}) in "${fileName} / ${figmaPageName}"`,
          `Regenerate ${pascal}Screen.tsx, ${pageName}.scss, ${pageName}.html & ${pageName}.dart`
        ],
        files: [
          `src/app/pages/screen-ui/${pageName}/${pascal}Screen.tsx`,
          `src/app/pages/screen-ui/${pageName}/${pageName}.scss`,
          `src/app/pages/screen-ui/${pageName}/${pageName}.html`,
          `src/app/pages/screen-ui/${pageName}/${pageName}.dart`
        ]
      });
    }
  }

  // 3. Check remaining Figma Pages (non-screen overview pages) for Add / Update
  const syncablePages = buildSyncableFigmaPages(
    payload,
    new Set([...seenKebabs, ...seenScreenSlugs]),
    incomingFileKey,
    fileSlug,
    syncState,
    coveredScreenPageNames
  );
  const existingSyncedPages = loadSyncedPages().pages;
  const existingPageBySlug = new Map(existingSyncedPages.map((p) => [p.slug, p]));
  const seenPageSlugs = new Set();

  for (const figPage of syncablePages) {
    seenPageSlugs.add(figPage.slug);
    const prevPage = existingPageBySlug.get(figPage.slug);
    const pageTsxPath = path.join(screenPagesDir, figPage.pageName, `${figPage.pageName}.tsx`);
    const pageFileExists = fs.existsSync(pageTsxPath);

    if (!prevPage || !pageFileExists) {
      pendingChanges.push({
        id: `page:${figPage.id || figPage.slug}`,
        slug: figPage.slug,
        itemType: 'figma-page',
        sourceFileKey: incomingFileKey,
        sourceFileName: fileName,
        componentName: figPage.name,
        pageName: figPage.pageName,
        action: 'add',
        direction: 'figma-to-code',
        title: `Add Figma Page: ${figPage.name} (${figPage.pageName})`,
        summary: `${figPage.slug}: create portal page ${figPage.pageName} with ${figPage.frameCount} frame(s) from "${fileName}"`,
        details: [
          `Figma page "${figPage.name}" in "${fileName}" (${figPage.frameCount} top-level frame(s))`,
          `Frames: ${figPage.frames.slice(0, 4).map((f) => `${f.name} (${f.width}×${f.height})`).join(', ')}`,
          `Scaffold src/app/pages/screen-ui/${figPage.pageName}/${figPage.pageName}.tsx & register in sidebar`
        ],
        files: [
          `src/app/pages/screen-ui/${figPage.pageName}/${figPage.pageName}.tsx`,
          'src/figma/syncedPages.json'
        ]
      });
    } else if (prevPage.hash !== figPage.hash) {
      pendingChanges.push({
        id: `page:${figPage.id || figPage.slug}`,
        slug: figPage.slug,
        itemType: 'figma-page',
        sourceFileKey: incomingFileKey,
        sourceFileName: fileName,
        componentName: figPage.name,
        pageName: figPage.pageName,
        action: 'update',
        direction: 'figma-to-code',
        title: `Update Figma Page: ${figPage.name} (${figPage.pageName})`,
        summary: `${figPage.slug}: updated ${figPage.frameCount} top-level frame(s) in ${figPage.pageName} from "${fileName}"`,
        details: [
          `Updated frames on page "${figPage.name}" in "${fileName}"`,
          `Frames: ${figPage.frames.slice(0, 4).map((f) => `${f.name} (${f.width}×${f.height})`).join(', ')}`
        ],
        files: [
          `src/app/pages/screen-ui/${figPage.pageName}/${figPage.pageName}.tsx`,
          'src/figma/syncedPages.json'
        ]
      });
    }
  }

  // 4. Scoped Deletions ONLY for components & pages owned by THIS incomingFileKey!
  //    (Never deletes components belonging to unrelated Figma files!)
  const isFullScan = Boolean(payload?.isFullScan);
  const explicitDeletedKebabs = new Set(
    (Array.isArray(payload?.deletedComponents) ? payload.deletedComponents : [])
      .map((d) => {
        const raw = typeof d === 'string' ? d : d?.name || '';
        return resolveIsolatedComponentSlug(raw, incomingFileKey, fileSlug, syncState).slug;
      })
      .filter(Boolean)
  );

  const ownedComponentSlugs = new Set(syncState.files?.[incomingFileKey]?.componentSlugs || []);
  for (const [, entry] of Object.entries(syncState.components || {})) {
    if (entry && entry.sourceFileKey === incomingFileKey && entry.kebab) {
      ownedComponentSlugs.add(entry.kebab);
    }
  }

  if (fs.existsSync(componentsDir)) {
    const entries = fs.readdirSync(componentsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name === 'assets') continue;
      const folderKebab = entry.name;
      if (seenKebabs.has(folderKebab)) continue;

      // STRICT MULTI-FILE ISOLATION: only consider deleting if owned by incomingFileKey
      const ownerKey = getOwnerFileKeyForComponent(folderKebab, syncState);
      const isOwnedByThisFile = ownedComponentSlugs.has(folderKebab) || ownerKey === incomingFileKey;
      if (!isOwnedByThisFile) continue;

      if (isFullScan || explicitDeletedKebabs.has(folderKebab)) {
        const pascal = codeGenerator.toPascalCase(folderKebab);
        const pageName = `${pascal}Page`;
        pendingChanges.push({
          id: `delete:${folderKebab}`,
          slug: folderKebab,
          kind: 'component',
          itemType: 'component',
          sourceFileKey: incomingFileKey,
          sourceFileName: fileName,
          componentName: pascal,
          pageName,
          action: 'delete',
          direction: 'figma-to-code',
          title: `Delete in Code: ${folderKebab} & ${pageName}`,
          summary: `${folderKebab}: remove src/components/${folderKebab}/ & ${pageName} because it was deleted in "${fileName}"`,
          details: [
            `Delete folder src/components/${folderKebab}/ and remove export from src/components/index.ts`,
            `Delete component page src/app/pages/component-ui/${pageName}/ and remove from sidebar`
          ],
          files: [
            `src/components/${folderKebab}/`,
            `src/app/pages/component-ui/${pageName}/`,
            'src/components/index.ts'
          ]
        });
      }
    }
  }

  // Scoped deletions for UI Screens owned by this fileKey (ONLY when full scan includes screens[])
  if (isFullScan && Array.isArray(payload?.screens)) {
    for (const prevScreen of existingSyncedScreens) {
      if (prevScreen.fileKey !== incomingFileKey) continue;
      if (!seenScreenSlugs.has(prevScreen.slug)) {
        pendingChanges.push({
          id: `delete-screen:${prevScreen.slug}`,
          slug: prevScreen.slug,
          kind: 'screen',
          itemType: 'screen',
          sourceFileKey: incomingFileKey,
          sourceFileName: fileName,
          componentName: prevScreen.name,
          pageName: prevScreen.pageName,
          figmaPageName: prevScreen.figmaPageName,
          width: prevScreen.width,
          height: prevScreen.height,
          action: 'delete',
          direction: 'figma-to-code',
          title: `Delete UI Screen: ${prevScreen.name} (${prevScreen.pageName})`,
          summary: `${prevScreen.slug}: remove ${prevScreen.pageName} because screen "${prevScreen.name}" was deleted in "${fileName}"`,
          details: [
            `Delete screen folder src/app/pages/screen-ui/${prevScreen.pageName}/ and unregister from src/figma/syncedScreens.json`
          ],
          files: [
            `src/app/pages/screen-ui/${prevScreen.pageName}/`,
            'src/figma/syncedScreens.json'
          ]
        });
      }
    }
  }

  // Scoped deletions for Figma screen pages owned by this fileKey
  if (isFullScan) {
    for (const prevPage of existingSyncedPages) {
      if (prevPage.fileKey !== incomingFileKey) continue;
      if (!seenPageSlugs.has(prevPage.slug)) {
        pendingChanges.push({
          id: `delete-page:${prevPage.slug}`,
          slug: prevPage.slug,
          itemType: 'figma-page',
          sourceFileKey: incomingFileKey,
          sourceFileName: fileName,
          componentName: prevPage.name,
          pageName: prevPage.pageName,
          action: 'delete',
          direction: 'figma-to-code',
          title: `Delete Figma Page: ${prevPage.name} (${prevPage.pageName})`,
          summary: `${prevPage.slug}: remove ${prevPage.pageName} because page "${prevPage.name}" was removed in "${fileName}"`,
          details: [
            `Delete screen page src/app/pages/screen-ui/${prevPage.pageName}/ and unregister from src/figma/syncedPages.json`
          ],
          files: [
            `src/app/pages/screen-ui/${prevPage.pageName}/`,
            'src/figma/syncedPages.json'
          ]
        });
      }
    }
  }

  return pendingChanges;
}

/**
 * Compare parsed local code metrics & files against live Figma canvas component + last synced snapshot
 */
function inspectCodeVsFigmaComponentChanges(kebab, parsedCode, canvasComp, syncStateEntry) {
  const changes = [];
  const changedFiles = new Set();

  // 1. Check file hashes against last synced code snapshot in .sync-state.json
  const bundle = readComponentBundleSnapshot(kebab);
  const prevHashes = syncStateEntry?.codeHashes || null;
  const prevFiles = syncStateEntry?.codeFilesSnapshot || null;

  if (prevHashes) {
    if (prevHashes.scss && prevHashes.scss !== bundle.hashes.scss) {
      changedFiles.add(`src/components/${kebab}/${kebab}.scss`);
    }
    if (prevHashes.tsx && prevHashes.tsx !== bundle.hashes.tsx) {
      changedFiles.add(`src/components/${kebab}/${kebab}.tsx`);
    }
    if (prevHashes.types && prevHashes.types !== bundle.hashes.types) {
      changedFiles.add(`src/components/${kebab}/${kebab}.types.ts`);
    }
    if (prevHashes.dart && prevHashes.dart !== bundle.hashes.dart) {
      changedFiles.add(`src/components/${kebab}/${kebab}.dart`);
    }
  }

  // 2. Compare resolved code style metrics against the Figma canvas node metrics
  if (canvasComp) {
    const variantNodes = [];
    if (Array.isArray(canvasComp.children) && canvasComp.children.length > 0) {
      for (const c of canvasComp.children) {
        variantNodes.push({
          ...c,
          variantProps: (c.variantProps && Object.keys(c.variantProps).length > 0)
            ? c.variantProps
            : parseVariantString(c.name)
        });
      }
    }

    if (variantNodes.length > 0) {
      const checkedSizes = new Set();
      const checkedVariants = new Set();

      for (const vNode of variantNodes) {
        const vProps = vNode.variantProps || {};
        const sizeKey = (vProps.size || vProps.sizes || '').toLowerCase();
        const styleKey = (vProps.style || vProps.variant || '').toLowerCase();
        const stateKey = (vProps.state || 'default').toLowerCase();
        const typeKey = (vProps.type || 'default').toLowerCase();

        const isCanonicalSizeVariant = !styleKey || styleKey === 'primary';
        if (sizeKey && parsedCode.sizesMap?.[sizeKey] && isCanonicalSizeVariant && stateKey === 'default' && typeKey === 'default') {
          const sizeSpec = parsedCode.sizesMap[sizeKey];

          if (sizeSpec['font-sizePx'] !== undefined && typeof vNode.fontSize === 'number' && !checkedSizes.has(`${sizeKey}:font-size`)) {
            checkedSizes.add(`${sizeKey}:font-size`);
            if (Math.round(sizeSpec['font-sizePx']) !== Math.round(vNode.fontSize)) {
              changes.push(`${sizeKey} font-size (${Math.round(vNode.fontSize)}px → ${Math.round(sizeSpec['font-sizePx'])}px)`);
              changedFiles.add(`src/components/${kebab}/${kebab}.scss`);
            }
          }

          if (sizeSpec.heightPx !== undefined && typeof vNode.height === 'number' && !checkedSizes.has(`${sizeKey}:height`)) {
            checkedSizes.add(`${sizeKey}:height`);
            if (Math.round(sizeSpec.heightPx) !== Math.round(vNode.height)) {
              changes.push(`${sizeKey} height (${Math.round(vNode.height)}px → ${Math.round(sizeSpec.heightPx)}px)`);
              changedFiles.add(`src/components/${kebab}/${kebab}.scss`);
            }
          }

          if (sizeSpec.paddingPx !== undefined && typeof vNode.paddingLeft === 'number' && typeKey !== 'icon' && !checkedSizes.has(`${sizeKey}:padding`)) {
            checkedSizes.add(`${sizeKey}:padding`);
            if (Math.round(sizeSpec.paddingPx) !== Math.round(vNode.paddingLeft)) {
              changes.push(`${sizeKey} padding (${Math.round(vNode.paddingLeft)}px → ${Math.round(sizeSpec.paddingPx)}px)`);
              changedFiles.add(`src/components/${kebab}/${kebab}.scss`);
            }
          }

          if (sizeSpec.radiusPx !== undefined && typeof vNode.cornerRadius === 'number' && !checkedSizes.has(`${sizeKey}:radius`)) {
            checkedSizes.add(`${sizeKey}:radius`);
            if (Math.round(sizeSpec.radiusPx) !== Math.round(vNode.cornerRadius)) {
              changes.push(`${sizeKey} corner radius (${Math.round(vNode.cornerRadius)}px → ${Math.round(sizeSpec.radiusPx)}px)`);
              changedFiles.add(`src/components/${kebab}/${kebab}.scss`);
            }
          }

          if (sizeSpec.gapPx !== undefined && typeof vNode.itemSpacing === 'number' && !checkedSizes.has(`${sizeKey}:gap`)) {
            checkedSizes.add(`${sizeKey}:gap`);
            if (Math.round(sizeSpec.gapPx) !== Math.round(vNode.itemSpacing)) {
              changes.push(`${sizeKey} gap (${Math.round(vNode.itemSpacing)}px → ${Math.round(sizeSpec.gapPx)}px)`);
              changedFiles.add(`src/components/${kebab}/${kebab}.scss`);
            }
          }
        }

        const isCanonicalColorVariant = !sizeKey || sizeKey === 'large';
        if (styleKey && parsedCode.variantsMap?.[styleKey] && isCanonicalColorVariant && typeKey === 'default' && stateKey === 'default') {
          const variantSpec = parsedCode.variantsMap[styleKey];
          const codeBgRgb = variantSpec.backgroundRgb || variantSpec['background-colorRgb'];
          const codeBgHex = rgbObjToHex(codeBgRgb);
          const figmaBgHex = vNode.backgroundColor?.hex;

          if (codeBgHex && figmaBgHex && !checkedVariants.has(`${styleKey}:bg`)) {
            checkedVariants.add(`${styleKey}:bg`);
            if (colorsAreDifferent(codeBgHex, figmaBgHex)) {
              changes.push(`${styleKey} background (${figmaBgHex} → ${codeBgHex})`);
              changedFiles.add(`src/components/${kebab}/${kebab}.scss`);
            }
          }
        }
      }
    } else {
      if (parsedCode.fontSize && typeof canvasComp.fontSize === 'number' && Math.round(parsedCode.fontSize) !== Math.round(canvasComp.fontSize)) {
        changes.push(`font-size (${Math.round(canvasComp.fontSize)}px → ${Math.round(parsedCode.fontSize)}px)`);
        changedFiles.add(`src/components/${kebab}/${kebab}.scss`);
      }
      if (parsedCode.cornerRadius !== null && typeof canvasComp.cornerRadius === 'number' && Math.round(parsedCode.cornerRadius) !== Math.round(canvasComp.cornerRadius)) {
        changes.push(`corner radius (${Math.round(canvasComp.cornerRadius)}px → ${Math.round(parsedCode.cornerRadius)}px)`);
        changedFiles.add(`src/components/${kebab}/${kebab}.scss`);
      }
      if (parsedCode.height && typeof canvasComp.height === 'number' && Math.round(parsedCode.height) !== Math.round(canvasComp.height)) {
        changes.push(`height (${Math.round(canvasComp.height)}px → ${Math.round(parsedCode.height)}px)`);
        changedFiles.add(`src/components/${kebab}/${kebab}.scss`);
      }
    }
  }

  // 3. If file hash changed (e.g. developer edited .tsx, .scss, or .types.ts) even if canvas metric numbers look similar
  if (changes.length === 0 && changedFiles.size > 0) {
    for (const fileRel of changedFiles) {
      const ext = path.extname(fileRel).replace('.', '');
      if (prevFiles && prevFiles[ext]) {
        const diffSnippet = computeConciseDiff(prevFiles[ext], bundle.files[ext], 4);
        if (diffSnippet) {
          changes.push(`modified ${path.basename(fileRel)}`);
        }
      } else {
        changes.push(`modified ${path.basename(fileRel)}`);
      }
    }
  }

  return {
    changes,
    changedFiles: Array.from(changedFiles)
  };
}

/**
 * Compute granular Pre-Sync Diff for CODE -> FIGMA
 * Detects:
 * 1. Components deleted in local code (src/components/<kebab> or <Pascal>Page removed) -> Delete on Figma
 * 2. Components modified in local code (.scss / .tsx / .types.ts / token variables) -> Update on Figma
 * 3. New components created in local code -> Create on Figma
 */
function computeCodeToFigmaDiff(payload = {}) {
  const pendingChanges = [];
  const componentsDir = getComponentsDir();
  const componentPagesDir = getComponentPagesDir();
  const screenPagesDir = getScreenPagesDir();

  // First ensure any newly created/copied raw folders in src/components/ (e.g. "button copy", "new-card")
  // are normalized to kebab-case with their 5-file bundle and <ComponentName>Page scaffolded!
  try {
    codeGenerator.generateForExistingComponents();
  } catch { /* ignore */ }

  const syncState = hydrateMultiFileState(loadSyncState());
  const incomingFileKey = resolveEffectiveFileKey(payload, syncState);
  const fileSlug = resolveEffectiveFileSlug(payload, incomingFileKey);
  codeParser.invalidateTokenCache();

  // Map incoming Figma canvas components by isolated kebab name for this fileKey
  const canvasByKebab = new Map();
  if (Array.isArray(payload.components)) {
    for (const comp of payload.components) {
      if (!comp || !comp.name) continue;
      const isolated = resolveIsolatedComponentSlug(comp.name, incomingFileKey, fileSlug, syncState);
      if (!isolated.slug || isolated.slug === 'assets') continue;
      const existing = canvasByKebab.get(isolated.slug);
      if (!existing || (comp.type === 'COMPONENT_SET' && existing.type !== 'COMPONENT_SET')) {
        canvasByKebab.set(isolated.slug, comp);
      }
    }
  }

  // Map syncState entries OWNED by this fileKey (or unowned local code creations)
  const stateByKebab = new Map();
  for (const [id, entry] of Object.entries(syncState.components || {})) {
    if (!entry) continue;
    const kebab = entry.kebab || codeGenerator.toKebabCase(entry.name || '');
    if (!kebab) continue;
    const isThisFile = entry.sourceFileKey === incomingFileKey;
    const isUnboundLocal = String(id).startsWith('local:') && (!entry.sourceFileKey || entry.sourceFileKey === incomingFileKey);
    if (!isThisFile && !isUnboundLocal) continue;
    if (!stateByKebab.has(kebab) || !String(id).startsWith('local:')) {
      stateByKebab.set(kebab, { ...entry, id });
    }
  }

  // Gather local component folders belonging to this fileKey (or brand-new unowned local folders)
  const localFolders = new Set();
  if (fs.existsSync(componentsDir)) {
    for (const entry of fs.readdirSync(componentsDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === 'assets') continue;
      const kebab = codeGenerator.toKebabCase(entry.name);
      const compDir = path.join(componentsDir, entry.name);
      const hasTsx = fs.readdirSync(compDir).some((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx'));
      if (!hasTsx) continue;

      const ownerKey = getOwnerFileKeyForComponent(kebab, syncState);
      if (!ownerKey || ownerKey === incomingFileKey || canvasByKebab.has(kebab)) {
        localFolders.add(kebab);
      }
    }
  }

  // 1. Check for DELETED components in local code:
  // Any component that exists on the Figma canvas (or was synced with Figma in .sync-state.json)
  // whose src/components/<kebab> folder was deleted (or whose <Pascal>Page was deleted after being synced)
  const candidateKnownKebabs = new Set([
    ...canvasByKebab.keys(),
    ...Array.from(stateByKebab.entries())
      .filter(([, entry]) => !String(entry.id).startsWith('local:') || entry.syncedToFigma === true)
      .map(([kebab]) => kebab)
  ]);

  for (const kebab of candidateKnownKebabs) {
    const pascal = codeGenerator.toPascalCase(kebab);
    const pageName = `${pascal}Page`;
    const pageExists = kebab === 'button'
      ? fs.existsSync(path.join(componentPagesDir, 'ButtonPage'))
      : fs.existsSync(path.join(componentPagesDir, pageName));
    const compFolderExists = localFolders.has(kebab);
    const wasTrackedInState = stateByKebab.has(kebab);

    if (!compFolderExists || (wasTrackedInState && !pageExists)) {
      const canvasComp = canvasByKebab.get(kebab);
      const stateEntry = stateByKebab.get(kebab);
      const targetNodeId = canvasComp?.id || (stateEntry && !String(stateEntry.id).startsWith('local:') ? stateEntry.id : null);
      const displayCompName = canvasComp?.name || stateEntry?.name || kebab;
      const figmaPageName = canvasComp?.pageName || stateEntry?.pageName || null;

      pendingChanges.push({
        id: targetNodeId || `delete:${kebab}`,
        slug: kebab,
        componentName: displayCompName,
        nodeId: targetNodeId,
        figmaPageName,
        pageName,
        action: 'delete',
        direction: 'code-to-figma',
        title: `Delete on Figma: ${displayCompName}`,
        summary: `${kebab}: remove from Figma canvas${figmaPageName ? ` (page "${figmaPageName}")` : ''} because it was deleted in local code`,
        details: [
          `Remove "${displayCompName}" component/frame${figmaPageName ? ` & page "${figmaPageName}"` : ''} from Figma canvas`,
          `Clean up any remaining references in src/components/index.ts & src/app/pages/component-ui/${pageName}`
        ],
        files: [
          `src/components/${kebab}/`,
          `src/app/pages/component-ui/${pageName}/`,
          'src/components/index.ts'
        ]
      });
    }
  }

  // 2. Check for ADDED or UPDATED components in local code
  for (const kebab of localFolders) {
    if (pendingChanges.some((p) => p.slug === kebab)) continue;

    const pascal = codeGenerator.toPascalCase(kebab);
    const pageName = `${pascal}Page`;
    const canvasComp = canvasByKebab.get(kebab);
    const stateEntry = stateByKebab.get(kebab);
    const parsedCode = codeParser.parseComponentDir(kebab);

    const isLocalOnlyComponent =
      !stateEntry ||
      stateEntry.syncedToFigma === false ||
      (stateEntry.source === 'code' && stateEntry.syncedToFigma !== true) ||
      (String(stateEntry.id || '').startsWith('local:') && stateEntry.syncedToFigma !== true);
    const missingFromProvidedCanvas =
      Array.isArray(payload.components) && payload.components.length > 0 && !canvasComp;

    if (isLocalOnlyComponent || missingFromProvidedCanvas) {
      pendingChanges.push({
        id: `create:${kebab}`,
        slug: kebab,
        componentName: pascal,
        nodeId: null,
        pageName,
        action: 'add',
        direction: 'code-to-figma',
        title: `Create on Figma: ${pascal} (${pageName})`,
        summary: `${kebab}: create new component "${pascal}" on Figma canvas from local code (src/components/${kebab}/ & ${pageName})`,
        details: [
          `Create "${pascal}" component on Figma canvas with styles from src/components/${kebab}/${kebab}.scss`,
          `Sync 5-file bundle (${kebab}.tsx, .types.ts, .scss, .dart, .md) & portal page ${pageName}`
        ],
        files: [
          `src/components/${kebab}/${kebab}.tsx`,
          `src/components/${kebab}/${kebab}.types.ts`,
          `src/components/${kebab}/${kebab}.scss`,
          `src/components/${kebab}/${kebab}.dart`,
          `src/components/${kebab}/${kebab}.md`,
          `src/app/pages/component-ui/${pageName}/${pageName}.tsx`
        ]
      });
      continue;
    }

    // Otherwise check if this component's code or resolved tokens changed compared to Figma / last snapshot
    const { changes, changedFiles } = inspectCodeVsFigmaComponentChanges(kebab, parsedCode, canvasComp, stateEntry);
    if (changes.length > 0) {
      const shortList = changes.slice(0, 2).join('; ');
      const extra = changes.length > 2 ? ` (+${changes.length - 2} more)` : '';
      pendingChanges.push({
        id: canvasComp?.id || parsedCode.nodeId || `update:${kebab}`,
        slug: kebab,
        componentName: canvasComp?.name || parsedCode.componentName || pascal,
        nodeId: canvasComp?.id || parsedCode.nodeId || null,
        pageName,
        action: 'update',
        direction: 'code-to-figma',
        title: `Update on Figma: ${kebab} (${changedFiles.map((f) => path.basename(f)).join(', ') || `${kebab}.scss`})`,
        summary: `${kebab}: update ${shortList}${extra} on Figma canvas`,
        details: changes,
        files: changedFiles.length > 0 ? changedFiles : [`src/components/${kebab}/${kebab}.scss`]
      });
    }
  }

  return pendingChanges;
}

/**
 * Snapshot a component's current local code hashes & file contents into .sync-state.json
 * so subsequent diffs can detect single-file edits and generate exact code diffs.
 */
function recordComponentCodeSnapshotInState(syncState, kebab, figmaMeta = {}) {
  if (!syncState || !kebab) return;
  hydrateMultiFileState(syncState);
  const bundle = readComponentBundleSnapshot(kebab);
  if (!bundle.exists) return;

  const sourceFileKey = figmaMeta.sourceFileKey || syncState.primaryFileKey || PRIMARY_FILE_KEY;
  const sourceFileName = figmaMeta.sourceFileName || syncState.files?.[sourceFileKey]?.fileName || 'Some Components';
  const fileSlug = figmaMeta.fileSlug || resolveEffectiveFileSlug({ fileName: sourceFileName }, sourceFileKey);

  let targetKey = figmaMeta.id || null;
  if (!targetKey) {
    for (const [id, entry] of Object.entries(syncState.components)) {
      if ((entry?.kebab || codeGenerator.toKebabCase(entry?.name || '')) === kebab) {
        targetKey = id;
        break;
      }
    }
  }
  if (!targetKey) targetKey = `local:${kebab}`;

  const existing = syncState.components[targetKey] || {};
  syncState.components[targetKey] = {
    ...existing,
    id: targetKey,
    name: figmaMeta.name || existing.name || bundle.pascal,
    kebab,
    type: figmaMeta.type || existing.type || 'COMPONENT_SET',
    pageName: figmaMeta.pageName || existing.pageName || 'Canvas',
    sourceFileKey,
    sourceFileName,
    fileSlug,
    syncedToFigma: figmaMeta.syncedToFigma !== undefined ? figmaMeta.syncedToFigma : existing.syncedToFigma,
    generated: true,
    updatedAt: new Date().toISOString(),
    codeCombinedHash: bundle.combinedHash,
    codeHashes: bundle.hashes,
    codeFilesSnapshot: {
      tsx: bundle.files.tsx,
      types: bundle.files.types,
      scss: bundle.files.scss,
      dart: bundle.files.dart
    }
  };

  const fileRec = ensureFileRecordInState(syncState, {
    fileKey: sourceFileKey,
    fileName: sourceFileName,
    fileSlug
  });
  if (!fileRec.componentSlugs.includes(kebab)) {
    fileRec.componentSlugs.push(kebab);
  }
}

module.exports = {
  PRIMARY_FILE_KEY,
  hashString,
  loadSyncState,
  saveSyncState,
  loadSyncHistory,
  saveSyncHistory,
  appendSyncHistoryEntries,
  loadSyncedPages,
  saveSyncedPages,
  upsertSyncedFigmaPage,
  removeSyncedFigmaPage,
  resolveEffectiveFileKey,
  resolveEffectiveFileSlug,
  hydrateMultiFileState,
  ensureFileRecordInState,
  getOwnerFileKeyForComponent,
  resolveIsolatedComponentSlug,
  resolveIsolatedScreenSlug,
  computeScreenHash,
  buildSyncableFigmaPages,
  readComponentBundleSnapshot,
  computeConciseDiff,
  inspectFigmaVsCodeComponentChanges,
  inspectTokenMapChanges,
  computeFigmaToCodeDiff,
  computeCodeToFigmaDiff,
  recordComponentCodeSnapshotInState
};

