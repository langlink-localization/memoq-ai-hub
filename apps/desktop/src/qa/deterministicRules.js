'use strict';

const {
  QA_RULE_CATALOG,
  runDeterministicChecks: runCoreDeterministicChecks
} = /** @type {typeof import('@langlink/l10n-qa-core/rules', { with: { 'resolution-mode': 'import' } })} */ (
  // Node >=22.13 supports synchronous require() of ESM modules without top-level await.
  require(/** @type {string} */ ('@langlink/l10n-qa-core/rules'))
);
const { evaluateTerminologyQa } = require('../asset/assetTerminology');
const { normalizeFinding } = require('./qaContracts');

/** @typedef {Record<string, unknown>} QaFindingInput */

const INLINE_TAG_RE = /<\/?[a-z][^>]*>/gi;

/** @type {Readonly<Record<string, Readonly<{ category: string, title: string }>>>} */
const RULE_METADATA = Object.freeze({
  EMPTY_TARGET: Object.freeze({ category: 'completeness', title: 'Empty translation' }),
  UNTRANSLATED_COPY: Object.freeze({ category: 'accuracy', title: 'Source and target are identical' }),
  PLACEHOLDER_MISSING: Object.freeze({ category: 'formatting', title: 'Missing placeholder' }),
  PLACEHOLDER_EXTRA: Object.freeze({ category: 'formatting', title: 'Extra placeholder' }),
  TAG_MISMATCH: Object.freeze({ category: 'formatting', title: 'Inline tags changed' }),
  URL_CHANGED: Object.freeze({ category: 'formatting', title: 'URL, email, or path changed' }),
  TB_SOURCE_FORBIDDEN: Object.freeze({ category: 'terminology', title: 'Forbidden source terminology' }),
  TB_FORBIDDEN_USED: Object.freeze({ category: 'terminology', title: 'Forbidden terminology' }),
  UNPAIRED_BRACKET: Object.freeze({ category: 'formatting', title: 'Unpaired bracket or quote' }),
  NUMBER_MISMATCH: Object.freeze({ category: 'formatting', title: 'Numbers changed' }),
  DATE_MISMATCH: Object.freeze({ category: 'formatting', title: 'Dates or times changed' }),
  DATE_FORMAT: Object.freeze({ category: 'locale-convention', title: 'Locale date format mismatch' }),
  DUPLICATE_WORD: Object.freeze({ category: 'fluency', title: 'Repeated word' }),
  TERM_MISSING: Object.freeze({ category: 'terminology', title: 'Required terminology missing' }),
  TERMINOLOGY_INCONSISTENT: Object.freeze({ category: 'terminology', title: 'Inconsistent terminology' }),
  SOURCE_TARGET_INCONSISTENT: Object.freeze({ category: 'accuracy', title: 'Inconsistent translation' }),
  SOURCE_LEFTOVER: Object.freeze({ category: 'accuracy', title: 'Untranslated source text leftover' }),
  PUNCT_DUP: Object.freeze({ category: 'formatting', title: 'Repeated punctuation' }),
  TRAILING_COLON: Object.freeze({ category: 'formatting', title: 'Trailing colon mismatch' }),
  SENTENCE_END_PUNCT: Object.freeze({ category: 'formatting', title: 'Terminal punctuation mismatch' }),
  WHITESPACE: Object.freeze({ category: 'formatting', title: 'Whitespace issue' }),
  FULLWIDTH_HALFWIDTH: Object.freeze({ category: 'locale-convention', title: 'Fullwidth/halfwidth punctuation mismatch' }),
  LENGTH_RATIO: Object.freeze({ category: 'completeness', title: 'Unusual length ratio' }),
  LEXICAL_INCONSISTENT: Object.freeze({ category: 'terminology', title: 'Lexical inconsistency' }),
  SCRIPT_VARIANT_MIX: Object.freeze({ category: 'locale-convention', title: 'Mixed script variant' }),
  LOCALE_TERM_VARIANT: Object.freeze({ category: 'locale-convention', title: 'Locale term variant' })
});

/**
 * @param {RegExp} pattern
 * @param {unknown} value
 * @returns {string[]}
 */
