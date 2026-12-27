// No path, file bytes, language material, local request ID or preview part ID
// leaves this module. Neither digest is proof of sender identity or approval.
const ID = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/u;
const HASH = /^[0-9a-f]{64}$/u;
const fileLimit = 12 * 1024 * 1024;
export const REFERENCE_LIMIT = 4096;
const valid = (value, pattern) => typeof value === 'string' && pattern.test(value);

function requireMatch(condition) {
  if (!condition) throw new Error('QA_REFERENCE_MISMATCH');
}

async function sha256(bytes) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
const hashFields = (fields) => sha256(new TextEncoder().encode(JSON.stringify(fields)));

function confirmLive(status, result) {
  const s = status?.currentSnapshot;
  const live = status?.latestResult;
  requireMatch(s?.handoffEligible === true && live && !status.latestResultStale && !status.activeRequestCount &&
    live.status === 'complete' && live.requestId && live.requestId === result?.requestId &&
    valid(s.documentId, ID) && s.documentId !== 'imported-document' && s.previewPartId &&
    Number.isSafeInteger(s.segmentIndex) && s.segmentIndex >= 0 &&
    Number.isSafeInteger(s.previewRevision) && s.previewRevision > 0 && valid(s.contentHash, HASH) &&
    typeof s.source === 'string' && s.source.trim() && typeof s.target === 'string' &&
    [live, result].every((item) => item.status === 'complete' && item.document?.id === s.documentId &&
      item.segment?.previewPartId === s.previewPartId && item.segment?.segmentIndex === s.segmentIndex &&
      item.revision?.previewRevision === s.previewRevision && item.contentHash === s.contentHash &&
      item.segment.source === s.source && item.segment.target === s.target));
  return s;
}

export async function makeBinding({ projectId, unitId, mid, file }, result, getStatus) {
  requireMatch(valid(projectId, ID) && valid(unitId, ID) && (mid === '' || valid(mid, ID)) &&
    file?.size > 0 && file.size <= fileLimit);
  const fileSha256 = await sha256(await file.arrayBuffer());
  const s = confirmLive(await getStatus(), result);
  const segmentSha256 = await hashFields([s.source, s.target]);
  const previewSha256 = await hashFields([projectId, s.documentId, unitId, mid, fileSha256,
    s.previewPartId, s.segmentIndex, s.previewRevision, s.contentHash]);
  confirmLive(await getStatus(), result);
  return {
    kind: 'memoq-preview-binding/v1', projectId, documentId: s.documentId, unitId, mid,
    fileSha256, segmentSha256, previewSha256
  };
}

export async function verifyReference(text, currentReviewId, fields, result, getStatus) {
  requireMatch(typeof text === 'string' && text.length <= REFERENCE_LIMIT);
  const ref = JSON.parse(text);
  requireMatch(ref?.kind === 'qa-memoq-reference/v1' && Object.keys(ref).length === 6 &&
    valid(currentReviewId, HASH) && ref.reviewId === currentReviewId && ref.binding &&
    valid(ref.segmentKey, /^\d{1,10}:\d{1,10}:\d{1,10}$/u) &&
    valid(ref.ruleId, /^[A-Z][A-Z0-9_]{1,95}$/u) && valid(ref.referenceSha256, HASH));
  const b = await makeBinding(fields, result, getStatus);
  requireMatch(Object.keys(ref.binding).length === Object.keys(b).length &&
    Object.keys(b).every((key) => ref.binding[key] === b[key]));
  requireMatch(ref.referenceSha256 === await hashFields([ref.reviewId, ref.segmentKey, ref.ruleId, b.projectId,
    b.documentId, b.unitId, b.mid, b.fileSha256, b.segmentSha256, b.previewSha256]));
  confirmLive(await getStatus(), result);
  return { ruleId: ref.ruleId, segmentKey: ref.segmentKey, reviewId: ref.reviewId };
}
