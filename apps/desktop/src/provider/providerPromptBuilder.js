const {
  getProjectMetadataEntries,
  hasStructuredMetadata,
  normalizeMemoQMetadata,
  normalizeSegmentMetadataItem
} = require('../shared/memoqMetadataNormalizer');
const {
  createTemplateContext,
  renderTemplate,
  SYSTEM_PROMPT_FORBIDDEN_PLACEHOLDERS
} = require('../shared/promptTemplate');
const {
  normalizeCustomTmMatchBuckets
} = require('../asset/assetTmMatcher');

const DEFAULT_PROFILE_SYSTEM_PROMPT = 'You are a professional translator working from {{source-language}} to {{target-language}}. Preserve placeholders, tags, formatting, and protected content. Follow the structured segment payload for terminology, memoQ TM hints, uploaded TM matches, and document context.';
const DEFAULT_PROFILE_USER_PROMPT = [
  'Translate the segment below and return only the translation.',
  'Use the segment payload fields for matched terminology, TM hints, and neighboring context whenever they are present.',
  '',
  'Source segment:',
  '{{source-text}}',
  '',
  // Conditional [before]{{token}}[after] wrappers stripped when placeholders are empty.
  '[Current target text:\n]{{target-text}}[\n]',
  '[Above source context:\n]{{above-source-text}}[\n]',
  '[Below source context:\n]{{below-source-text}}[\n]'
].join('\n');
const DEFAULT_BATCH_SYSTEM_PROMPT = 'You are translating a batch from {{source-language}} to {{target-language}}. Keep terminology, placeholders, and formatting consistent across every segment. Use each segment payload for matched terminology, memoQ TM hints, uploaded TM matches, and document context.';
const DEFAULT_BATCH_USER_PROMPT = [
  'Translate the segment below and return only the translation for that segment.',
  'Use the segment payload fields for matched terminology and TM hints whenever they are present.',
  '',
  'Source segment:',
  '{{source-text}}'
].join('\n');
const STRUCTURED_PROMPT_SCHEMA_VERSION = 'structured-v2';

/**
 * @typedef {Object} PromptBuilderHelpers
 * @property {(requestType: unknown) => string=} normalizeRequestType
 */

/**
 * @typedef {Object} PromptProfileInput
 * @property {string=} translationStyle
 * @property {boolean=} useMetadata
 * @property {boolean=} useBestFuzzyTm
 * @property {boolean=} useCustomTm
 * @property {unknown=} customTmMatchBuckets
 * @property {boolean=} usePreviewContext
 * @property {boolean=} usePreviewFullText
 * @property {boolean=} usePreviewSummary
 * @property {boolean=} usePreviewAboveBelow
 * @property {boolean=} usePreviewTargetText
 * @property {string=} systemPrompt
 * @property {string=} userPrompt
 * @property {{ single?: { systemPrompt?: unknown, userPrompt?: unknown }, batch?: { systemPrompt?: unknown, userPrompt?: unknown }}=} promptTemplates
 * @property {string=} assistantAdditionalInstruction
 */

/**
 * @typedef {Object} PromptPreviewContextInput
 * @property {string=} documentName
 * @property {string=} documentId
 * @property {string=} activePreviewPartId
 * @property {string=} summary
 * @property {string=} fullText
 * @property {{ documentName?: string, documentGuid?: string }=} sourceDocument
 */

/**
 * @typedef {Object} SegmentPreviewContextInput
 * @property {string=} previewPartId
 * @property {string=} targetText
 * @property {string=} above
 * @property {string=} below
 * @property {string=} aboveSourceText
 * @property {string=} aboveTargetText
 * @property {string=} belowSourceText
 * @property {string=} belowTargetText
 */

/**
 * @typedef {Object} PromptAssetContextInput
 * @property {string=} glossaryText
 * @property {string=} tbMetadataText
 * @property {string=} briefText
 * @property {string=} glossaryFingerprint
 * @property {string=} briefFingerprint
 * @property {string=} customTmFingerprint
 */

/**
 * @typedef {Object} CustomTmMatchInput
 * @property {string=} sourceText
 * @property {string=} targetText
 * @property {number|string=} score
 * @property {string=} bucket
 * @property {string=} scoreType
 * @property {string=} assetName
 * @property {boolean=} contextMatched
 */

/**
 * @typedef {Object} PromptTbContextInput
 * @property {string=} glossaryText
 * @property {string=} tbMetadataText
 * @property {string=} sourcePlainText
 * @property {Array<{ sourceTerm?: string, targetTerm?: string, forbidden?: boolean }>=} termHits
 * @property {CustomTmMatchInput[]=} customTmMatches
 */

