import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lintCssText } from '../../tooling/scripts/lint-css.mjs';

test('Ant Design CI is pinned and fail closed', () => {
  const workflow = fs.readFileSync('.github/workflows/antd-lint.yml', 'utf8');
  const validator = fs.readFileSync('tooling/scripts/validate-antd-lint.mjs', 'utf8');
  assert.match(workflow, /@ant-design\/cli@6\.5\.4/);
  assert.match(workflow, /--format json \| node tooling\/scripts\/validate-antd-lint\.mjs/);
  assert.match(validator, /report\.partial !== false/);
  assert.match(validator, /skippedFiles\.length > 0/);
  assert.match(validator, /issues\.length > 0/);
});

test('CSS governance lint enforces antd-kit and Stage 1 rules', () => {
  const badCss = `
    .ant-btn { color: #fff !important; }
    .demo {
      background: rgba(0, 0, 0, 0.5);
      border-color: oklch(0.5 0.1 200);
      transition: all 0.2s ease;
      font-weight: 500;
      outline: none;
      forced-color-adjust: none;
    }
  `;
  const rules = new Set(lintCssText(badCss, 'bad.css').map((item) => item.rule));
  for (const expected of [
    'selector-disallowed-list',
    'color-no-hex',
    'declaration-no-important',
    'function-disallowed-list',
    'declaration-property-value-disallowed-list',
    'transition-no-all',
    'font-weight-disallowed',
    'outline-disallowed',
    'forced-color-adjust-disallowed'
  ]) {
    assert.ok(rules.has(expected), `expected rule ${expected} to trigger`);
  }

  const goodCss = `
    .demo {
      color: var(--memoq-color-text);
      background: color-mix(in srgb, var(--memoq-color-primary) 12%, transparent);
      transition: background var(--memoq-motion-duration-mid) ease;
      font-weight: 600;
      outline: 3px solid var(--memoq-color-primary-border);
      transition-duration: 0ms;
    }
  `;
  assert.deepEqual(lintCssText(goodCss, 'good.css'), []);
});
