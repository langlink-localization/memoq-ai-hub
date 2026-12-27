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

test('the registered visual workflow follows the kit caller standard', () => {
  const workflow = fs.readFileSync('.github/workflows/antd-visual.yml', 'utf8').replace(/\r\n/g, '\n');
  const triggers = workflow.slice(workflow.indexOf('\non:\n'), workflow.indexOf('\npermissions:'));
  assert.match(triggers, /\n  workflow_dispatch:\s*\n/);
  assert.match(triggers, /\n  push:\n    branches: \[main\]/);
  assert.doesNotMatch(workflow, /\binputs\s*:/);
  assert.doesNotMatch(workflow, /update[-_]snapshots/i);
  assert.match(workflow, /pnpm run test:visual/);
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

test('the renderer gate uses the production bundle, unchanged baselines and a real shell probe', () => {
  const pkg = JSON.parse(fs.readFileSync('apps/desktop/package.json', 'utf8'));
  const config = fs.readFileSync('apps/desktop/playwright.config.mjs', 'utf8');
  const visual = fs.readFileSync('apps/desktop/e2e/visual.spec.mjs', 'utf8');
  const desktop = fs.readFileSync('apps/desktop/e2e/desktop.mjs', 'utf8');
  assert.match(pkg.scripts['test:visual'], /^vite build --config vite\.renderer\.config\.mjs && playwright test --update-snapshots=none$/);
  assert.match(config, /vite preview --config vite\.renderer\.config\.mjs --host 127\.0\.0\.1/);
  assert.match(config, /updateSnapshots: 'none'/);
  assert.match(config, /threshold: 0\.05, maxDiffPixels: 0/);
  assert.match(visual, /await expectShellGeometry\(/);
  assert.match(visual, /await expect\(page\)\.toHaveScreenshot\(/);
  assert.match(visual, /expect\(report\.textSamples\)\.toBeGreaterThan\(0\)/);
  assert.match(desktop, /Content-Security-Policy/);
  assert.doesNotMatch(config + visual + desktop, /bypassCSP|test\.(skip|only|fixme)\(/);
});