/**
 * @typedef {Object} PromptSegmentInput
 * @property {unknown=} index
 * @property {unknown=} sourceText
 * @property {unknown=} plainText
 * @property {unknown=} tmSource
 * @property {unknown=} tmTarget
 * @property {PromptTbContextInput=} tbContext
 * @property {CustomTmMatchInput[]=} customTmMatches
 * @property {Record<string, unknown>=} segmentMetadata
 * @property {SegmentPreviewContextInput | null=} previewContext
 * @property {Record<string, any> | null=} neighborContext
 */

/**
 * @param {Record<string, any>} metadata
 * @param {Record<string, any>} segmentMetadata
 */
function createMetadataSection(metadata, segmentMetadata) {
  const normalizedMetadata = normalizeMemoQMetadata(metadata);
  const sections = [];
  const projectEntries = getProjectMetadataEntries(normalizedMetadata);

  if (projectEntries.length) {
    sections.push([
      'Project context:',
      ...projectEntries.map(([label, value]) => `- ${label}: ${value}`)
    ].join('\n'));
  }

  const normalizedSegmentMetadata = segmentMetadata ? normalizeSegmentMetadataItem(segmentMetadata) : null;
  const segmentLines = [];

  if (normalizedMetadata.segmentStatus !== '' && !normalizedSegmentMetadata) {
    segmentLines.push(`- Segment status: ${normalizedMetadata.segmentStatus}`);
  }

  if (normalizedSegmentMetadata) {
    if (normalizedSegmentMetadata.segmentId) {
      segmentLines.push(`- Segment ID: ${normalizedSegmentMetadata.segmentId}`);
    }
    if (normalizedSegmentMetadata.segmentStatus !== '') {
      segmentLines.push(`- Segment status: ${normalizedSegmentMetadata.segmentStatus}`);
    }
    if (normalizedSegmentMetadata.segmentIndex >= 0) {
      segmentLines.push(`- Segment index: ${normalizedSegmentMetadata.segmentIndex}`);
    }
  }

  if (segmentLines.length) {
    sections.push(['Segment metadata:', ...segmentLines].join('\n'));
  }

  return sections;
}

/**
 * @param {PromptProfileInput} profile
 * @param {unknown} requestType
 * @param {unknown} renderedUserPrompt
 * @param {PromptBuilderHelpers=} helpers
 */
function createInstructionSection(profile, requestType, renderedUserPrompt, helpers = {}) {
  const normalizedRequestType = helpers.normalizeRequestType
    ? helpers.normalizeRequestType(requestType)
    : String(requestType || 'Plaintext');
  const lines = [
    'Translate the source text faithfully.',
    'Return only the translated text without commentary.'
  ];

  if (renderedUserPrompt) {
    lines.push(`Profile instructions:\n${renderedUserPrompt}`);
  }

  if (normalizedRequestType === 'OnlyFormatting') {
    lines.push('Preserve formatting tags and inline structure exactly.');
  } else if (normalizedRequestType === 'BothFormattingAndTags') {
    lines.push('Preserve every formatting tag, inline tag, attribute, and entity exactly.');
  } else {
    lines.push('Return plain text only. Do not add markup, code fences, or hidden tags.');
  }

  return lines.join('\n');
}

/**
 * @param {PromptProfileInput} profile
 * @param {unknown} tmSource
 * @param {unknown} tmTarget
 */
function createTmSection(profile, tmSource, tmTarget) {
  if (profile?.useBestFuzzyTm === false) {
    return '';
  }

  const lines = [];
  if (tmTarget) {
    lines.push(`- Best fuzzy TM target: ${tmTarget}`);
  }
  if (tmSource) {
    lines.push(`- Best fuzzy TM source: ${tmSource}`);
  }

  return lines.length ? ['Translation memory hints:', ...lines].join('\n') : '';
}

/**
 * @param {PromptPreviewContextInput=} previewContext
 * @param {SegmentPreviewContextInput=} segmentPreviewContext
 * @param {PromptProfileInput=} profile
 */
