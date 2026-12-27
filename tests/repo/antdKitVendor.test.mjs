import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const vendor = new URL('apps/desktop/vendor/', root);
const tarballName = 'langlink-tech-antd-kit-3.2.0-e6a5286d.tgz';
const provenance = JSON.parse(readFileSync(new URL('antd-kit-3.2.0-provenance.json', vendor), 'utf8'));
const tarball = readFileSync(new URL(tarballName, vendor));
const manifest = JSON.parse(readFileSync(new URL('apps/desktop/package.json', root), 'utf8'));
const lockfile = readFileSync(new URL('pnpm-lock.yaml', root), 'utf8');

test('vendored antd-kit exception pins source and cryptographic identity', () => {
  assert.equal(provenance.version, '3.2.0');
  assert.equal(provenance.sourceReleaseEvidence, 'https://github.com/langlink-tech/antd-kit/pull/92');
  assert.equal(provenance.integrity, 'sha512-yI3SJJLBLQ6b8a/ejR+X/rElkIlcHMY3eknEr5dmt+BfwHYh7xlDvZzTf8CbWddGSCFxQIiJhB1HUZu4+KJ/sw==');
  assert.equal(provenance.sourceRepository, 'https://github.com/langlink-tech/antd-kit');
  assert.equal(provenance.sourceCommit, 'e6a5286d2b2fc519eb8a45096ee15141bd057aed');
  assert.equal(provenance.sha256, 'f45d3db086f280784ff1645e13f1aa0bf850b225a7a2928d80f98bf0426b8f07');
  assert.equal(tarball.length, 77855);
  assert.equal(createHash('sha256').update(tarball).digest('hex'), provenance.sha256);
  assert.equal(`sha512-${createHash('sha512').update(tarball).digest('base64')}`, provenance.integrity);
  assert.equal(manifest.dependencies['@langlink-tech/antd-kit'], `file:vendor/${tarballName}`);
  assert.ok(lockfile.includes(`integrity: ${provenance.integrity}`));
  assert.deepEqual(readdirSync(vendor).filter((name) => name.endsWith('.tgz')), [tarballName]);
});
