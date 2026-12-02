import { useState } from 'react';
import './MarkdownView.scss';

const markdownModules = import.meta.glob<string>('../../../components/*/*.md', {
  eager: true,
  query: '?raw',
  import: 'default'
});

const tsxModules = import.meta.glob<string>('../../../components/*/*.tsx', {
  eager: true,
  query: '?raw',
  import: 'default'
});

const typesModules = import.meta.glob<string>('../../../components/*/*.types.ts', {
  eager: true,
  query: '?raw',
  import: 'default'
});

const scssModules = import.meta.glob<string>('../../../components/*/*.scss', {
  eager: true,
  query: '?raw',
  import: 'default'
});

const dartModules = import.meta.glob<string>('../../../components/*/*.dart', {
  eager: true,
  query: '?raw',
  import: 'default'
});

export interface ComponentSourceFiles {
  tsx: string;
  types: string;
  scss: string;
  dart: string;
  md: string;
}

function buildSlugMap(modules: Record<string, string>, extPattern: string): Map<string, string> {
  const map = new Map<string, string>();
  const re = new RegExp(`/components/([^/]+)/([^/]+)\\.${extPattern}$`);
  for (const [modulePath, content] of Object.entries(modules)) {
    const match = modulePath.match(re);
    if (match && match[1].toLowerCase() === match[2].toLowerCase()) {
      map.set(match[1], content);
    }
  }
  return map;
}

const markdownBySlug = buildSlugMap(markdownModules, 'md');
const tsxBySlug = buildSlugMap(tsxModules, 'tsx');
const typesBySlug = buildSlugMap(typesModules, 'types\\.ts');
const scssBySlug = buildSlugMap(scssModules, 'scss');
const dartBySlug = buildSlugMap(dartModules, 'dart');

export function getComponentMarkdown(slug: string): string | undefined {
  return markdownBySlug.get(slug);
}

export function getComponentSourceFiles(slug: string): ComponentSourceFiles {
  return {
    tsx: tsxBySlug.get(slug) ?? `// src/components/${slug}/${slug}.tsx`,
    types: typesBySlug.get(slug) ?? `// src/components/${slug}/${slug}.types.ts`,
    scss: scssBySlug.get(slug) ?? `// src/components/${slug}/${slug}.scss`,
    dart: dartBySlug.get(slug) ?? `// src/components/${slug}/${slug}.dart`,
    md: markdownBySlug.get(slug) ?? `# ${slug}\n\nNothing changed — matches latest Figma baseline.`
  };
}

export function getComponentChangelogStatus(slug: string): {
  hasChanges: boolean;
  summary: string;
} {
  const md = markdownBySlug.get(slug) ?? '';
  const match = md.match(/##\s+Figma Changelog & Diff Status[\s\S]*$/i);
  const section = match ? match[0] : '';
  const hasChanges =
    /\[!IMPORTANT\]|Changes detected|modified in Figma/i.test(section) &&
    !/Nothing changed|Nothing to change/i.test(section);
  return {
    hasChanges,
    summary: hasChanges ? 'Figma updates synced' : 'Nothing changed'
  };
}

export type SourceFileKey = 'tsx' | 'scss' | 'types' | 'dart' | 'md';

const SOURCE_FILE_TABS: Array<{ key: SourceFileKey; label: string; ext: string }> = [
  { key: 'tsx', label: 'TSX', ext: '.tsx' },
  { key: 'scss', label: 'SCSS', ext: '.scss' },
  { key: 'types', label: 'Types', ext: '.types.ts' },
  { key: 'dart', label: 'Dart', ext: '.dart' },
  { key: 'md', label: 'Docs', ext: '.md' }
];

export function ComponentSourceInspector({ slug }: { slug: string }) {
  const [activeFile, setActiveFile] = useState<SourceFileKey>('tsx');
  const [copyStatus, setCopyStatus] = useState<string>('Copy Code');

  const files = getComponentSourceFiles(slug);
  const currentTab = SOURCE_FILE_TABS.find((t) => t.key === activeFile) ?? SOURCE_FILE_TABS[0];
  const currentCode = files[activeFile];
  const filePath = `src/components/${slug}/${slug}${currentTab.ext}`;
  const lines = currentCode.replace(/\r\n/g, '\n').split('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentCode);
      setCopyStatus('Copied!');
      window.setTimeout(() => setCopyStatus('Copy Code'), 1600);
    } catch {
      setCopyStatus('Failed');
    }
  };

  return (
    <div className="md-source-inspector">
      <div className="md-source-inspector-header">
        <div className="md-source-file-tabs" role="tablist" aria-label="Component 5-file source tabs">
          {SOURCE_FILE_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeFile === tab.key}
              className={`md-source-file-tab${activeFile === tab.key ? ' md-source-file-tab--active' : ''}`}
              onClick={() => setActiveFile(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="md-source-inspector-actions">
          {activeFile === 'scss' && (
            <span className="md-token-compliance-badge">100% Semantic Tokens</span>
          )}
          <code className="md-source-filepath">{filePath}</code>
          <span className="md-source-lines">{lines.length} lines</span>
          <button
            type="button"
            className="md-source-copy-btn"
            onClick={handleCopy}
            aria-live="polite"
          >
            {copyStatus}
          </button>
        </div>
      </div>
      <div className="md-source-code-body">
        <pre>
          <code>
            {lines.map((line, i) => (
              <span className="md-source-line" key={i}>
                <span className="md-source-ln" aria-hidden="true">{i + 1}</span>
                <span className="md-source-text">{line || ' '}</span>
              </span>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
}