function createPreviewSections(previewContext = {}, segmentPreviewContext = {}, profile = {}) {
  if (profile?.usePreviewContext === false) {
    return [];
  }

  const shared = previewContext && typeof previewContext === 'object' ? previewContext : {};
  const segment = segmentPreviewContext && typeof segmentPreviewContext === 'object' ? segmentPreviewContext : {};
  const sections = [];
  const documentLines = [];
  const documentName = shared.documentName || shared.sourceDocument?.documentName || '';
  const documentGuid = shared.documentId || shared.sourceDocument?.documentGuid || '';
  const activePreviewPartId = shared.activePreviewPartId || '';

  if (documentName) {
    documentLines.push(`- Document name: ${documentName}`);
  }
  if (documentGuid) {
    documentLines.push(`- Document ID: ${documentGuid}`);
  }
  if (activePreviewPartId) {
    documentLines.push(`- Active preview part: ${activePreviewPartId}`);
  }
  if (documentLines.length) {
    sections.push(['Preview document context:', ...documentLines].join('\n'));
  }

  if (profile?.usePreviewSummary !== false && shared.summary) {
    sections.push(`Document summary:\n${shared.summary}`);
  }

  if (profile?.usePreviewFullText !== false && shared.fullText) {
    sections.push(`Preview full text:\n${shared.fullText}`);
  }

  const segmentLines = [];
  if (segment.previewPartId) {
    segmentLines.push(`- Preview part ID: ${segment.previewPartId}`);
  }
  if (profile?.usePreviewTargetText !== false && segment.targetText) {
    segmentLines.push(`- Current target text: ${segment.targetText}`);
  }
  if (segmentLines.length) {
    sections.push(['Focused preview part:', ...segmentLines].join('\n'));
  }

  if (profile?.usePreviewAboveBelow !== false && segment.aboveSourceText) {
    sections.push(`Above source context:\n${segment.aboveSourceText}`);
  }
  if (profile?.usePreviewAboveBelow !== false && segment.aboveTargetText) {
    sections.push(`Above target context:\n${segment.aboveTargetText}`);
  }
  if (profile?.usePreviewAboveBelow !== false && segment.belowSourceText) {
    sections.push(`Below source context:\n${segment.belowSourceText}`);
  }
  if (profile?.usePreviewAboveBelow !== false && segment.belowTargetText) {
    sections.push(`Below target context:\n${segment.belowTargetText}`);
  }

  return sections.filter(Boolean);
}

/**
 * @typedef {Object} PromptTemplateContextArgs
 * @property {unknown} sourceLanguage
 * @property {unknown} targetLanguage
 * @property {unknown=} sourceText
 * @property {unknown=} tmSource
 * @property {unknown=} tmTarget
 * @property {PromptProfileInput=} profile
 * @property {PromptAssetContextInput=} assetContext
 * @property {PromptTbContextInput=} tbContext
 * @property {PromptPreviewContextInput=} previewContext
 * @property {SegmentPreviewContextInput | null=} segmentPreviewContext
 */

/**
 * @param {PromptTemplateContextArgs} args
 * @returns {Record<string, string>}
 */
function buildPromptTemplateContext({
  sourceLanguage,
  targetLanguage,
  sourceText,
  tmSource,
  tmTarget,
  profile,
  assetContext,
  tbContext,
  previewContext,
  segmentPreviewContext
}) {
  const shared = previewContext && typeof previewContext === 'object' ? previewContext : {};
  const segment = segmentPreviewContext && typeof segmentPreviewContext === 'object' ? segmentPreviewContext : {};
  const normalizedAssetContext = assetContext && typeof assetContext === 'object' ? assetContext : {};
  const normalizedTbContext = tbContext && typeof tbContext === 'object' ? tbContext : {};
  const hasSegmentGlossary = Object.prototype.hasOwnProperty.call(normalizedTbContext, 'glossaryText');
  const hasSegmentTbMetadata = Object.prototype.hasOwnProperty.call(normalizedTbContext, 'tbMetadataText');
  const customTmMatches = Array.isArray(normalizedTbContext.customTmMatches)
    ? normalizedTbContext.customTmMatches
    : [];
  const topCustomTmMatch = customTmMatches[0] || null;

  return createTemplateContext({
    sourceLanguage,
    targetLanguage,
    sourceText,
    targetText: segment.targetText,
    tmSource: profile?.useBestFuzzyTm === false ? '' : tmSource,
    tmTarget: profile?.useBestFuzzyTm === false ? '' : tmTarget,
    glossaryText: String(hasSegmentGlossary ? (normalizedTbContext.glossaryText || '') : (normalizedAssetContext.glossaryText || '')),
    tbMetadataText: String(hasSegmentTbMetadata ? (normalizedTbContext.tbMetadataText || '') : (normalizedAssetContext.tbMetadataText || '')),
    briefText: normalizedAssetContext.briefText,
    customTmSourceText: profile?.useCustomTm === false ? '' : (topCustomTmMatch?.sourceText || ''),
    customTmTargetText: profile?.useCustomTm === false ? '' : (topCustomTmMatch?.targetText || ''),
    aboveText: segment.above,
    belowText: segment.below,
    aboveSourceText: segment.aboveSourceText,
    aboveTargetText: segment.aboveTargetText,
    belowSourceText: segment.belowSourceText,
    belowTargetText: segment.belowTargetText,
    summaryText: shared.summary,
    fullText: shared.fullText
  });
}

