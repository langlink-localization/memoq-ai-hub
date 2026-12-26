import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const vendor = new URL('apps/desktop/vendor/', root);
const tarballName = 'langlink-tech-antd-kit-3.1.0-888a54c8.tgz';
const provenance = JSON.parse(readFileSync(new URL('antd-kit-3.1.0-provenance.json', vendor), 'utf8'));
const tarball = readFileSync(new URL(tarballName, vendor));
const manifest = JSON.parse(readFileSync(new URL('apps/desktop/package.json', root), 'utf8'));
const lockfile = readFileSync(new URL('pnpm-lock.yaml', root), 'utf8');

test('vendored antd-kit exception pins source and cryptographic identity', () => {
  assert.equal(provenance.version, '3.1.0');
  assert.equal(provenance.sourceReleaseEvidence, 'https://github.com/langlink-tech/antd-kit/pull/88');
  assert.equal(provenance.integrity, 'sha512-Gme1ljGtA+Ps8Vc5RpNGoCBquwFoovNl5/W3Ou3RXKHyZmXRy5LjXSOQBqkTWvTPXtkdVoWc+IbMsr94g6GyqQ==');
  assert.equal(provenance.sourceRepository, 'https://github.com/langlink-tech/antd-kit');
  assert.equal(provenance.sourceCommit, '888a54c88a84f98bfdc1cf559aca52e9fd48b5e4');
  assert.equal(provenance.sha256, '8ae9028b5e770313e6f4f65307c1628738209c8610211a154f8bc04303eb4b87');
  assert.equal(tarball.length, 77852);
  assert.equal(createHash('sha256').update(tarball).digest('hex'), provenance.sha256);
  assert.equal(`sha512-${createHash('sha512').update(tarball).digest('base64')}`, provenance.integrity);
  assert.equal(manifest.dependencies['@langlink-tech/antd-kit'], `file:vendor/${tarballName}`);
  assert.ok(lockfile.includes(`integrity: ${provenance.integrity}`));
  assert.deepEqual(readdirSync(vendor).filter((name) => name.endsWith('.tgz')), [tarballName]);
});
