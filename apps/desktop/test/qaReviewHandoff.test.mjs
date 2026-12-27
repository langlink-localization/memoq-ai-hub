import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inspectReviewCard,
  MAX_HANDOFF_LENGTH,
  requireLiveFinding,
  reviewCard
} from '../src/renderer/src/pages/quality/qaReviewHandoff.mjs';

const finding = {
  id: 'issue-1', ruleId: 'number', message: 'Check the number',
  sourceEvidence: '12', targetEvidence: '15', suggestedTranslation: '12 fichiers'
};
const result = {
  requestId: 'local-request', status: 'complete', contentHash: 'a'.repeat(64),
  document: { id: 'private-doc-id', name: 'private-name' }, revision: { previewRevision: 7 },
  segment: { previewPartId: 'private-part', segmentIndex: 0, source: 'private-source', target: 'private-target' },
  findings: [finding, { id: 'private-other' }], configuration: { profileId: 'private-profile' }
};
const packet = reviewCard(result, finding, 'Verify this number');
const text = JSON.stringify(packet);

test('share only the selected evidence, never the rest of the result, and match an independent request', () => {
  assert.doesNotMatch(text, /private-|local-request/);
  assert.equal(packet.segmentIndex, 0);
  const another = { ...result, requestId: 'other-request' };
  assert.deepEqual(inspectReviewCard(text, another), { status: 'matched', finding, comment: packet.comment });
  assert.equal(reviewCard({ ...result, status: 'checking-ai' }, finding), null);
  assert.equal(reviewCard(result, { ...finding }), null);
  assert.equal(reviewCard(result, finding, 'x'.repeat(1201)), null);
});

test('fail closed on changed versions, partial evidence, new suggestions and verdict fields', () => {
  for (const update of [
    { reviewId: 'b'.repeat(64) }, { previewRevision: 8 }, { segmentIndex: 1 },
    { findingId: 'missing' }, { ruleId: 'changed' }, { suggestion: 'other' },
    { sourceEvidence: '21' }, { targetEvidence: '51' }, { issue: 'changed' }
  ]) {
    assert.deepEqual(inspectReviewCard(JSON.stringify({ ...packet, ...update }), result), { status: 'stale' });
  }
  assert.deepEqual(inspectReviewCard(text, null), { status: 'stale' });
  for (const input of ['[]', 'null', '{', 'x'.repeat(MAX_HANDOFF_LENGTH + 1),
    JSON.stringify({ ...packet, verdict: 'AUTO_PASS' }), JSON.stringify({ ...packet, comment: {} })]) {
    assert.deepEqual(inspectReviewCard(input, result), { status: 'invalid' });
  }
});

test('live copy and feedback re-read the active request even when the card still matches', async () => {
  const current = () => ({ latestResult: result });
  assert.equal(await requireLiveFinding(current, result, finding), finding);
  for (const latestResult of [null, { ...result, requestId: 'later' },
    { ...result, findings: [{ ...finding, suggestedTranslation: 'new' }] }]) {
    await assert.rejects(requireLiveFinding(async () => ({ latestResult }), result, finding), { code: 'QA_REVIEW_STALE' });
  }
});