/**
 * @typedef {{ systemPrompt: string, userPrompt: string }} ProfilePromptTemplateEntry
 */

/**
 * @param {Record<string, any>=} template
 * @param {Record<string, any>=} defaults
 * @returns {ProfilePromptTemplateEntry}
 */
function normalizeProfilePromptTemplateEntry(template = {}, defaults = {}) {
  return {
    systemPrompt: String(template?.systemPrompt || defaults.systemPrompt || DEFAULT_PROFILE_SYSTEM_PROMPT).trim() || DEFAULT_PROFILE_SYSTEM_PROMPT,
    userPrompt: String(template?.userPrompt || defaults.userPrompt || DEFAULT_PROFILE_USER_PROMPT).trim() || DEFAULT_PROFILE_USER_PROMPT
  };
}

/**
 * @param {Record<string, any>=} profile
 * @returns {boolean}
 */
function hasExplicitPromptTemplateOverrides(profile = {}) {
  if (String(profile?.systemPrompt || '').trim() || String(profile?.userPrompt || '').trim()) {
    return true;
  }

  const promptTemplates = profile?.promptTemplates && typeof profile.promptTemplates === 'object'
    ? profile.promptTemplates
    : null;
  if (!promptTemplates) {
    return false;
  }

  return ['single', 'batch'].some((mode) => {
    const template = promptTemplates?.[mode];
    return template && (
      String(template.systemPrompt || '').trim()
      || String(template.userPrompt || '').trim()
    );
  });
}

/**
 * @param {PromptProfileInput=} profile
 * @param {string=} mode
 * @returns {ProfilePromptTemplateEntry}
 */
function resolveProfilePromptTemplate(profile = {}, mode = 'single') {
  const legacyTemplate = normalizeProfilePromptTemplateEntry({
    systemPrompt: profile?.systemPrompt,
    userPrompt: profile?.userPrompt
  });
  const promptTemplates = profile?.promptTemplates && typeof profile.promptTemplates === 'object'
    ? profile.promptTemplates
    : {};
  const singleTemplate = normalizeProfilePromptTemplateEntry(promptTemplates.single, legacyTemplate);

  if (mode === 'batch') {
    return promptTemplates.batch && typeof promptTemplates.batch === 'object'
      ? normalizeProfilePromptTemplateEntry(promptTemplates.batch, {
        systemPrompt: DEFAULT_BATCH_SYSTEM_PROMPT,
        userPrompt: DEFAULT_BATCH_USER_PROMPT
      })
      : normalizeProfilePromptTemplateEntry({}, {
        systemPrompt: DEFAULT_BATCH_SYSTEM_PROMPT,
        userPrompt: DEFAULT_BATCH_USER_PROMPT
      });
  }

  return singleTemplate;
}

/**
 * @typedef {Object} DocumentContextInput
 * @property {Record<string, unknown>=} metadata
 * @property {PromptPreviewContextInput=} previewContext
 * @property {PromptProfileInput=} profile
 * @property {boolean=} includeSummary
 */

/**
 * @typedef {Object} DocumentContext
 * @property {Array<{ label: string, value: string }>} projectMetadata
 * @property {string} documentName
 * @property {string} documentId
 * @property {string=} summary
 */

/**
 * @param {DocumentContextInput} args
 * @returns {DocumentContext}
 */
function buildDocumentContext({ metadata, previewContext, profile, includeSummary = false }) {
  /** @type {DocumentContext} */
  const documentContext = {
    projectMetadata: [],
    documentName: '',
    documentId: ''
  };

  if (profile?.useMetadata !== false && hasStructuredMetadata(metadata)) {
    documentContext.projectMetadata = getProjectMetadataEntries(normalizeMemoQMetadata(metadata))
      .map(([label, value]) => ({ label, value }));
  }

  if (profile?.usePreviewContext !== false) {
    documentContext.documentName = String(previewContext?.documentName || previewContext?.sourceDocument?.documentName || '');
    documentContext.documentId = String(previewContext?.documentId || previewContext?.sourceDocument?.documentGuid || '');
    if (includeSummary) {
      documentContext.summary = profile?.usePreviewSummary === false ? '' : String(previewContext?.summary || '');
    }
  }

  return documentContext;
}

/**
 * @typedef {Object} NeighborSegmentView
 * @property {number} index
 * @property {string} sourceText
 * @property {string} targetText
 */

/**
 * @typedef {Object} NeighborContextView
 * @property {NeighborSegmentView | null} previousSegment
 * @property {NeighborSegmentView | null} nextSegment
 */

/**
 * @param {Record<string, any>=} segment
 * @returns {NeighborContextView}
 */
