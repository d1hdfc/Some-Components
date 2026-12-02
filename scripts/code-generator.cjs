'use strict';

const fs = require('node:fs');
const path = require('node:path');
const appPageGenerator = require('./app-page-generator.cjs');
const docsGenerator = require('./docs-generator.cjs');

const getComponentsDir = () => path.join(process.cwd(), 'src', 'components');
const getIndexFile = () => path.join(getComponentsDir(), 'index.ts');

/**
 * Universal Name Sanitizer for arbitrary designer layer names
 * (spaces, slashes, emojis, symbols, numbers, reserved JS/TS/Dart keywords)
 */
const JS_RESERVED_PASCAL = new Set([
  'Object', 'Array', 'Function', 'String', 'Number', 'Boolean', 'Symbol', 'Error',
  'Promise', 'RegExp', 'Default', 'Class', 'Return', 'Import', 'Export',
  'Void', 'Null', 'True', 'False', 'SwitchCase'
]);

const DART_RESERVED_KEYWORDS = new Set([
  'abstract', 'as', 'assert', 'async', 'await', 'base', 'break', 'case', 'catch',
  'class', 'const', 'continue', 'covariant', 'default', 'deferred', 'do', 'dynamic',
  'else', 'enum', 'export', 'extends', 'extension', 'external', 'factory', 'false',
  'final', 'finally', 'for', 'function', 'get', 'hide', 'if', 'implements', 'import',
  'in', 'interface', 'is', 'late', 'library', 'mixin', 'new', 'null', 'of', 'on',
  'operator', 'part', 'required', 'rethrow', 'return', 'sealed', 'set', 'show',
  'static', 'super', 'switch', 'sync', 'this', 'throw', 'true', 'try', 'type',
  'typedef', 'var', 'void', 'when', 'while', 'with', 'yield'
]);

