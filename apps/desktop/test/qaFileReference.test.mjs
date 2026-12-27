import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { makeBinding, verifyReference } from '../src/renderer/src/pages/quality/qaFileReference.mjs';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const file = new File(['private bytes'], 'private.xlf');
const fields = { projectId: 'p-102', unitId: '1', mid: '', file };
const reviewId = hash('QA review');
const snapshot = {
  handoffEligible: true, documentId: 'doc-42', previewPartId: 'private-part', previewRevision: 3,
  segmentIndex: 0, contentHash: hash('termbase and current segment'), source: 'Click here now', target: 'Cliquezicimaintenant'
};
const result = {
  requestId: 'run-1', status: 'complete', contentHash: snapshot.contentHash, document: { id: snapshot.documentId },
  segment: { previewPartId: snapshot.previewPartId, segmentIndex: 0, source: snapshot.source, target: snapshot.target },
  revision: { previewRevision: 3 }
};
const status = { latestResult: result, currentSnapshot: snapshot, latestResultStale: false };
const get = async () => status;
const build = (change = {}) => makeBinding({ ...fields, ...change }, result, get);
async function reference() {
  const binding = await build();
  const ruleId = 'TAG_SPACING_MISMATCH';
  const segmentKey = '0:0:0';
  return {
    kind: 'qa-memoq-reference/v1', binding, reviewId, segmentKey, ruleId,
    referenceSha256: hash(JSON.stringify([reviewId, segmentKey, ruleId, binding.projectId, binding.documentId,
      binding.unitId, binding.mid, binding.fileSha256, binding.segmentSha256, binding.previewSha256]))
  };
}

test('only return a verified pointer for the current file, independently entered review and live Preview', async () => {
  const ref = await reference();
  const text = JSON.stringify(ref);
  assert.doesNotMatch(text, /private|Click|Cliquez|run-1/);
  assert.equal(ref.binding.fileSha256, hash('private bytes'));
  assert.equal(ref.binding.segmentSha256, hash(JSON.stringify([snapshot.source, snapshot.target])));
  assert.deepEqual(await verifyReference(text, reviewId, fields, result, get), { ruleId: ref.ruleId, segmentKey: ref.segmentKey, reviewId });
  await assert.rejects(verifyReference(text, snapshot.contentHash, fields, result, get));
  for (const change of [{ projectId: 'other' }, { unitId: '2' }, { mid: '3' }, { file: new File(['edited'], file.name) }]) {
    await assert.rejects(verifyReference(text, reviewId, { ...fields, ...change }, result, get));
  }
  for (const change of [{ ruleId: 'OTHER' }, { segmentKey: '0:0:1' }, { secret: 'ignored?' }, { kind: 'memoq-preview-review/v1' },
    { binding: { ...ref.binding, extra: 1 } }, { binding: { ...ref.binding, documentId: 'doc-99' } }]) {
    await assert.rejects(verifyReference(JSON.stringify({ ...ref, ...change }), reviewId, fields, result, get));
  }
});

test('uncertain mapping, partial results, asset drift and stale or replaced requests fail closed', async () => {
  for (const change of [{ handoffEligible: false }, { previewRevision: 4 }, { contentHash: hash('edited glossary') },
    { segmentIndex: 2 }, { source: 'New' }, { target: 'New' }, { documentId: 'other' }, { previewPartId: 'changed' }]) {
    await assert.rejects(makeBinding(fields, result, async () => ({ ...status, currentSnapshot: { ...snapshot, ...change } })));
  }
  for (const change of [{ requestId: 'other' }, { status: 'local-only' }, { document: { id: 'imported-document' } }]) {
    await assert.rejects(makeBinding(fields, result, async () => ({ ...status, latestResult: { ...result, ...change } })));
  }
  for (const change of [{ projectId: ' ' }, { unitId: '../path' }, { file: null }, { file: new File([], 'empty.xlf') }]) {
    await assert.rejects(build(change));
  }
  await assert.rejects(makeBinding(fields, result, async () => ({ ...status, latestResultStale: true })));
  await assert.rejects(verifyReference('x'.repeat(6000), reviewId, fields, result, get));
});