function buildNeighborContext(segment = {}) {
  const previous = segment?.neighborContext?.previousSegment || null;
  const next = segment?.neighborContext?.nextSegment || null;

  return {
    previousSegment: previous ? {
      index: Number(previous.index),
      sourceText: String(previous.sourceText || ''),
      targetText: String(previous.targetText || '')
    } : null,
    nextSegment: next ? {
      index: Number(next.index),
      sourceText: String(next.sourceText || ''),
      targetText: String(next.targetText || '')
    } : null
  };
}

/**
 * @param {{ segment: PromptSegmentInput, sourceLanguage: unknown, targetLanguage: unknown, previewContext?: PromptPreviewContextInput, profile?: PromptProfileInput, assetContext?: PromptAssetContextInput, mode?: string }} args
 */
function renderSegmentProfileInstructions({
  segment,
  sourceLanguage,
  targetLanguage,
  previewContext,
  profile,
  assetContext,
  mode = 'single'
}) {
  const template = resolveProfilePromptTemplate(profile, mode);
  if (!template.userPrompt) {
    return '';
  }

  const templateContext = buildPromptTemplateContext({
    sourceLanguage,
    targetLanguage,
    sourceText: segment.sourceText,
    tmSource: segment.tmSource,
    tmTarget: segment.tmTarget,
    profile,
    assetContext,
    tbContext: {
      ...(segment.tbContext || {}),
      customTmMatches: Array.isArray(segment.customTmMatches) ? segment.customTmMatches : []
    },
    previewContext,
    segmentPreviewContext: segment.previewContext || null
  });

  return renderTemplate(template.userPrompt, templateContext, {
    fieldLabel: 'User prompt',
    fieldName: 'userPrompt'
  });
}

/**
 * @typedef {Object} StructuredCustomTmMatch
 * @property {string} sourceText
 * @property {string} targetText
 * @property {number} score
 * @property {string} bucket
 * @property {string} scoreType
 * @property {string} assetName
 * @property {boolean} contextMatched
 */

/**
 * @typedef {Object} StructuredSegmentPayload
 * @property {number} index
 * @property {string} sourceText
 * @property {string} sourcePlainText
 * @property {Array<{ sourceTerm?: string, targetTerm?: string, forbidden?: boolean }>} matchedTerms
 * @property {NeighborContextView} neighborContext
 * @property {{ sourceText: string, targetText: string, available: boolean }} tmHints
 * @property {{ matches: StructuredCustomTmMatch[], available: boolean, selectedBuckets: string[], guidance: string }} customTmMatches
 * @property {{ instructions: string, tbMetadataText: string, matches: Array<{ sourceTerm?: string, targetTerm?: string, forbidden?: boolean }>, available: boolean }} terminology
 * @property {import('../shared/memoqMetadataNormalizer').NormalizedSegmentMetadataItem | null} segmentMetadata
 * @property {{ targetText: string, previewPartId: string } | null} previewContext
 * @property {string} profileInstructions
 */

/**
 * @param {{ segment: PromptSegmentInput, profile?: PromptProfileInput, profileInstructions?: string }} args
 * @returns {StructuredSegmentPayload}
 */
function buildSegmentPayload({
  segment,
  profile,
  profileInstructions = ''
}) {
  const tmSourceText = profile?.useBestFuzzyTm === false ? '' : String(segment.tmSource || '');
  const tmTargetText = profile?.useBestFuzzyTm === false ? '' : String(segment.tmTarget || '');
  const selectedBuckets = profile?.useCustomTm === false ? [] : normalizeCustomTmMatchBuckets(profile?.customTmMatchBuckets);
  const customTmMatches = profile?.useCustomTm === false
    ? []
    : (Array.isArray(segment.customTmMatches) ? segment.customTmMatches : [])
      .map((/** @type {CustomTmMatchInput} */ match) => ({
        sourceText: String(match.sourceText || ''),
        targetText: String(match.targetText || ''),
        score: Number(match.score || 0),
        bucket: String(match.bucket || ''),
        scoreType: String(match.scoreType || 'AI Hub TM score'),
        assetName: String(match.assetName || ''),
        contextMatched: match.contextMatched === true
      }))
      .filter((/** @type {StructuredCustomTmMatch} */ match) => match.sourceText && match.targetText);
  const matchedTerms = Array.isArray(segment?.tbContext?.termHits) ? segment.tbContext.termHits : [];
  const terminologyInstructions = String(segment?.tbContext?.glossaryText || '');
  const tbMetadataText = String(segment?.tbContext?.tbMetadataText || '');

  return {
    index: Number(segment.index),
    sourceText: String(segment.sourceText || ''),
    sourcePlainText: String(segment?.tbContext?.sourcePlainText || segment.plainText || segment.sourceText || ''),
    matchedTerms,
    neighborContext: buildNeighborContext(segment),
    tmHints: {
      sourceText: tmSourceText,
      targetText: tmTargetText,
      available: Boolean(tmSourceText || tmTargetText)
    },
    customTmMatches: {
      matches: customTmMatches,
      available: customTmMatches.length > 0,
      selectedBuckets,
      guidance: customTmMatches.length
        ? 'memoQ tmHints are the official project best fuzzy reference and take priority when sources conflict. Use uploaded TM 101%, 100%, and 95-99 AI Hub TM score matches as strong supplemental guidance; use 85-94 as preferred style or terminology reference; use 75-84 as weak terminology or consistency reference; use <75 only as low-confidence context when explicitly selected.'
        : ''
    },
    terminology: {
      instructions: terminologyInstructions,
      tbMetadataText,
      matches: matchedTerms,
      available: Boolean(terminologyInstructions || tbMetadataText || matchedTerms.length)
    },
    segmentMetadata: profile?.useMetadata === false
      ? null
      : normalizeSegmentMetadataItem(segment.segmentMetadata || {}, Number(segment.index)),
    previewContext: profile?.usePreviewContext === false ? null : {
      targetText: profile?.usePreviewTargetText === false ? '' : String(segment?.previewContext?.targetText || ''),
      previewPartId: String(segment?.previewContext?.previewPartId || '')
    },
    profileInstructions: String(profileInstructions || '')
  };
}

