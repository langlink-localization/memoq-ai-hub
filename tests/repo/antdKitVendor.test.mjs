import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const vendor = new URL('apps/desktop/vendor/', root);
const tarballName = 'langlink-tech-antd-kit-2.6.0-2135a5d5.tgz';
const provenance = JSON.parse(readFileSync(new URL('antd-kit-2.6.0-provenance.json', vendor), 'utf8'));
const tarball = readFileSync(new URL(tarballName, vendor));
const manifest = JSON.parse(readFileSync(new URL('apps/desktop/package.json', root), 'utf8'));
const lockfile = readFileSync(new URL('pnpm-lock.yaml', root), 'utf8');

test('vendored antd-kit exception pins source and cryptographic identity', () => {
  assert.equal(provenance.version, '2.6.0');
  assert.equal(provenance.sourceRepository, 'https://github.com/langlink-tech/antd-kit');
  assert.equal(provenance.sourceCommit, '2135a5d5900917d7b651ae0f2e88c381eaa4d0c1');
  assert.equal(createHash('sha256').update(tarball).digest('hex'), provenance.sha256);
  assert.equal(`sha512-${createHash('sha512').update(tarball).digest('base64')}`, provenance.integrity);
  assert.equal(manifest.dependencies['@langlink-tech/antd-kit'], `file:vendor/${tarballName}`);
  assert.ok(lockfile.includes(`integrity: ${provenance.integrity}`));
  assert.deepEqual(readdirSync(vendor).filter((name) => name.endsWith('.tgz')), [tarballName]);
});