function collect(pattern, value) {
  return (String(value || '').match(pattern) || []).map((item) => String(item)).sort();
}

/**
 * @param {string[]} left
 * @param {string[]} right
 * @returns {boolean}
 */
function sameMultiset(left, right) {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

/**
 * @param {unknown[]} findings
 * @param {{ ruleId: unknown, title: unknown, message: unknown, sourceEvidence: unknown, severity?: string }} mismatch
 */
function addMismatch(findings, { ruleId, title, message, sourceEvidence, severity = 'major' }) {
  findings.push({
    category: 'formatting',
    severity,
    title,
    message,
    sourceEvidence,
    ruleId,
    confidence: 1,
    origin: 'deterministic'
  });
}

/**
 * @param {string} severity
 * @returns {string}
 */
function mapSeverity(severity) {
  return severity === 'neutral' ? 'info' : severity;
}

/**
 * @param {string} value
 * @returns {string[]}
 */
function extractInlineTags(value) {
  return (String(value || '').match(INLINE_TAG_RE) || []).map((tag) => String(tag));
}

/**
 * @param {string} value
 * @returns {string}
 */
function stripInlineTags(value) {
  return String(value || '').replace(INLINE_TAG_RE, '');
}

/**
 * @param {Record<string, any>} snapshot
 * @param {number=} index
 * @returns {import('@langlink/l10n-qa-core/model', { with: { 'resolution-mode': 'import' } }).Segment}
 */
function toQaCoreSegment(snapshot, index = 0) {
  const source = String(snapshot?.segment?.source ?? '');
  const target = String(snapshot?.segment?.target ?? '');
  const segmentIndex = Number.isFinite(Number(snapshot?.segment?.segmentIndex))
    ? Number(snapshot.segment.segmentIndex)
    : index;
  const id = String(snapshot?.segment?.previewPartId || segmentIndex);
  return {
    id,
    index: segmentIndex,
    location: { fileIndex: 0, unitId: id, segmentIndex },
    sourceInner: source,
    targetInner: target,
    sourceText: stripInlineTags(source),
    targetText: stripInlineTags(target),
    sourceTags: extractInlineTags(source),
    targetTags: extractInlineTags(target),
    targetRange: null
  };
}

/**
 * @param {import('@langlink/l10n-qa-core/types', { with: { 'resolution-mode': 'import' } }).QaIssue} issue
 * @returns {Record<string, unknown>}
 */
function mapCoreIssueToFinding(issue) {
  const metadata = RULE_METADATA[issue.ruleId] || { category: 'other', title: issue.ruleId };
  return {
    category: metadata.category,
    severity: mapSeverity(issue.severity),
    title: metadata.title,
    message: issue.message,
    sourceEvidence: issue.evidence,
    targetRange: issue.targetRange
      ? { start: issue.targetRange.start, length: Math.max(0, issue.targetRange.end - issue.targetRange.start) }
      : null,
    suggestedTranslation: issue.suggestion || '',
    ruleId: issue.ruleId,
    termId: issue.termId || '',
    confidence: 1,
    origin: 'deterministic'
  };
}

/**
 * @param {Record<string, any>} snapshot
 * @param {unknown[]} findings
 */
function runSupplementalChecks(snapshot, findings) {
  const source = String(snapshot?.segment?.source ?? '');
  const target = String(snapshot?.segment?.target ?? '');
  /** @type {Array<[string, RegExp, string, string]>} */
  const structures = [
    ['currencies', /(?:[$€£¥₹₩]|\b(?:USD|EUR|GBP|CNY|JPY|RMB|CAD|AUD|CHF)\b)/gi, 'Currency markers changed', 'Currency markers in source and target do not match.'],
    ['units', /\b\d+(?:[.,]\d+)?\s?(?:mm|cm|km|kg|mg|ml|l|°[CF]|kWh|MHz|GHz|GB|MB)\b/gi, 'Units changed', 'Measurements in source and target do not match.']
  ];
  for (const [ruleId, pattern, title, message] of structures) {
    const sourceItems = collect(pattern, source);
    const targetItems = collect(pattern, target);
    if (!sameMultiset(sourceItems, targetItems)) {
      addMismatch(findings, { ruleId, title, message, sourceEvidence: sourceItems.join(', ') });
    }
  }
}

/**
 * @param {Record<string, any>} snapshot
 * @param {unknown} terminologyMatches
 * @param {unknown[]} findings
 */
function runTerminologyMatches(snapshot, terminologyMatches, findings) {
  const target = String(snapshot?.segment?.target ?? '');
  for (const match of Array.isArray(terminologyMatches) ? terminologyMatches : []) {
    const entry = match.entry || match;
    const variants = [entry.targetTerm, ...(entry.allowedVariants || [])].filter(Boolean);
    const normalizedTarget = target.toLocaleLowerCase();
    const present = variants.some((variant) => normalizedTarget.includes(String(variant).toLocaleLowerCase()));
    const forbidden = entry.forbidden || entry.targetRules?.forbidden;
    const violated = entry.targetRules
      ? !evaluateTerminologyQa({ translatedText: target, matches: [match] }).ok
      : ((!forbidden && !present) || (forbidden && present));
    if (violated) {
      findings.push({
        category: 'terminology',
        severity: 'major',
        title: forbidden ? 'Forbidden terminology' : 'Required terminology missing',
        message: forbidden
          ? `Do not use “${entry.targetTerm}” for “${entry.sourceTerm}”.`
          : `Use “${entry.targetTerm}” for “${entry.sourceTerm}”.`,
        sourceEvidence: String(entry.sourceTerm || ''),
        suggestedTranslation: '',
        ruleId: forbidden ? 'forbidden-term' : 'required-term',
        termId: String(entry.id || ''),
        confidence: 1,
        origin: 'deterministic'
      });
    }
  }
}

/**
 * @param {Record<string, any>} snapshot
 * @param {unknown} rules
 * @param {unknown[]} findings
 * @returns {void}
 */
function runCustomRules(snapshot, rules, findings) {
  for (const rule of Array.isArray(rules) ? rules : []) {
    if (rule?.enabled === false) continue;
    const scopeText = rule.scope === 'source' ? snapshot.segment.source : snapshot.segment.target;
    let matched = false;
    try {
      if (rule.type === 'regex') matched = new RegExp(String(rule.pattern || ''), String(rule.flags || '')).test(scopeText);
      if (rule.type === 'contains') matched = scopeText.includes(String(rule.value || ''));
      if (rule.type === 'not-contains') matched = !scopeText.includes(String(rule.value || ''));
    } catch {
      // Invalid rule payload (e.g. malformed regex) skips the rule rather than failing the check.
      continue;
    }
    if (matched) {
      findings.push({
        category: rule.category || 'style',
        severity: rule.severity || 'minor',
        title: String(rule.name || 'Project rule'),
        message: String(rule.message || `Rule ${rule.name || rule.id || ''} matched.`),
        sourceEvidence: String(rule.pattern || rule.value || ''),
        suggestedTranslation: String(rule.suggestedTranslation || ''),
        ruleId: String(rule.id || 'custom-rule'),
        confidence: 1,
        origin: 'deterministic'
      });
    }
  }
}

/**
 * @typedef {Object} DeterministicCheckOptions
 * @property {unknown=} terminologyMatches
 * @property {unknown[]=} terminologyMatchesByIndex
 * @property {unknown=} rules
 * @property {unknown[]=} rulesByIndex
 * @property {readonly import('@langlink/l10n-qa-core/assets-types', { with: { 'resolution-mode': 'import' } }).GlossaryEntry[]=} glossary
 * @property {ReadonlyMap<string, import('@langlink/l10n-qa-core/types', { with: { 'resolution-mode': 'import' } }).QaTermHits>=} segmentTermHits
 * @property {readonly string[]=} enabledRules
 * @property {import('@langlink/l10n-qa-core/types', { with: { 'resolution-mode': 'import' } }).QaUntranslatedCopyOptions=} untranslatedCopy
 * @property {import('@langlink/l10n-qa-core/types', { with: { 'resolution-mode': 'import' } }).QaLocaleOptions=} locale
 * @property {import('@langlink/l10n-qa-core/types', { with: { 'resolution-mode': 'import' } }).QaConsistencyOptions=} consistency
 */

/**
 * @param {Array<Record<string, any>>} snapshots
 * @param {DeterministicCheckOptions} options
 * @returns {import('@langlink/l10n-qa-core/types', { with: { 'resolution-mode': 'import' } }).QaCheckOptions}
 */
function buildCoreOptions(snapshots, options) {
  /** @type {import('@langlink/l10n-qa-core/types', { with: { 'resolution-mode': 'import' } }).QaCheckOptions} */
  const coreOptions = {};
  if (Array.isArray(options.glossary)) coreOptions.glossary = options.glossary;
  if (options.segmentTermHits) coreOptions.segmentTermHits = options.segmentTermHits;
  if (Array.isArray(options.enabledRules)) coreOptions.enabledRules = options.enabledRules;
  if (options.untranslatedCopy) coreOptions.untranslatedCopy = options.untranslatedCopy;
  if (options.consistency) coreOptions.consistency = options.consistency;
  if (options.locale) {
    coreOptions.locale = options.locale;
  } else {
    const targetLocale = snapshots
      .map((snapshot) => String(snapshot?.languages?.target || '').trim())
      .find(Boolean);
    if (targetLocale) coreOptions.locale = { targetLocale };
  }
  return coreOptions;
}

/**
 * Run all deterministic QA checks across an entire document of snapshots,
 * including document-level rules (SOURCE_TARGET_INCONSISTENT, LEXICAL_INCONSISTENT,
 * TERMINOLOGY_INCONSISTENT) from @langlink/l10n-qa-core.
 *
 * @param {Array<Record<string, any>>} snapshots
 * @param {DeterministicCheckOptions=} options
 * @returns {{ findingsBySegment: Array<Array<Record<string, any>>>, coreResult: import('@langlink/l10n-qa-core/types', { with: { 'resolution-mode': 'import' } }).QaResult }}
 */
function runDocumentDeterministicChecks(snapshots, options = {}) {
  const list = Array.isArray(snapshots) ? snapshots : [];
  const coreSegments = list.map((snapshot, index) => toQaCoreSegment(snapshot, index));
  const coreResult = runCoreDeterministicChecks(coreSegments, buildCoreOptions(list, options));

  /** @type {Map<string, number>} */
  const indexBySegmentId = new Map();
  /** @type {Map<number, number>} */
  const indexBySegmentIndex = new Map();
  coreSegments.forEach((segment, position) => {
    if (!indexBySegmentId.has(segment.id)) indexBySegmentId.set(segment.id, position);
    if (!indexBySegmentIndex.has(segment.index)) indexBySegmentIndex.set(segment.index, position);
  });

  /** @type {Array<Array<Record<string, unknown>>>} */
  const rawFindingsBySegment = list.map(() => []);
  for (const issue of coreResult.issues) {
    const position = indexBySegmentId.get(issue.segmentId) ?? indexBySegmentIndex.get(issue.segmentIndex);
    if (position !== undefined && rawFindingsBySegment[position]) {
      rawFindingsBySegment[position].push(mapCoreIssueToFinding(issue));
    }
  }

  const findingsBySegment = list.map((snapshot, index) => {
    const findings = rawFindingsBySegment[index];
    runSupplementalChecks(snapshot, findings);
    const terminologyMatches = Array.isArray(options.terminologyMatchesByIndex)
      ? options.terminologyMatchesByIndex[index]
      : options.terminologyMatches;
    runTerminologyMatches(snapshot, terminologyMatches, findings);
    const rules = Array.isArray(options.rulesByIndex)
      ? options.rulesByIndex[index]
      : options.rules;
    runCustomRules(snapshot, rules, findings);
    return findings.map((finding) => normalizeFinding(finding, snapshot.revision.contentHash));
  });

  return { findingsBySegment, coreResult };
}

/**
 * @param {Record<string, any>} snapshot
 * @param {DeterministicCheckOptions=} options
 * @returns {Array<Record<string, any>>}
 */
function runDeterministicChecks(snapshot, options = {}) {
  return runDocumentDeterministicChecks([snapshot], options).findingsBySegment[0] || [];
}

module.exports = {
  QA_RULE_CATALOG,
  RULE_METADATA,
  runDeterministicChecks,
  runDocumentDeterministicChecks,
  toQaCoreSegment
};