/**
 * @param {any[]} lines
 * @param {unknown} title
 * @param {any[]=} entries
 * @returns {void}
 */
function pushMarkdownSection(lines, title, entries = []) {
  const normalizedEntries = entries.filter(Boolean);
  if (!normalizedEntries.length) {
    return;
  }

  lines.push(`## ${title}`);
  lines.push(...normalizedEntries);
}

/**
 * @typedef {Object} StableSystemPromptArgs
 * @property {unknown} sourceLanguage
 * @property {unknown} targetLanguage
 * @property {unknown=} requestType
 * @property {Record<string, unknown>=} metadata
 * @property {PromptPreviewContextInput=} previewContext
 * @property {PromptProfileInput=} profile
 * @property {Record<string, string>} templateContext
 * @property {'single' | 'batch' | string=} mode
 * @property {string=} operation
 * @property {PromptBuilderHelpers=} helpers
 */

/**
 * @param {StableSystemPromptArgs} args
 * @returns {string}
 */
function buildStableSystemPrompt({
  sourceLanguage,
  targetLanguage,
  requestType,
  metadata,
  previewContext,
  profile,
  templateContext,
  mode,
  operation = 'translate',
  helpers = {}
}) {
  const normalizedRequestType = helpers.normalizeRequestType
    ? helpers.normalizeRequestType(requestType)
    : String(requestType || 'Plaintext');
  const templatePair = resolveProfilePromptTemplate(profile, mode);
  const renderedSystemPrompt = renderTemplate(templatePair.systemPrompt, templateContext, {
    fieldLabel: 'System prompt',
    fieldName: 'systemPrompt',
    disallowedTokens: SYSTEM_PROMPT_FORBIDDEN_PLACEHOLDERS
  });
  const documentContext = buildDocumentContext({ metadata, previewContext, profile, includeSummary: true });
  const lines = ['# Translation Request'];

  pushMarkdownSection(lines, 'Task', [
    `- ${renderedSystemPrompt}`,
    operation === 'polish'
      ? '- Polish the current target text against the source. Actively correct unnatural literal wording, fluency, grammar, terminology, and target-locale conventions. Return the best revised target; do not echo it unchanged when any linguistic or stylistic improvement is possible.'
      : '- Translate the source text faithfully.'
  ]);
  pushMarkdownSection(lines, 'Output', [
    '- Return only JSON that matches the requested schema.',
    '- Do not explain your reasoning.',
    '- Schema: `{"translations":[{"index":<number>,"text":"<translation>"}]}`'
  ]);
  pushMarkdownSection(lines, 'Languages', [
    `- Source: ${sourceLanguage || ''}`,
    `- Target: ${targetLanguage || ''}`
  ]);

  const constraintLines = [];
  if (normalizedRequestType === 'OnlyFormatting') {
    constraintLines.push('- Preserve formatting tags and inline structure exactly.');
  } else if (normalizedRequestType === 'BothFormattingAndTags') {
    constraintLines.push('- Preserve every formatting tag, inline tag, attribute, and entity exactly.');
  } else {
    constraintLines.push('- Return translated plain text only inside the JSON output.');
  }

  constraintLines.push(
    '- Preserve protected symbols, numbers, codes, and placeholders.',
    '- Follow matched terminology whenever it is present.',
    '- If a term is forbidden, do not use the forbidden target form.'
  );
  pushMarkdownSection(lines, 'Constraints', constraintLines);

  if (String(profile?.translationStyle || '').trim()) {
    pushMarkdownSection(lines, 'Translation Style', [
      `- ${String(profile?.translationStyle || '').trim()}`
    ]);
  }

  if (String(profile?.assistantAdditionalInstruction || '').trim()) {
    pushMarkdownSection(lines, 'Additional Instructions', [`- ${String(profile?.assistantAdditionalInstruction || '').trim()}`]);
  }

  if (documentContext.projectMetadata.length) {
    pushMarkdownSection(lines, 'Project Metadata', documentContext.projectMetadata.map((/** @type {any} */ item) => `- ${item.label}: ${item.value}`));
  }

  const documentEntries = [];
  if (documentContext.documentName || documentContext.documentId) {
    if (documentContext.documentName) {
      documentEntries.push(`- Document name: ${documentContext.documentName}`);
    }
    if (documentContext.documentId) {
      documentEntries.push(`- Document ID: ${documentContext.documentId}`);
    }
  }

  if (documentContext.summary) {
    documentEntries.push(`- Summary: ${documentContext.summary}`);
  }
  pushMarkdownSection(lines, 'Document Context', documentEntries);
  return lines.join('\n\n');
}

