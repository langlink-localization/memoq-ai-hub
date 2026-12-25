import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const root = new URL('..', import.meta.url);
const renderer = new URL('src/renderer/src/', root);

function sourceFiles(directory) {
  return readdirSync(directory, { recursive: true })
    .map(String)
    .filter((path) => /\.(?:css|jsx?|tsx?)$/.test(path))
    .map((path) => ({ path, content: readFileSync(new URL(path, directory), 'utf8') }));
}

test('renderer uses current SizeType and typography roles', () => {
  for (const { path, content } of sourceFiles(renderer)) {
    assert.doesNotMatch(content, /\bsize="middle"/, path);
    assert.doesNotMatch(content, /\bfont-weight:\s*(?:500|700)\b/, path);
    assert.doesNotMatch(content, /\bfontWeight:\s*(?:500|700)\b/, path);
  }
});

test('renderer index.html and index.css preserve viewport, color-scheme, and display-preference guards', () => {
  const html = readFileSync(new URL('src/renderer/index.html', root), 'utf8');
  const css = readFileSync(new URL('src/renderer/src/index.css', root), 'utf8');

  assert.match(html, /<meta\s+name="color-scheme"\s+content="light dark"\s*\/?>/i);
  assert.doesNotMatch(css, /color-scheme:\s*light;/);
  assert.doesNotMatch(css, /\b100vh\b/);
  assert.match(css, /\b100dvh\b/);
  assert.match(css, /@media\s*\(prefers-contrast:\s*more\)/);
  assert.match(css, /@media\s*\(prefers-reduced-transparency:\s*reduce\)/);
  assert.match(css, /@media\s*\(forced-colors:\s*active\)/);
});