function toKebabCase(str) {
  if (!str) return 'component';
  let result = String(str)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^[@_.]+/, '')
    .replace(/^\d+[\.\)\s_-]+/, '')
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z\d]+)/g, '$1-$2')
    .replace(/[\/\\&+|:,;._\s]+/g, '-')
    .replace(/[^a-zA-Z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();

  if (result.length > 48) {
    result = result.slice(0, 48).replace(/-+$/, '');
  }
  if (!result) return 'component';
  if (/^\d/.test(result)) {
    result = `comp-${result}`;
  }
  return result;
}

function toPascalCase(str) {
  if (!str) return 'Component';
  const kebab = toKebabCase(str);
  let result = kebab
    .split('-')
    .filter(Boolean)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join('');
  if (!result) return 'Component';
  if (/^\d/.test(result)) result = `Comp${result}`;
  if (JS_RESERVED_PASCAL.has(result)) result = `${result}Component`;
  return result;
}

function toSnakeCase(str) {
  return toKebabCase(str).replace(/-/g, '_');
}

function toSafeVariantKey(str) {
  const cleaned = String(str || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\/\\&+|:,;._\s]+/g, '-')
    .replace(/[^a-zA-Z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  if (!cleaned) return 'primary';
  return /^\d/.test(cleaned) ? `v-${cleaned}` : cleaned;
}

function toSafeDartEnumValue(str, fallback = 'standard') {
  let ident = toSafeVariantKey(str).replace(/-/g, '_');
  if (!ident || /^\d/.test(ident)) ident = `v_${ident || fallback}`;
  if (DART_RESERVED_KEYWORDS.has(ident)) ident = `${ident}Option`;
  return ident;
}

function sanitizeLabelText(str, fallback = 'Component') {
  const cleaned = String(str || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const safe = cleaned || fallback;
  return safe.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function sanitizeFileBranchName(fileName, fileKey = '') {
  const base = toKebabCase(fileName || fileKey || 'figma-file').replace(/^comp-/, '');
  return `sync/${base || 'figma-file'}`;
}

/**
 * Semantic token fallback resolvers for files that have NO local Figma Variables defined.
 * Always emits valid var(--...) references from src/tokens/variables/ (never raw px/hex).
 */
function mapRadiusToToken(px) {
  if (typeof px !== 'number' || Number.isNaN(px)) return 'var(--button-size-medium-radius, var(--layout-radius-sm))';
  const n = Math.round(px);
  if (n <= 0) return 'var(--layout-radius-3xs)';
  if (n <= 4) return 'var(--layout-radius-2xs)';
  if (n <= 6) return 'var(--layout-radius-xs)';
  if (n <= 10) return 'var(--layout-radius-sm)';
  if (n <= 14) return 'var(--layout-radius-md)';
  if (n <= 18) return 'var(--layout-radius-lg)';
  if (n <= 22) return 'var(--layout-radius-xl)';
  if (n <= 32) return 'var(--layout-radius-2xl)';
  return 'var(--layout-radius-full)';
}

function mapSpacingToToken(px) {
  if (typeof px !== 'number' || Number.isNaN(px)) return 'var(--button-size-medium-padding-x, var(--layout-spacing-lg))';
  const n = Math.round(px);
  if (n <= 0) return 'var(--global-scale-0)';
  if (n <= 2) return 'var(--layout-spacing-2xs)';
  if (n <= 6) return 'var(--layout-spacing-xs)';
  if (n <= 10) return 'var(--layout-spacing-sm)';
  if (n <= 14) return 'var(--layout-spacing-md)';
  if (n <= 18) return 'var(--layout-spacing-lg)';
  if (n <= 22) return 'var(--layout-spacing-xl)';
  if (n <= 26) return 'var(--layout-spacing-2xl)';
  if (n <= 30) return 'var(--layout-spacing-3xl)';
  if (n <= 36) return 'var(--layout-spacing-4xl)';
  return 'var(--layout-spacing-5xl)';
}

function mapFontSizeToToken(px) {
  if (typeof px !== 'number' || Number.isNaN(px)) return 'var(--button-size-medium-font-size, var(--font-size-paragraph-md))';
  const n = Math.round(px);
  if (n <= 11) return 'var(--font-size-paragraph-2xs)';
  if (n <= 12) return 'var(--font-size-paragraph-xsm)';
  if (n <= 13) return 'var(--font-size-paragraph-xs)';
  if (n <= 15) return 'var(--font-size-paragraph-sm)';
  if (n <= 17) return 'var(--font-size-paragraph-md)';
  if (n <= 19) return 'var(--font-size-paragraph-lg)';
  if (n <= 22) return 'var(--font-size-heading-h5)';
  if (n <= 26) return 'var(--font-size-heading-h4)';
  return 'var(--font-size-heading-h3)';
}

function parseVariantsAndProps(node) {
  const variants = new Set();
  const sizes = new Set();
  let defaultLabel = 'Component';

  if (node.componentPropertyDefinitions) {
    for (const [key, prop] of Object.entries(node.componentPropertyDefinitions)) {
      const lowerKey = key.toLowerCase();
      if (lowerKey.includes('variant') || lowerKey.includes('style') || lowerKey.includes('type')) {
        if (prop.variantOptions) {
          prop.variantOptions.forEach(opt => variants.add(toSafeVariantKey(opt)));
        }
      }
      if (lowerKey.includes('size')) {
        if (prop.variantOptions) {
          prop.variantOptions.forEach(opt => sizes.add(toSafeVariantKey(opt)));
        }
      }
      if (lowerKey.includes('label') && prop.defaultValue) {
        defaultLabel = String(prop.defaultValue);
      }
    }
  }

  // Scan children if it's a COMPONENT_SET
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      if (child.name && child.name.includes('=')) {
        const parts = child.name.split(',').map(s => s.trim());
        for (const part of parts) {
          const [k, v] = part.split('=').map(s => s.trim().toLowerCase());
          if ((k === 'style' || k === 'variant' || k === 'type') && v) {
            variants.add(toSafeVariantKey(v));
          }
          if (k === 'size' && v) {
            sizes.add(toSafeVariantKey(v));
          }
        }
      }
    }
  }

  if (variants.size === 0) {
    ['primary', 'secondary', 'tertiary', 'outlined'].forEach(value => variants.add(value));
  }
  if (sizes.size === 0) {
    ['small', 'medium', 'large'].forEach(value => sizes.add(value));
  }

  const sample = (node.children && node.children[0]) || node;
  const paddingLeft = sample.paddingLeft ?? 16;
  const paddingRight = sample.paddingRight ?? 16;
  const paddingTop = sample.paddingTop ?? 10;
  const paddingBottom = sample.paddingBottom ?? 10;
  const cornerRadius = sample.cornerRadius ?? 8;
  const height = sample.height ?? node.height ?? null;
  const gap = sample.itemSpacing ?? node.itemSpacing ?? null;
  const fontSize = sample.fontSize ?? node.fontSize ?? null;
  const backgroundColor = sample.backgroundColor?.hex ?? node.backgroundColor?.hex ?? null;
  const textColor = sample.textColor?.hex ?? node.textColor?.hex ?? null;
  const borderColor = sample.borderColor?.hex ?? node.borderColor?.hex ?? null;
  const layoutMode = sample.layoutMode === 'VERTICAL' ? 'column' : 'row';
  if (node.textContent && defaultLabel === 'Component') {
    defaultLabel = String(node.textContent);
  }

  return {
    variants: Array.from(variants),
    sizes: Array.from(sizes),
    defaultLabel,
    padding: {
      left: paddingLeft,
      right: paddingRight,
      top: paddingTop,
      bottom: paddingBottom
    },
    cornerRadius,
    height,
    gap,
    fontSize,
    backgroundColor,
    textColor,
    borderColor,
    layoutMode
  };
}

/**
 * Generate React Types (<component-name>.types.ts)
 */
function generateReactTypes(pascalName, kebabName, meta) {
  const isButton = kebabName.includes('button') || pascalName.toLowerCase().includes('button');
  const htmlAttrType = isButton
    ? 'React.ButtonHTMLAttributes<HTMLButtonElement>'
    : 'React.HTMLAttributes<HTMLDivElement>';
  const variantType = meta.variants.map(v => `'${v}'`).join(' | ') || "'primary' | 'secondary'";
  const sizeType = meta.sizes.map(s => `'${s}'`).join(' | ') || "'small' | 'medium' | 'large'";

  return `// Generated from Figma by scripts/code-generator.cjs.
import type React from 'react';

export type ${pascalName}Variant = ${variantType};
export type ${pascalName}Size = ${sizeType};

export interface ${pascalName}Props extends ${htmlAttrType} {
  children?: React.ReactNode;
  variant?: ${pascalName}Variant;
  size?: ${pascalName}Size;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  className?: string;
}
`;
}

/**
 * Generate React Component (<component-name>.tsx)
 */
function generateReactComponent(pascalName, kebabName, meta) {
  const isButton = kebabName.includes('button') || pascalName.toLowerCase().includes('button');
  const defaultVariant = meta.variants[0] || 'primary';
  const defaultSize = meta.sizes.includes('medium') ? 'medium' : meta.sizes[0] || 'medium';

  return `// Generated from Figma by scripts/code-generator.cjs.
import React from 'react';
import type { ${pascalName}Props } from './${kebabName}.types';
import './${kebabName}.scss';

const cx = (...parts: Array<string | false | undefined>) => parts.filter(Boolean).join(' ');

export const ${pascalName}: React.FC<${pascalName}Props> = ({
  children = '${sanitizeLabelText(meta.defaultLabel, pascalName)}',
  size = '${defaultSize}',
  variant = '${defaultVariant}',
  disabled = false,
  loading = false,
  fullWidth = false,
  className,
  ...rest
}) => {
  const isDisabled = disabled || loading;

  const combinedClasses = cx(
    'ui-${kebabName}',
    \`ui-${kebabName}--\${size}\`,
    \`ui-${kebabName}--\${variant}\`,
    fullWidth && 'ui-${kebabName}--full-width',
    isDisabled && 'ui-${kebabName}--disabled',
    loading && 'ui-${kebabName}--loading',
    className
  );

  return (
    <${isButton ? 'button' : 'div'}
      {...rest}
      className={combinedClasses}
      ${isButton ? 'disabled={isDisabled}' : 'aria-disabled={isDisabled || undefined}'}
      aria-busy={loading || undefined}
    >
      {loading && <span className="ui-${kebabName}__spinner" aria-hidden="true" />}
      <span className="ui-${kebabName}__content">{children}</span>
    </${isButton ? 'button' : 'div'}>
  );
};

export default ${pascalName};
`;
}

/**
 * Generate SCSS (<component-name>.scss) using exclusively semantic token variables
 * from src/tokens/variables/ with graceful fallbacks when external Figma files have
 * no local Variables defined.
 */
function generateScss(pascalName, kebabName, meta) {
  const { layoutMode } = meta;
  const mediumRadiusToken = mapRadiusToToken(meta.cornerRadius);
  const mediumPaddingToken = mapSpacingToToken(meta.padding?.left ?? meta.padding?.right);
  const mediumGapToken = mapSpacingToToken(meta.gap ?? 8);
  const mediumFontToken = mapFontSizeToToken(meta.fontSize);

  const extraVariants = (Array.isArray(meta.variants) ? meta.variants : [])
    .filter((v) => !['primary', 'secondary', 'tertiary', 'outlined'].includes(v))
    .slice(0, 12);

  const extraVariantEntries = extraVariants.map((v) => {
    let bg = 'var(--surface-primary-base)';
    let fg = 'var(--text-static)';
    let bd = 'var(--surface-root-opacity)';
    let hoverBg = 'var(--surface-primary-dark)';
    if (/danger|error|destructive|red/i.test(v)) {
      bg = 'var(--surface-error-base)';
      hoverBg = 'var(--surface-error-dark)';
    } else if (/success|positive|green/i.test(v)) {
      bg = 'var(--surface-success-base)';
      hoverBg = 'var(--surface-success-dark)';
    } else if (/warn|caution|orange|amber/i.test(v)) {
      bg = 'var(--surface-warning-base)';
      hoverBg = 'var(--surface-warning-dark)';
    } else if (/info|accent|violet|purple/i.test(v)) {
      bg = 'var(--surface-info-base)';
      hoverBg = 'var(--surface-info-dark)';
    } else if (/ghost|link|text|subtle|neutral|white|light/i.test(v)) {
      bg = 'var(--cards-neutral-subtle)';
      fg = 'var(--text-strong)';
      bd = 'var(--border-default)';
      hoverBg = 'var(--cards-neutral-moderate)';
    }
    return `,\n  ${v}: (\n    background: ${bg},\n    foreground: ${fg},\n    border: ${bd},\n    hover-background: ${hoverBg}\n  )`;
  }).join('');

  return `@use 'sass:map';

$${kebabName}-sizes: (
  small: (
    height: var(--button-size-small-height, var(--layout-size-4xl)),
    padding: var(--button-size-small-padding-x, var(--layout-spacing-md)),
    radius: var(--button-size-small-radius, var(--layout-radius-xs)),
    gap: var(--button-size-small-gap, var(--layout-spacing-xs)),
    font-size: var(--button-size-small-font-size, var(--font-size-paragraph-xsm)),
    line-height: var(--font-line-height-paragraph-xsm)
  ),
  medium: (
    height: var(--button-size-medium-height, var(--layout-size-5xl)),
    padding: var(--button-size-medium-padding-x, ${mediumPaddingToken}),
    radius: var(--button-size-medium-radius, ${mediumRadiusToken}),
    gap: var(--button-size-medium-gap, ${mediumGapToken}),
    font-size: var(--button-size-medium-font-size, ${mediumFontToken}),
    line-height: var(--font-line-height-paragraph-md)
  ),
  large: (
    height: var(--button-size-large-height, var(--layout-size-6xl)),
    padding: var(--button-size-large-padding-x, var(--layout-spacing-xl)),
    radius: var(--button-size-large-radius, var(--layout-radius-md)),
    gap: var(--button-size-large-gap, var(--layout-spacing-sm)),
    font-size: var(--button-size-large-font-size, var(--font-size-paragraph-lg)),
    line-height: var(--font-line-height-paragraph-lg)
  )
);

$${kebabName}-variants: (
  primary: (
    background: var(--button-primary-background-color-default, var(--surface-primary-base)),
    foreground: var(--button-primary-foreground-color-static, var(--text-static)),
    border: var(--surface-root-opacity),
    hover-background: var(--button-primary-background-color-hover, var(--surface-primary-dark))
  ),
  secondary: (
    background: var(--button-secondary-background-color-default, var(--cards-neutral-subtle)),
    foreground: var(--button-secondary-foreground-color-default, var(--text-strong)),
    border: var(--button-secondary-border-color-default, var(--border-default)),
    hover-background: var(--button-secondary-background-color-hover, var(--cards-neutral-moderate))
  ),
  tertiary: (
    background: var(--button-tertiary-background-color-default, var(--surface-root-opacity)),
    foreground: var(--button-tertiary-foreground-color-default, var(--text-primary)),
    border: var(--surface-root-opacity),
    hover-background: var(--button-tertiary-background-color-hover, var(--cards-primary-subtle))
  ),
  outlined: (
    background: var(--surface-root-opacity),
    foreground: var(--color-interactive-primary, var(--surface-primary-base)),
    border: var(--color-border-subtle, var(--border-default)),
    hover-background: var(--button-secondary-background-color-hover, var(--cards-neutral-subtle))
  )${extraVariantEntries}
);

.ui-${kebabName} {
  display: inline-flex;
  flex-direction: ${layoutMode};
  align-items: center;
  justify-content: center;
  gap: ${mediumGapToken};
  box-sizing: border-box;
  font-family: var(--font-family-inter);
  font-weight: var(--font-weight-500);
  text-decoration: none;
  cursor: pointer;
  border: var(--button-size-border-width, var(--layout-border-xs)) solid var(--surface-root-opacity);
  border-radius: ${mediumRadiusToken};
  transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease;
  user-select: none;
  outline: none;

  &__content {
    display: inline-flex;
    align-items: center;
    gap: var(--global-scale-75);
  }

  &__spinner {
    width: var(--global-scale-175);
    height: var(--global-scale-175);
    border: var(--global-scale-25) solid currentColor;
    border-right-color: var(--surface-root-opacity);
    border-radius: var(--layout-radius-full);
    animation: ui-${kebabName}-spin 0.75s linear infinite;
  }

  @each $size, $props in $${kebabName}-sizes {
    &--#{$size} {
      min-height: map.get($props, height);
      font-size: map.get($props, font-size);
      line-height: map.get($props, line-height);
      padding: var(--global-scale-100) map.get($props, padding);
      border-radius: map.get($props, radius);
      gap: map.get($props, gap);
    }
  }

  @each $variant, $props in $${kebabName}-variants {
    &--#{$variant} {
      background-color: map.get($props, background);
      color: map.get($props, foreground);
      border-color: map.get($props, border);

      &:hover:not(.ui-${kebabName}--disabled) {
        background-color: map.get($props, hover-background);
      }
    }
  }

  &--full-width {
    width: 100%;
    display: flex;
  }

  &--disabled {
    opacity: 0.55;
    cursor: not-allowed;
    pointer-events: none;
  }
}

@keyframes ui-${kebabName}-spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
`;
}

/**
 * Generate Flutter Widget (<component-name>.dart)
 */
function generateFlutterWidget(pascalName, kebabName, meta) {
  const { padding, cornerRadius } = meta;
  const widgetClass = `UI${pascalName}`;
  const variantEnum = `${widgetClass}Variant`;
  const sizeEnum = `${widgetClass}Size`;

  const variantIdents = Array.from(new Set(
    (meta.variants.length ? meta.variants : ['primary', 'secondary', 'tertiary'])
      .map((v) => toSafeDartEnumValue(v, 'primary'))
  ));
  const sizeIdents = Array.from(new Set(
    (meta.sizes.length ? meta.sizes : ['small', 'medium', 'large'])
      .map((s) => toSafeDartEnumValue(s, 'medium'))
  ));

  const variantCases = variantIdents.join(', ');
  const sizeCases = sizeIdents.join(', ');
  const defaultVariantIdent = variantIdents[0] || 'primary';
  const defaultSizeIdent = sizeIdents.includes('medium') ? 'medium' : (sizeIdents[0] || 'medium');
  const smallSizeIdent = sizeIdents.includes('small') ? 'small' : sizeIdents[0];
  const hasLargeSize = sizeIdents.includes('large');
  const hasSecondaryVariant = variantIdents.includes('secondary');
  const hasOutlinedVariant = variantIdents.includes('outlined');
  const safeDartLabel = sanitizeLabelText(meta.defaultLabel, pascalName);

  return `import 'package:flutter/material.dart';

enum ${variantEnum} { ${variantCases} }
enum ${sizeEnum} { ${sizeCases} }

/// Auto-generated Flutter widget for [${pascalName}] from Figma.
class ${widgetClass} extends StatelessWidget {
  final String label;
  final Widget? child;
  final VoidCallback? onPressed;
  final ${variantEnum} variant;
  final ${sizeEnum} size;
  final bool isDisabled;
  final bool isLoading;
  final bool isFullWidth;
  final Widget? leadingIcon;
  final Widget? trailingIcon;

  const ${widgetClass}({
    Key? key,
    this.label = '${safeDartLabel}',
    this.child,
    this.onPressed,
    this.variant = ${variantEnum}.${defaultVariantIdent},
    this.size = ${sizeEnum}.${defaultSizeIdent},
    this.isDisabled = false,
    this.isLoading = false,
    this.isFullWidth = false,
    this.leadingIcon,
    this.trailingIcon,
  }) : super(key: key);

  EdgeInsets _getPadding() {
    switch (size) {
      case ${sizeEnum}.${smallSizeIdent}:
        return const EdgeInsets.symmetric(horizontal: ${Math.max(8, Math.round(padding.right * 0.7))}, vertical: ${Math.max(4, Math.round(padding.top * 0.7))});${hasLargeSize ? `
      case ${sizeEnum}.large:
        return const EdgeInsets.symmetric(horizontal: ${Math.round(padding.right * 1.3)}, vertical: ${Math.round(padding.top * 1.3)});` : ''}
      default:
        return const EdgeInsets.symmetric(horizontal: ${padding.right}.0, vertical: ${padding.top}.0);
    }
  }

  Color _getBackgroundColor(BuildContext context) {
    if (variant == ${variantEnum}.${defaultVariantIdent}) {
      return const Color(0xFF0C2340);
    }
    return Colors.transparent;
  }

  Color _getTextColor(BuildContext context) {
    if (variant == ${variantEnum}.${defaultVariantIdent}) {
      return Colors.white;
    }
    return const Color(0xFF0C2340);
  }

  BorderSide _getBorderSide(BuildContext context) {${hasSecondaryVariant ? `
    if (variant == ${variantEnum}.secondary) {
      return const BorderSide(color: Color(0xFFD1D5DB), width: 1.0);
    }` : ''}${hasOutlinedVariant ? `
    if (variant == ${variantEnum}.outlined) {
      return const BorderSide(color: Color(0xFF0C2340), width: 1.5);
    }` : ''}
    return BorderSide.none;
  }

  @override
  Widget build(BuildContext context) {
    final effectiveEnabled = !isDisabled && !isLoading;
    final content = Row(
      mainAxisSize: isFullWidth ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (isLoading)
          const Padding(
            padding: EdgeInsets.only(right: 8.0),
            child: SizedBox(
              width: 16,
              height: 16,
              child: CircularProgressIndicator(strokeWidth: 2.0),
            ),
          )
        else if (leadingIcon != null)
          Padding(
            padding: const EdgeInsets.only(right: 6.0),
            child: leadingIcon!,
          ),
        child ??
            Text(
              label,
              style: TextStyle(
                color: _getTextColor(context),
                fontWeight: FontWeight.w600,
              ),
            ),
        if (trailingIcon != null && !isLoading)
          Padding(
            padding: const EdgeInsets.only(left: 6.0),
            child: trailingIcon!,
          ),
      ],
    );

    return Opacity(
      opacity: effectiveEnabled ? 1.0 : 0.5,
      child: Material(
        color: _getBackgroundColor(context),
        borderRadius: BorderRadius.circular(${cornerRadius}.0),
        child: InkWell(
          onTap: effectiveEnabled ? onPressed : null,
          borderRadius: BorderRadius.circular(${cornerRadius}.0),
          child: Container(
            padding: _getPadding(),
            decoration: BoxDecoration(
              border: Border.fromBorderSide(_getBorderSide(context)),
              borderRadius: BorderRadius.circular(${cornerRadius}.0),
            ),
            child: content,
          ),
        ),
      ),
    );
  }
}
`;
}

/**
 * Clean up any extra/non-standard files inside a component directory so only
 * the canonical files remain: the 4 code files (<kebab>.dart, <kebab>.scss, <kebab>.tsx,
 * <kebab>.types.ts) plus the optional Figma docs file (<kebab>.md).
 * Also normalizes internal relative imports (.types / .scss) to lowercase and updates git index casing.
 */
function enforceFourFileStructure(componentDir, kebabName) {
  if (!fs.existsSync(componentDir)) return;
  const allowed = new Set([
    `${kebabName}.dart`,
    `${kebabName}.scss`,
    `${kebabName}.tsx`,
    `${kebabName}.types.ts`,
    `${kebabName}.md`
  ]);
  for (const file of fs.readdirSync(componentDir)) {
    const lowerFile = file.toLowerCase();
    if (allowed.has(lowerFile) && file !== lowerFile) {
      const srcPath = path.join(componentDir, file);
      const tmpPath = path.join(componentDir, `${lowerFile}.__case_tmp__`);
      const dstPath = path.join(componentDir, lowerFile);
      try {
        const { execFileSync } = require('node:child_process');
        execFileSync('git', ['mv', '-f', srcPath, tmpPath], { stdio: 'ignore' });
        execFileSync('git', ['mv', '-f', tmpPath, dstPath], { stdio: 'ignore' });
      } catch {
        if (fs.existsSync(srcPath)) fs.renameSync(srcPath, tmpPath);
        if (fs.existsSync(tmpPath)) fs.renameSync(tmpPath, dstPath);
      }
    } else if (!allowed.has(file)) {
      fs.rmSync(path.join(componentDir, file), { recursive: true, force: true });
    }
  }

  // Ensure internal relative imports inside <kebab>.tsx use lowercase './<kebab>.types' and './<kebab>.scss'
  // and synchronize component/props PascalCase symbol names with toPascalCase(kebabName)
  const pascalName = toPascalCase(kebabName);
  const typesPath = path.join(componentDir, `${kebabName}.types.ts`);
  if (fs.existsSync(typesPath)) {
    const typesSrc = fs.readFileSync(typesPath, 'utf8');
    const hasExactProps = new RegExp(`\\b${pascalName}Props\\b`).test(typesSrc);
    if (!hasExactProps) {
      const updatedTypes = typesSrc.replace(
        new RegExp(`\\b(${pascalName})(Props|Variant|Size|State|VisualType)\\b`, 'gi'),
        (_, _prefix, suffix) => `${pascalName}${suffix}`
      );
      if (updatedTypes !== typesSrc) {
        fs.writeFileSync(typesPath, updatedTypes, 'utf8');
      }
    }
  }

  const tsxPath = path.join(componentDir, `${kebabName}.tsx`);
  if (fs.existsSync(tsxPath)) {
    const src = fs.readFileSync(tsxPath, 'utf8');
    let updated = src
      .replace(new RegExp(`(['"])\\./${kebabName}\\.types(['"])`, 'gi'), `$1./${kebabName}.types$2`)
      .replace(new RegExp(`(['"])\\./${kebabName}\\.scss(['"])`, 'gi'), `$1./${kebabName}.scss$2`);

    const hasExactComp = new RegExp(`export\\s+(?:const|function)\\s+${pascalName}\\b|export\\s*\\{[^}]*\\b${pascalName}\\b`).test(updated);
    if (!hasExactComp) {
      updated = updated
        .replace(
          new RegExp(`\\b(${pascalName})(Props|Variant|Size|State|VisualType)\\b`, 'gi'),
          (_, _prefix, suffix) => `${pascalName}${suffix}`
        )
        .replace(
          new RegExp(`((?:export\\s+)?(?:const|function)\\s+|export\\s+default\\s+)(${pascalName})\\b`, 'gi'),
          (_, kw) => `${kw}${pascalName}`
        );
    }

    if (updated !== src) {
      fs.writeFileSync(tsxPath, updated, 'utf8');
    }
  }

  const dartPath = path.join(componentDir, `${kebabName}.dart`);
  if (fs.existsSync(dartPath)) {
    const dartSrc = fs.readFileSync(dartPath, 'utf8');
    const updatedDart = dartSrc.replace(new RegExp(`\\bUI${pascalName}\\b`, 'gi'), `UI${pascalName}`);
    if (updatedDart !== dartSrc) {
      fs.writeFileSync(dartPath, updatedDart, 'utf8');
    }
  }
}

/**
 * Add or update export in src/components/index.ts
 */
function ensureExportInIndex(pascalName, folder) {
  const indexFile = getIndexFile();
  const componentsDir = getComponentsDir();
  if (!fs.existsSync(indexFile) || !folder || folder === 'assets') return;
  let content = fs.readFileSync(indexFile, 'utf8');

  // Verify the component folder and .tsx file actually exist before adding an export
  const tsxFile = path.join(componentsDir, folder, `${folder}.tsx`);
  if (!fs.existsSync(tsxFile)) return;

  const alreadyHasFolder = new RegExp(`['"]\\./${folder}/${folder}(?:\\.types)?['"]`).test(content);
  const alreadyHasSymbol = new RegExp(`\\b${pascalName}\\b`).test(content);
  if (!alreadyHasFolder && !alreadyHasSymbol) {
    const exportLine = `export { ${pascalName} } from './${folder}/${folder}'`;
    content = content.replace(/\s*$/, '') + `\n\n${exportLine}\nexport type { ${pascalName}Props } from './${folder}/${folder}.types'\n`;
    fs.writeFileSync(indexFile, content, 'utf8');
    console.log(`[CodeGenerator] Added export for ${pascalName} to src/components/index.ts`);
  }
}

/**
 * Remove all exports (single-line and multi-line value & type exports) for a component from src/components/index.ts
 */
function removeExportFromIndex(pascalName, folder) {
  const indexFile = getIndexFile();
  if (!fs.existsSync(indexFile)) return;
  const original = fs.readFileSync(indexFile, 'utf8');
  let content = original;

  const escapedFolder = String(folder || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedPascal = String(pascalName || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  if (escapedFolder) {
    // Remove single-line and multi-line export blocks referencing './<folder>/...'
    const folderExportRe = new RegExp(
      `^[ \\t]*export\\s+(?:type\\s+)?\\{[^}]*\\}\\s*from\\s*['"]\\./${escapedFolder}(?:/[^'"]*)?['"];?[ \\t]*\\r?\\n?`,
      'gm'
    );
    content = content.replace(folderExportRe, '');
  }

  if (escapedPascal) {
    // Also remove any single-line export referencing { <PascalName> } or { <PascalName>Props }
    const symbolExportRe = new RegExp(
      `^[ \\t]*export\\s+(?:type\\s+)?\\{\\s*${escapedPascal}(?:Props)?(?:\\s+as\\s+\\w+)?\\s*\\}\\s*from\\s*['"][^'"]+['"];?[ \\t]*\\r?\\n?`,
      'gm'
    );
    content = content.replace(symbolExportRe, '');
  }

  content = content.replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';

  if (content !== original) {
    fs.writeFileSync(indexFile, content, 'utf8');
    console.log(`[CodeGenerator] Removed export for ${pascalName || folder} from src/components/index.ts`);
  }
}

/**
 * Extract all named exports declared in a .tsx or .types.ts file
 */
function extractExportedSymbols(filePath) {
  const symbols = new Set();
  if (!fs.existsSync(filePath)) return symbols;
  const src = fs.readFileSync(filePath, 'utf8');

  const declRe = /\bexport\s+(?:const|let|var|function|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/g;
  let m;
  while ((m = declRe.exec(src)) !== null) {
    symbols.add(m[1]);
  }

  const listRe = /\bexport\s+(?:type\s+)?\{([^}]*)\}/g;
  while ((m = listRe.exec(src)) !== null) {
    for (const part of m[1].split(',')) {
      const cleaned = part.replace(/^\s*type\s+/, '').trim();
      if (!cleaned) continue;
      const asMatch = cleaned.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
      symbols.add(asMatch ? asMatch[2] : cleaned);
    }
  }
  return symbols;
}

/**
 * Build-time safety check & sanitizer for src/components/index.ts and src/components/library.scss:
 * - Normalizes any './<folder>/<File>' path to lowercase './<folder>/<folder>' (or './<folder>/<folder>.types')
 * - Synchronizes exported symbol casing in index.ts with actual exports in <folder>.tsx / <folder>.types.ts
 * - Strips any export statements whose target folder/file does not exist on disk
 * - Strips any @use statements in src/components/library.scss whose target .scss file does not exist
 */
function sanitizeComponentIndex() {
  const indexFile = getIndexFile();
  const componentsDir = getComponentsDir();
  if (fs.existsSync(indexFile)) {
    const original = fs.readFileSync(indexFile, 'utf8');
    let content = original;
    let removedCount = 0;
    let normalizedCount = 0;

    const exportBlockRe = /^[ \t]*export\s+(type\s+)?\{([^}]*)\}\s*from\s*(['"])(\.\/([^/'"]+)(?:\/([^'"]+))?)\3;?[ \t]*\r?\n?/gm;
    content = content.replace(exportBlockRe, (fullMatch, typeKw, specifiersBlock, quote, relPath, rawFolder, rawSubpath) => {
      const folder = toKebabCase(rawFolder);
      if (folder === 'assets') {
        removedCount++;
        return '';
      }
      const compDir = path.join(componentsDir, folder);
      if (!fs.existsSync(compDir) || !fs.statSync(compDir).isDirectory()) {
        removedCount++;
        return '';
      }

      enforceFourFileStructure(compDir, folder);

      const isTypesImport = Boolean(rawSubpath && /\.types$/i.test(rawSubpath));
      const expectedTargetFile = isTypesImport
        ? path.join(compDir, `${folder}.types.ts`)
        : path.join(compDir, `${folder}.tsx`);

      if (!fs.existsSync(expectedTargetFile)) {
        removedCount++;
        return '';
      }

      const availableSymbols = extractExportedSymbols(expectedTargetFile);
      const lowerToExact = new Map();
      for (const sym of availableSymbols) {
        lowerToExact.set(sym.toLowerCase(), sym);
      }

      let updatedBlock = fullMatch;
      const specifiers = specifiersBlock.split(',').map(s => s.trim()).filter(Boolean);
      let blockSymbolChanged = false;
      for (const spec of specifiers) {
        const asParts = spec.match(/^([A-Za-z_$][\w$]*)(\s+as\s+[A-Za-z_$][\w$]*)?$/);
        if (!asParts) continue;
        const importedSym = asParts[1];
        if (!availableSymbols.has(importedSym)) {
          const exactSym = lowerToExact.get(importedSym.toLowerCase());
          if (exactSym && exactSym !== importedSym) {
            updatedBlock = updatedBlock.replace(
              new RegExp(`\\b${importedSym}\\b`),
              exactSym
            );
            blockSymbolChanged = true;
          }
        }
      }
      if (blockSymbolChanged) {
        normalizedCount++;
      }

      const canonicalRelPath = isTypesImport
        ? `./${folder}/${folder}.types`
        : `./${folder}/${folder}`;

      if (relPath !== canonicalRelPath) {
        normalizedCount++;
        updatedBlock = updatedBlock.replace(`${quote}${relPath}${quote}`, `${quote}${canonicalRelPath}${quote}`);
      }
      return updatedBlock;
    });

    content = content.replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
    if (content !== original) {
      fs.writeFileSync(indexFile, content, 'utf8');
      console.log(`[IndexValidator] Sanitized src/components/index.ts (removed ${removedCount} missing export(s), normalized ${normalizedCount} path(s)/symbol(s))`);
    }

    // Ensure every existing component folder in src/components/ is exported in src/components/index.ts
    if (fs.existsSync(componentsDir)) {
      for (const entry of fs.readdirSync(componentsDir, { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.name === 'assets') continue;
        const folder = toKebabCase(entry.name);
        const compDir = path.join(componentsDir, folder);
        enforceFourFileStructure(compDir, folder);
        ensureExportInIndex(toPascalCase(folder), folder);
      }
    }
  }

  const libScss = path.join(componentsDir, 'library.scss');
  if (fs.existsSync(libScss)) {
    const originalLib = fs.readFileSync(libScss, 'utf8');
    const validLines = originalLib.split(/\r?\n/).filter((line) => {
      const m = line.match(/^\s*@use\s+['"]\.\/([^/'"]+)\/([^'"]+)['"]/);
      if (!m) return true;
      const folder = m[1];
      const scssFile = path.join(componentsDir, folder, `${folder}.scss`);
      return fs.existsSync(scssFile);
    });
    const updatedLib = validLines.join('\n').trimEnd() + '\n';
    if (updatedLib !== originalLib) {
      fs.writeFileSync(libScss, updatedLib, 'utf8');
      console.log('[IndexValidator] Cleaned missing component @use rules from src/components/library.scss');
    }
  }

  // Ensure git index tracks lowercase filenames under src/components/<folder>/<file> for Linux CI builds
  try {
    const { execFileSync } = require('node:child_process');
    const tracked = execFileSync('git', ['ls-files', 'src/components'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean);
    for (const rel of tracked) {
      const parts = rel.split('/');
      if (parts.length !== 3) continue;
      const [, folderPart, filePart] = parts;
      const lowerFolder = folderPart.toLowerCase();
      const lowerFile = filePart.toLowerCase();
      if (folderPart !== lowerFolder || filePart !== lowerFile) {
        const lowerRel = `src/components/${lowerFolder}/${lowerFile}`;
        const tmpRel = `src/components/${lowerFolder}/${lowerFile}.__gitcase_tmp__`;
        if (fs.existsSync(path.join(process.cwd(), rel))) {
          execFileSync('git', ['mv', '-f', rel, tmpRel], { stdio: 'ignore' });
          execFileSync('git', ['mv', '-f', tmpRel, lowerRel], { stdio: 'ignore' });
        }
      }
    }
  } catch {
    // Ignore if git is unavailable or not a git repository
  }
}

/**
 * Ensure @use './<folder>/<folder>'; is present in src/components/library.scss
 */
function ensureInLibraryScss(folder) {
  const libScss = path.join(getComponentsDir(), 'library.scss');
  if (!fs.existsSync(libScss) || !folder || folder === 'assets') return;
  const content = fs.readFileSync(libScss, 'utf8');
  if (!content.includes(`./${folder}/${folder}`)) {
    const updated = content.replace(/\s*$/, '') + `\n@use './${folder}/${folder}';\n`;
    fs.writeFileSync(libScss, updated, 'utf8');
  }
}

/**
 * Remove @use './<folder>/<folder>'; from src/components/library.scss if present
 */
function removeFromLibraryScss(folder) {
  const libScss = path.join(getComponentsDir(), 'library.scss');
  if (!fs.existsSync(libScss)) return;
  const content = fs.readFileSync(libScss, 'utf8');
  const lines = content.split('\n').filter(line => !line.includes(`./${folder}/${folder}`));
  if (lines.length !== content.split('\n').length) {
    fs.writeFileSync(libScss, lines.join('\n'), 'utf8');
  }
}

/**
 * Main entry: Generate strictly the 4 files (<kebab>.dart, <kebab>.scss, <kebab>.tsx, <kebab>.types.ts)
 */
function generateComponentFiles(figmaNode, options = {}) {
  const rawName = figmaNode.name || 'Component';
  const kebabName = options.targetSlug ? toKebabCase(options.targetSlug) : toKebabCase(rawName);
  const pascalName = toPascalCase(kebabName);
  if (kebabName === 'assets') return null;

  const componentDir = path.join(getComponentsDir(), kebabName);
  fs.mkdirSync(componentDir, { recursive: true });

  const meta = parseVariantsAndProps(figmaNode);

  const tsxPath = path.join(componentDir, `${kebabName}.tsx`);
  const typesPath = path.join(componentDir, `${kebabName}.types.ts`);
  const scssPath = path.join(componentDir, `${kebabName}.scss`);
  const flutterPath = path.join(componentDir, `${kebabName}.dart`);

  if (!options.preserveExistingReact || !fs.existsSync(tsxPath)) {
    fs.writeFileSync(tsxPath, generateReactComponent(pascalName, kebabName, meta), 'utf8');
  }
  if (!options.preserveExistingReact || !fs.existsSync(typesPath)) {
    fs.writeFileSync(typesPath, generateReactTypes(pascalName, kebabName, meta), 'utf8');
  }
  if (!options.preserveExistingReact || !fs.existsSync(scssPath)) {
    fs.writeFileSync(scssPath, generateScss(pascalName, kebabName, meta), 'utf8');
  }
  ensureExportInIndex(pascalName, kebabName);
  ensureInLibraryScss(kebabName);

  fs.writeFileSync(flutterPath, generateFlutterWidget(pascalName, kebabName, meta), 'utf8');
  const docsResult = docsGenerator.writeComponentDocs(
    options.targetSlug ? { ...figmaNode, targetSlug: kebabName } : figmaNode
  ).result;
  if (docsResult) {
    console.log(`[DocsSync] ${docsResult.toUpperCase()}: src/components/${kebabName}/${kebabName}.md`);
  }

  enforceFourFileStructure(componentDir, kebabName);
  const pageName = appPageGenerator.ensureSingleComponentPage(kebabName) || `${pascalName}Page`;
  appPageGenerator.syncAppComponentPages();

  console.log(`[CodeGenerator] Generated 5-file component (${kebabName}.tsx, .types.ts, .scss, .dart, .md) in ${componentDir} & page src/app/pages/component-ui/${pageName}`);

  return {
    componentName: pascalName,
    folder: kebabName,
    pageName,
    files: {
      react: tsxPath,
      types: typesPath,
      scss: scssPath,
      flutter: flutterPath
    }
  };
}

/**
 * Delete a component from code (removes src/components/<kebab>/, exports in src/components/index.ts,
 * @use in src/components/library.scss, docs snapshot, and src/app/pages/component-ui/<PageName>Page/)
 */
function deleteComponentFiles(rawName) {
  const kebabName = toKebabCase(rawName);
  const pascalName = toPascalCase(rawName);
  const componentDir = path.join(getComponentsDir(), kebabName);
  const pageDirName = `${pascalName}Page`;
  const pageDir = path.join(process.cwd(), 'src', 'app', 'pages', 'component-ui', pageDirName);

  let removedAnything = false;

  if (fs.existsSync(componentDir)) {
    fs.rmSync(componentDir, { recursive: true, force: true });
    console.log(`[CodeGenerator] Deleted component folder: ${componentDir}`);
    removedAnything = true;
  }

  removeExportFromIndex(pascalName, kebabName);
  removeFromLibraryScss(kebabName);
  docsGenerator.forgetComponent(kebabName);

  if (fs.existsSync(pageDir)) {
    fs.rmSync(pageDir, { recursive: true, force: true });
    console.log(`[PageGenerator] DELETED: Removed component page src/app/pages/component-ui/${pageDirName}`);
    removedAnything = true;
  }

  sanitizeComponentIndex();
  appPageGenerator.syncAppComponentPages();
  appPageGenerator.touchHmrEntryPoints();

  return removedAnything;
}

/**
 * Normalize a single component folder (e.g. "button copy" -> "button-copy"):
 * - Renames directory to kebab-case
 * - Renames copied files inside (e.g. button.tsx -> button-copy.tsx) and updates internal symbol names/imports
 * - Ensures all 4 code files + .md exist and exports are added to src/components/index.ts
 */
function normalizeSingleComponentFolder(rawFolderName) {
  if (!rawFolderName || rawFolderName === 'assets') return null;
  const componentsDir = getComponentsDir();
  const rawDirPath = path.join(componentsDir, rawFolderName);
  if (!fs.existsSync(rawDirPath) || !fs.statSync(rawDirPath).isDirectory()) return null;

  const folder = toKebabCase(rawFolderName);
  const pascalName = toPascalCase(folder);
  const folderPath = path.join(componentsDir, folder);

  if (rawFolderName !== folder) {
    fs.mkdirSync(folderPath, { recursive: true });
    for (const rf of fs.readdirSync(rawDirPath)) {
      const ext = rf.endsWith('.types.ts') ? '.types.ts' : path.extname(rf);
      if (['.tsx', '.types.ts', '.scss', '.dart', '.md'].includes(ext)) {
        // Keep original filename during move so the symbol/import rewrite pass below sees oldStem
        const destFile = path.join(folderPath, rf);
        fs.copyFileSync(path.join(rawDirPath, rf), destFile);
      }
    }
    fs.rmSync(rawDirPath, { recursive: true, force: true });
  }

  if (!fs.existsSync(folderPath)) return null;

  // Rename any inner files whose base name doesn't match the folder (e.g. copied button.tsx inside button-copy)
  // AND rewrite any internal symbol/import references even if the file was already renamed
  for (const rf of fs.readdirSync(folderPath)) {
    const ext = rf.endsWith('.types.ts') ? '.types.ts' : path.extname(rf);
    if (!['.tsx', '.types.ts', '.scss', '.dart', '.md'].includes(ext)) continue;
    const expectedName = `${folder}${ext}`;
    const srcFile = path.join(folderPath, rf);
    const dstFile = path.join(folderPath, expectedName);
    let oldStem = rf.slice(0, rf.length - ext.length);
    let fileText = fs.readFileSync(srcFile, 'utf8');

    // Detect if the file inside was copied from another component (e.g. './button.types' inside button-copy.tsx)
    if (oldStem.toLowerCase() === folder.toLowerCase() && (ext === '.tsx' || ext === '.types.ts')) {
      const importMatch = fileText.match(/from\s+['"]\.\/([a-z0-9-]+)\.types['"]/i);
      if (importMatch && importMatch[1].toLowerCase() !== folder.toLowerCase()) {
        oldStem = importMatch[1];
      } else {
        const exportMatch = fileText.match(/export\s+(?:const|function)\s+([A-Z][A-Za-z0-9_]*)\b/);
        if (exportMatch && exportMatch[1] !== pascalName) {
          oldStem = toKebabCase(exportMatch[1]);
        }
      }
    }

    const oldPascal = toPascalCase(oldStem);
    if (rf.toLowerCase() !== expectedName.toLowerCase() || oldPascal !== pascalName) {
      if (ext === '.tsx' || ext === '.types.ts') {
        fileText = fileText
          .replace(new RegExp(`\\./${oldStem}\\.types`, 'gi'), `./${folder}.types`)
          .replace(new RegExp(`\\./${oldStem}\\.scss`, 'gi'), `./${folder}.scss`)
          .replace(new RegExp(`\\b${oldPascal}Props\\b`, 'g'), `${pascalName}Props`)
          .replace(new RegExp(`\\b${oldPascal}Variant\\b`, 'g'), `${pascalName}Variant`)
          .replace(new RegExp(`\\b${oldPascal}Size\\b`, 'g'), `${pascalName}Size`)
          .replace(new RegExp(`\\b${oldPascal}State\\b`, 'g'), `${pascalName}State`)
          .replace(new RegExp(`\\b${oldPascal}VisualType\\b`, 'g'), `${pascalName}VisualType`)
          .replace(new RegExp(`(const|function)\\s+${oldPascal}\\b`, 'g'), `$1 ${pascalName}`)
          .replace(new RegExp(`${oldPascal}\\.displayName\\b`, 'g'), `${pascalName}.displayName`)
          .replace(new RegExp(`export\\s*\\{\\s*${oldPascal}\\b`, 'g'), `export { ${pascalName}`)
          .replace(new RegExp(`export\\s+default\\s+${oldPascal}\\b`, 'g'), `export default ${pascalName}`);
      } else if (ext === '.dart') {
        fileText = fileText.replace(new RegExp(`\\bUI${oldPascal}\\b`, 'g'), `UI${pascalName}`);
      }
      fs.writeFileSync(dstFile, fileText, 'utf8');
      if (srcFile !== dstFile && fs.existsSync(srcFile)) {
        fs.rmSync(srcFile, { force: true });
      }
    }
  }

  const mockMeta = {
    variants: ['primary', 'secondary', 'tertiary'],
    sizes: ['small', 'medium', 'large'],
    defaultLabel: pascalName,
    padding: { top: 10, right: 16, bottom: 10, left: 16 },
    cornerRadius: 8,
    layoutMode: 'row'
  };

  const tsxPath = path.join(folderPath, `${folder}.tsx`);
  const typesPath = path.join(folderPath, `${folder}.types.ts`);
  const scssPath = path.join(folderPath, `${folder}.scss`);
  const flutterPath = path.join(folderPath, `${folder}.dart`);

  if (!fs.existsSync(tsxPath)) {
    fs.writeFileSync(tsxPath, generateReactComponent(pascalName, folder, mockMeta), 'utf8');
  }
  if (!fs.existsSync(typesPath)) {
    fs.writeFileSync(typesPath, generateReactTypes(pascalName, folder, mockMeta), 'utf8');
  }
  if (!fs.existsSync(scssPath)) {
    fs.writeFileSync(scssPath, generateScss(pascalName, folder, mockMeta), 'utf8');
  }
  if (!fs.existsSync(flutterPath)) {
    fs.writeFileSync(flutterPath, generateFlutterWidget(pascalName, folder, mockMeta), 'utf8');
  }

  ensureExportInIndex(pascalName, folder);
  ensureInLibraryScss(folder);
  enforceFourFileStructure(folderPath, folder);
  appPageGenerator.ensureSingleComponentPage(folder);
  appPageGenerator.syncAppComponentPages();

  // Track newly created/copied local component in .sync-state.json so Code -> Figma scan detects it as a pending ADD
  try {
    const statePath = path.join(process.cwd(), '.sync-state.json');
    const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : { version: null, components: {} };
    state.components = state.components || {};
    const hasRecord = Object.values(state.components).some(
      (c) => (c?.kebab || toKebabCase(c?.name || '')) === folder
    );
    if (!hasRecord) {
      const syntheticId = `local:${folder}`;
      state.components[syntheticId] = {
        id: syntheticId,
        name: pascalName,
        kebab: folder,
        type: 'COMPONENT',
        pageName: pascalName,
        source: 'code',
        syncedToFigma: false,
        generated: true,
        updatedAt: new Date().toISOString()
      };
      fs.writeFileSync(statePath, JSON.stringify(state, null, 2), 'utf8');
    }
  } catch { /* ignore */ }

  return folder;
}

/**
 * Ensure all existing components follow the strict 4-file lowercase-hyphen structure
 */
function generateForExistingComponents() {
  const componentsDir = getComponentsDir();
  if (!fs.existsSync(componentsDir)) return;

  const entries = fs.readdirSync(componentsDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === 'assets') continue;
    const normalized = normalizeSingleComponentFolder(entry.name);
    if (normalized) {
      // Ensure the component is tracked in .sync-state.json so local code creations are preserved and synced to Figma
      const statePath = path.join(process.cwd(), '.sync-state.json');
      try {
        const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : { version: null, components: {} };
        state.components = state.components || {};
        const hasRecord = Object.values(state.components).some(
          c => (c.kebab || toKebabCase(c.name || '')) === normalized
        );
        if (!hasRecord) {
          const syntheticId = `local:${normalized}`;
          state.components[syntheticId] = {
            id: syntheticId,
            name: toPascalCase(normalized),
            kebab: normalized,
            type: 'COMPONENT',
            pageName: 'Canvas',
            source: 'code',
            generated: true,
            updatedAt: new Date().toISOString()
          };
          fs.writeFileSync(statePath, JSON.stringify(state, null, 2), 'utf8');
        }
      } catch { /* ignore */ }
    }
  }

  appPageGenerator.syncAppComponentPages();
}

module.exports = {
  toPascalCase,
  toKebabCase,
  toSnakeCase,
  toSafeVariantKey,
  toSafeDartEnumValue,
  sanitizeLabelText,
  sanitizeFileBranchName,
  mapRadiusToToken,
  mapSpacingToToken,
  mapFontSizeToToken,
  parseVariantsAndProps,
  generateScss,
  writeComponentDocs: (node) => docsGenerator.writeComponentDocs(node),
  generateComponentFiles,
  deleteComponentFiles,
  normalizeSingleComponentFolder,
  generateForExistingComponents,
  ensureExportInIndex,
  removeExportFromIndex,
  sanitizeComponentIndex,
  enforceFourFileStructure
};