/**
 * @typedef {Object} StructuredRequestPayload
 * @property {string} schemaVersion
 * @property {string} operation
 * @property {string} requestType
 * @property {string} sourceLanguage
 * @property {string} targetLanguage
 * @property {DocumentContext} documentContext
 * @property {{ profileInstructions: string }} sharedInstructions
 * @property {StructuredSegmentPayload[]} segments
 */

/**
 * @typedef {Object} BuildRequestPayloadArgs
 * @property {unknown} sourceLanguage
 * @property {unknown} targetLanguage
 * @property {unknown=} requestType
 * @property {Record<string, unknown>=} metadata
 * @property {PromptPreviewContextInput=} previewContext
 * @property {PromptProfileInput=} profile
 * @property {PromptSegmentInput[]=} segments
 * @property {PromptAssetContextInput=} assetContext
 * @property {string=} operation
 */

/**
 * @param {BuildRequestPayloadArgs} args
 * @returns {StructuredRequestPayload}
 */
function buildRequestPayload({
  sourceLanguage,
  targetLanguage,
  requestType,
  metadata,
  previewContext,
  profile,
  segments,
  assetContext,
  operation = 'translate'
}) {
  const normalizedSegments = Array.isArray(segments) ? segments : [];
  const mode = normalizedSegments.length > 1 ? 'batch' : 'single';
  const shouldRenderProfileInstructions = hasExplicitPromptTemplateOverrides(profile);
  const segmentInstructions = shouldRenderProfileInstructions
    ? normalizedSegments.map((/** @type {PromptSegmentInput} */ segment) => renderSegmentProfileInstructions({
      segment,
      sourceLanguage,
      targetLanguage,
      previewContext,
      profile,
      assetContext,
      mode
    }))
    : [];
  const nonEmptyInstructions = segmentInstructions.filter((value) => String(value || '').trim());
  const sharedProfileInstructions = nonEmptyInstructions.length
    && nonEmptyInstructions.every((value) => value === nonEmptyInstructions[0])
    ? nonEmptyInstructions[0]
    : (mode === 'single' ? (segmentInstructions[0] || '') : '');

  return {
    schemaVersion: STRUCTURED_PROMPT_SCHEMA_VERSION,
    operation,
    requestType: String(requestType || 'Plaintext'),
    sourceLanguage: String(sourceLanguage || ''),
    targetLanguage: String(targetLanguage || ''),
    documentContext: buildDocumentContext({ metadata, previewContext, profile }),
    sharedInstructions: {
      profileInstructions: String(sharedProfileInstructions || '')
    },
    segments: normalizedSegments.map((segment, index) => buildSegmentPayload({
      segment,
      profile,
      profileInstructions: sharedProfileInstructions ? '' : segmentInstructions[index]
    }))
  };
}

/**
 * @typedef {Object} BuildPromptArgs
 * @property {unknown} sourceLanguage
 * @property {unknown} targetLanguage
 * @property {unknown} sourceText
 * @property {unknown=} tmSource
 * @property {unknown=} tmTarget
 * @property {Record<string, unknown>=} metadata
 * @property {PromptPreviewContextInput=} previewContext
 * @property {SegmentPreviewContextInput=} segmentPreviewContext
 * @property {PromptProfileInput=} profile
 * @property {unknown=} requestType
 * @property {PromptAssetContextInput=} assetContext
 * @property {PromptTbContextInput=} tbContext
 * @property {CustomTmMatchInput[]=} customTmMatches
 * @property {Record<string, unknown>=} segmentMetadata
 * @property {Record<string, any>=} neighborContext
 * @property {string=} operation
 */

