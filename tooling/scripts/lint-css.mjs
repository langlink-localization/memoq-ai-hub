import fs from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';
import { antSelectorPattern, durationPattern } from '@langlink-tech/antd-kit/stylelint';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
const DEFAULT_CSS_ROOT = path.join(REPO_ROOT, 'apps', 'desktop', 'src', 'renderer', 'src');

const ANT_SELECTOR_RE = antSelectorPattern();
const LITERAL_DURATION_RE = durationPattern();
const HEX_COLOR_RE = /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/;
const RAW_COLOR_FN_RE = /(?<![\w-])(?:rgba?|hsla?|oklch|oklab|hwb|color)\s*\(/i;
const MOTION_PROP_RE = /^(?:transition|animation)(?:-duration|-delay)?$/i;
const TRANSITION_PROP_RE = /^transition(?:-property)?$/i;
const ALLOWED_FONT_WEIGHT_RE = /^(?:400|600|normal|inherit|initial|unset|revert|revert-layer|var\(.+\))$/i;
const DISALLOWED_OUTLINE_RE = /^(?:none|0(?:px)?)$/i;

function collectCssFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectCssFiles(fullPath));
    } else if (entry.name.endsWith('.css')) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

export function lintCssText(cssText, filePath = '<input>') {
  const root = postcss.parse(cssText, { from: filePath });
  const violations = [];

  const report = (node, rule, message) => {
    const line = node.source?.start?.line ?? 0;
    const column = node.source?.start?.column ?? 0;
    violations.push({ filePath, line, column, rule, message });
  };

  root.walkRules((ruleNode) => {
    if (ANT_SELECTOR_RE.test(ruleNode.selector)) {
      report(
        ruleNode,
        'selector-disallowed-list',
        `"${ruleNode.selector}" selects an AntD class. Use theme tokens or classNames/styles props.`
      );
    }
  });

  root.walkDecls((decl) => {
    const prop = decl.prop.toLowerCase();
    const value = decl.value.trim();

    if (decl.important) {
      report(decl, 'declaration-no-important', `Disallowed !important on "${decl.prop}".`);
    }

    if (HEX_COLOR_RE.test(value)) {
      report(decl, 'color-no-hex', `Hex colour in "${decl.prop}: ${value}". Use a --memoq-* or --ll-* CSS variable.`);
    }

    if (RAW_COLOR_FN_RE.test(value)) {
      report(decl, 'function-disallowed-list', `Raw colour function in "${decl.prop}: ${value}". Use design tokens or color-mix().`);
    }

    if (MOTION_PROP_RE.test(prop) && LITERAL_DURATION_RE.test(value)) {
      report(decl, 'declaration-property-value-disallowed-list', `Literal duration in "${decl.prop}: ${value}". Use a motion variable.`);
    }

    if (TRANSITION_PROP_RE.test(prop) && /\ball\b/i.test(value)) {
      report(decl, 'transition-no-all', `Disallowed "all" in "${decl.prop}: ${value}". Specify explicit properties.`);
    }

    if (prop === 'font-weight' && !ALLOWED_FONT_WEIGHT_RE.test(value)) {
      report(decl, 'font-weight-disallowed', `Disallowed font-weight "${value}". UI typography uses only 400 or 600.`);
    }

    if (prop === 'outline' && DISALLOWED_OUTLINE_RE.test(value)) {
      report(decl, 'outline-disallowed', `Disallowed "${decl.prop}: ${value}". Preserve visible focus rings.`);
    }

    if (prop === 'forced-color-adjust' && /^none$/i.test(value)) {
      report(decl, 'forced-color-adjust-disallowed', 'Disallowed "forced-color-adjust: none".');
    }
  });

  return violations;
}

function main() {
  const files = collectCssFiles(DEFAULT_CSS_ROOT);
  if (files.length === 0) {
    console.error(`CSS lint failed: no CSS files found under ${DEFAULT_CSS_ROOT}`);
    process.exit(1);
  }

  const allViolations = [];
  for (const filePath of files) {
    const content = fs.readFileSync(filePath, 'utf8');
    allViolations.push(...lintCssText(content, path.relative(REPO_ROOT, filePath)));
  }

  if (allViolations.length > 0) {
    for (const violation of allViolations) {
      console.error(`${violation.filePath}:${violation.line}:${violation.column} [${violation.rule}] ${violation.message}`);
    }
    process.exit(1);
  }

  console.log(`CSS lint passed: ${files.length} file(s), 0 violations.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  main();
}
