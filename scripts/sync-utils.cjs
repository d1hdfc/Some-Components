'use strict';

/**
 * sync-utils.cjs — Shared master helpers for HDFC Figma <-> Code sync scripts.
 * Eliminates duplicate implementations across figma-sync-server, sync-diff-engine,
 * app-page-generator, screen-generator, and cli-sync.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const BALANCED_CSS_VALUE_RE_SRC = '(?:var\\((?:[^()]|\\([^()]*\\))*\\)|rgba?\\([^)]*\\)|[^,\\r\\n()])+';

const IGNORED_PAGES = new Set([
  'Variables',
  'Thumbnail',
  'Get started',
  'Changelog',
  'Understanding the version',
  '-------------',
  '---------',
  '------',
  '----------',
  'Colors',
  'Spatial tokens',
  'Grid & Columns',
  'Typography',
  'Global Size',
  'Accessibility',
  'Border',
  'Radius',
  'Gradient',
  'Elevation',
  'derpicated items',
  'global_token_architecture'
]);

const getStateFile = () => path.join(process.cwd(), '.sync-state.json');

function hashString(str) {
  return crypto.createHash('sha1').update(String(str || ''), 'utf8').digest('hex').slice(0, 12);
}

function readJsonSafe(filePath, fallback) {
  if (fs.existsSync(filePath)) {
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
      /* ignore corrupt JSON */
    }
  }
  return typeof fallback === 'function' ? fallback() : fallback;
}

function writeJsonSafe(filePath, data) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function writeFileIfChanged(filePath, content) {
  if (fs.existsSync(filePath) && fs.readFileSync(filePath, 'utf8') === content) {
    return false;
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
  return true;
}

function loadSyncState() {
  return readJsonSafe(getStateFile(), () => ({ version: null, components: {} }));
}

function saveSyncState(state) {
  return writeJsonSafe(getStateFile(), state);
}

function rgbObjToHex(rgb) {
  if (!rgb || typeof rgb.r !== 'number') return null;
  const toByte = (c) => Math.round(Math.max(0, Math.min(1, c || 0)) * 255);
  const toHex = (n) => n.toString(16).padStart(2, '0');
  return `#${toHex(toByte(rgb.r))}${toHex(toByte(rgb.g))}${toHex(toByte(rgb.b))}`.toUpperCase();
}

function colorsAreDifferent(hexA, hexB) {
  if (!hexA || !hexB) return false;
  const cleanA = hexA.replace('#', '').toUpperCase();
  const cleanB = hexB.replace('#', '').toUpperCase();
  if (cleanA === cleanB) return false;
  const rA = parseInt(cleanA.slice(0, 2), 16);
  const gA = parseInt(cleanA.slice(2, 4), 16);
  const bA = parseInt(cleanA.slice(4, 6), 16);
  const rB = parseInt(cleanB.slice(0, 2), 16);
  const gB = parseInt(cleanB.slice(2, 4), 16);
  const bB = parseInt(cleanB.slice(4, 6), 16);
  return Math.abs(rA - rB) > 2 || Math.abs(gA - gB) > 2 || Math.abs(bA - bB) > 2;
}

function parseVariantString(name) {
  const props = {};
  for (const part of String(name || '').split(',')) {
    const eq = part.indexOf('=');
    if (eq > 0) {
      props[part.slice(0, eq).trim().toLowerCase()] = part.slice(eq + 1).trim().toLowerCase();
    }
  }
  return props;
}

module.exports = {
  BALANCED_CSS_VALUE_RE_SRC,
  IGNORED_PAGES,
  hashString,
  readJsonSafe,
  writeJsonSafe,
  writeFileIfChanged,
  loadSyncState,
  saveSyncState,
  rgbObjToHex,
  colorsAreDifferent,
  parseVariantString
};