/**
 * @typedef {Object} BuiltPrompt
 * @property {string} systemPrompt
 * @property {string} prompt
 * @property {StructuredRequestPayload} payload
 * @property {StructuredSegmentPayload | null} renderedSegment
 */

/**
 * @param {BuildPromptArgs} args
 * @param {PromptBuilderHelpers=} helpers
 * @returns {BuiltPrompt}
 */
function buildPrompt(args, helpers = {}) {
  const {
    sourceLanguage,
    targetLanguage,
    sourceText,
    tmSource,
    tmTarget,
    metadata,
    previewContext,
    segmentPreviewContext,
    profile,
    requestType,
    assetContext,
    tbContext,
    customTmMatches,
    segmentMetadata,
    neighborContext,
    operation = 'translate'
  } = args;
  const normalizedTbContext = {
    ...(tbContext || {}),
    customTmMatches: Array.isArray(customTmMatches) ? customTmMatches : []
  };
  const templateContext = buildPromptTemplateContext({
    sourceLanguage,
    targetLanguage,
    sourceText,
    tmSource,
    tmTarget,
    profile,
    assetContext,
    tbContext: normalizedTbContext,
    previewContext,
    segmentPreviewContext
  });
  const segment = {
    index: Number(segmentMetadata?.segmentIndex ?? 0),
    sourceText,
    plainText: tbContext?.sourcePlainText || sourceText,
    tmSource,
    tmTarget,
    customTmMatches: Array.isArray(customTmMatches) ? customTmMatches : [],
    segmentMetadata,
    previewContext: segmentPreviewContext || null,
    tbContext: normalizedTbContext,
    neighborContext: neighborContext || null
  };
  const payload = buildRequestPayload({
    sourceLanguage,
    targetLanguage,
    requestType,
    metadata,
    previewContext,
    profile,
    segments: [segment],
    assetContext,
    operation
  });

  return {
    systemPrompt: buildStableSystemPrompt({
      sourceLanguage,
      targetLanguage,
      requestType,
      metadata,
      previewContext,
      profile,
      templateContext,
      mode: 'single',
      operation,
      helpers
    }),
    prompt: JSON.stringify(payload, null, 2),
    payload,
    renderedSegment: payload.segments[0] || null
  };
}

/**
 * @typedef {Object} BuildBatchPromptArgs
 * @property {unknown} sourceLanguage
 * @property {unknown} targetLanguage
 * @property {PromptSegmentInput[]=} segments
 * @property {Record<string, unknown>=} metadata
 * @property {PromptPreviewContextInput=} previewContext
 * @property {PromptProfileInput=} profile
 * @property {unknown=} requestType
 * @property {PromptAssetContextInput=} assetContext
 */

/**
 * @typedef {Object} BuiltBatchPrompt
 * @property {string} systemPrompt
 * @property {string} prompt
 * @property {StructuredRequestPayload} payload
 * @property {StructuredSegmentPayload[]} renderedBatchInstructions
 */

/**
 * @param {BuildBatchPromptArgs} args
 * @param {PromptBuilderHelpers=} helpers
 * @returns {BuiltBatchPrompt}
 */
function buildBatchPrompt(args, helpers = {}) {
  const {
    sourceLanguage,
    targetLanguage,
    segments,
    metadata,
    previewContext,
    profile,
    requestType,
    assetContext
  } = args;
  const templateContext = buildPromptTemplateContext({
    sourceLanguage,
    targetLanguage,
    profile,
    assetContext,
    previewContext
  });
  const payload = buildRequestPayload({
    sourceLanguage,
    targetLanguage,
    requestType,
    metadata,
    previewContext,
    profile,
    segments,
    assetContext
  });

  return {
    systemPrompt: buildStableSystemPrompt({
      sourceLanguage,
      targetLanguage,
      requestType,
      metadata,
      previewContext,
      profile,
      templateContext,
      mode: 'batch',
      helpers
    }),
    prompt: JSON.stringify(payload, null, 2),
    payload,
    renderedBatchInstructions: payload.segments
  };
}

module.exports = {
  STRUCTURED_PROMPT_SCHEMA_VERSION,
  buildBatchPrompt,
  buildPrompt,
  buildPromptTemplateContext,
  createInstructionSection,
  createMetadataSection,
  createPreviewSections,
  createTmSection,
  resolveProfilePromptTemplate
};
