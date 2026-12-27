export const MAX_HANDOFF_LENGTH = 24000;
export const MAX_REVIEW_COMMENT = 1200;
const TEXT_FIELDS = ['reviewId', 'findingId', 'ruleId', 'issue', 'sourceEvidence', 'targetEvidence', 'suggestion', 'comment'];

function stale() {
  return Object.assign(new Error('QA_REVIEW_STALE'), { code: 'QA_REVIEW_STALE' });
}

// Only explicitly displayed evidence can leave the local result. Never serialize a result or profile.
export function reviewCard(result, finding, comment = '') {
  const revision = result?.revision?.previewRevision;
  const index = result?.segment?.segmentIndex;
  if (!result || result.status !== 'complete' || !/^[a-f0-9]{64}$/u.test(result.contentHash) ||
      !result.document?.id || result.document.id === 'imported-document' || !result.segment?.previewPartId ||
      !Number.isSafeInteger(revision) || revision < 1 || !Number.isSafeInteger(index) || index < 0 ||
      !finding?.id || !result.findings?.includes(finding) ||
      typeof comment !== 'string' || comment.length > MAX_REVIEW_COMMENT) return null;
  const card = {
    kind: 'memoq-preview-review/v1',
    reviewId: result.contentHash,
    previewRevision: revision,
    segmentIndex: index,
    findingId: finding.id,
    ruleId: finding.ruleId || '',
    issue: finding.message || '',
    sourceEvidence: finding.sourceEvidence || '',
    targetEvidence: finding.targetEvidence || '',
    suggestion: finding.suggestedTranslation || '',
    comment
  };
  return TEXT_FIELDS.every((key) => typeof card[key] === 'string') &&
    JSON.stringify(card, null, 2).length <= MAX_HANDOFF_LENGTH ? card : null;
}

// The comment is untrusted plain text. A match says nothing about the sender or sign-off.
export function inspectReviewCard(text, result) {
  const invalid = { status: 'invalid' };
  if (typeof text !== 'string' || text.length > MAX_HANDOFF_LENGTH) return invalid;
  let packet;
  try { packet = JSON.parse(text); } catch { return invalid; }
  if (!packet || packet.kind !== 'memoq-preview-review/v1' || Object.keys(packet).length !== TEXT_FIELDS.length + 3 ||
      !Number.isSafeInteger(packet.segmentIndex) || packet.segmentIndex < 0 ||
      !Number.isSafeInteger(packet.previewRevision) || packet.previewRevision < 1 ||
      !TEXT_FIELDS.every((key) => typeof packet[key] === 'string') ||
      !/^[a-f0-9]{64}$/u.test(packet.reviewId) || !packet.findingId ||
      packet.comment.length > MAX_REVIEW_COMMENT) return invalid;
  const finding = result?.findings?.find((item) => item.id === packet.findingId);
  const current = reviewCard(result, finding, packet.comment);
  if (!current || !Object.keys(current).every((key) => packet[key] === current[key])) return { status: 'stale' };
  return { status: 'matched', finding, comment: packet.comment };
}

export async function requireLiveFinding(getStatus, result, finding) {
  const status = await getStatus();
  const latest = status?.latestResult;
  const current = latest?.findings?.find((item) => item.id === finding.id);
  if (!current || !result || status.latestResultStale || latest.requestId !== result.requestId ||
      latest.contentHash !== result.contentHash || latest.segment?.segmentIndex !== result.segment?.segmentIndex ||
      latest.revision?.previewRevision !== result.revision?.previewRevision ||
      !['ruleId', 'message', 'sourceEvidence', 'targetEvidence', 'suggestedTranslation']
        .every((key) => current[key] === finding[key])) throw stale();
  return current;
}
