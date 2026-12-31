'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

const { createRuntimeQaService } = require('../src/runtime/runtimeQaService');

function createHarness(document = null, live = {}) {
  const savedResults = [];
  const feedback = [];
  const state = {
    profiles: [],
    providers: [],
    assets: [],
    promptPresets: [],
    defaultProfileId: ''
  };
  const service = createRuntimeQaService({
    persistence: {
      saveQaResult(result) {
        savedResults.push(result);
        return result;
      },
      saveQaFeedback(entry) {
        feedback.push(entry);
        return entry;
      },
      listQaResults() {
        return savedResults;
      }
    },
    loadState: () => state,
    secretStore: { get: async () => '' },
    providerRegistry: {},
    previewContextClient: document ? {
      readActiveDocument: () => document,
      getStatus: () => ({
        running: true, connected: true, activeDocumentId: document.documentId,
        activeDocumentRevision: document.revision, activePreviewPartIds: document.activePreviewPartIds,
        activeSourceLanguage: document.sourceLanguage, activeTargetLanguage: document.targetLanguage, ...live
      })
    } : null,
    previewSettleMs: 0,
    parsedAssetCache: new Map(),
    performTranslation: async () => ({ statusCode: 500, body: { success: false } }),
    runtimeLogger: { warn() {} },
    nowIso: () => '2026-08-20T00:00:00.000Z',
    selectModel: () => null,
    hasSmartTbParsingCapability: () => false
  });
  return { service, savedResults, feedback, state };
}

function previewDocument() {
  return {
    documentId: 'doc', documentName: 'Local only', revision: 7,
    sourceLanguage: 'en', targetLanguage: 'fr', activePreviewPartIds: ['part'],
    parts: [{ previewPartId: 'part', segmentIndex: 5, sourceText: 'Save 12 files', targetText: 'Sauver 15 fichiers' }]
  };
}

test('keep request-only settings but re-read glossary, rules, mapping and preview revision for a live review', async () => {
  const document = previewDocument();
  const { service, state } = createHarness(document);
  const root = mkdtempSync(join(tmpdir(), 'memoq-qa-'));
  try {
    const storedPath = join(root, 'terms.csv');
    writeFileSync(storedPath, 'Save,Enregistrer\n');
    const profile = { id: 'p', useUploadedGlossary: true, qaRules: [] };
    state.profiles.push(profile);
    state.assets.push({ id: 'tb', type: 'glossary', name: 'terms.csv', fileName: 'terms.csv', storedPath, sha256: 'v1' });
    const input = { profileId: 'p', prompt: { additionalInstruction: 'one request only' },
      assets: { mode: 'override', glossaryAssetIds: ['tb'] } };
    const result = await service.checkSegment(input);
    assert.equal(service.getStatus().latestResult?.requestId, result.requestId);
    assert.equal(service.getStatus().currentSnapshot.handoffEligible, true);
    writeFileSync(storedPath, 'Save,Garder\n');
    state.assets[0].sha256 = 'v2';
    assert.equal(service.getStatus().latestResultStale, true);
    assert.equal(service.getStatus().latestResult, null);
    await service.checkSegment(input);
    assert.ok(service.getStatus().latestResult);
    profile.qaRules.push({ id: 'custom-1', type: 'literal', value: 'Save', enabled: true });
    assert.equal(service.getStatus().latestResultStale, true);
    await service.checkSegment(input);
    document.parts[0].segmentIndex++;
    assert.equal(service.getStatus().latestResultStale, true);
    await service.checkSegment(input);
    document.revision++;
    assert.equal(service.getStatus().latestResultStale, true);
    await service.checkSegment(input);
    document.activePreviewPartIds = [];
    assert.equal(service.getStatus().latestResultStale, true);
  } finally {
    service.dispose();
    rmSync(root, { recursive: true, force: true });
  }
});

test('current review feedback rejects mismatched finding, changed target or stale request before persistence', async () => {
  const document = previewDocument();
  const { service, feedback } = createHarness(document);
  try {
    const result = await service.checkSegment();
    const request = { requestId: result.requestId, findingId: result.findings[0].id, ruleId: result.findings[0].ruleId, state: 'accepted',
      expectedReviewId: result.contentHash, expectedPreviewRevision: result.revision.previewRevision };
    service.saveFeedback(request);
    for (const change of [{ findingId: 'other' }, { requestId: 'other' }, { expectedReviewId: '' }, { expectedPreviewRevision: 9 }]) {
      assert.throws(() => service.saveFeedback({ ...request, ...change }), { code: 'QA_REVIEW_STALE' });
    }
    document.parts[0].targetText = 'Sauver 12 fichiers';
    assert.throws(() => service.saveFeedback(request), { code: 'QA_REVIEW_STALE' });
    assert.equal(feedback.length, 1);
  } finally { service.dispose(); }
});

function segmentPayload(overrides = {}) {
  return {
    document: { id: 'document-1', name: 'Document' },
    languages: { source: 'en', target: 'zh' },
    segment: { source: 'Hello  world', target: '你好 世界', segmentIndex: 0 },
    ...overrides
  };
}

test('QA service owns deterministic segment and document orchestration', async () => {
  const { service, savedResults } = createHarness();
  try {
    const segmentResult = await service.checkSegment(segmentPayload());
    assert.equal(segmentResult.status, 'complete');
    assert.ok(savedResults.length >= 1);

    const documentResult = await service.checkDocument({
      document: { id: 'document-2', name: 'Document 2' },
      languages: { source: 'en', target: 'zh' },
      segments: [
        { source: 'One', target: '一', segmentIndex: 0 },
        { source: 'Two', target: '二', segmentIndex: 1 }
      ]
    });
    assert.equal(documentResult.status, 'complete');
    assert.equal(documentResult.results.length, 2);
    assert.equal(documentResult.summary.total, documentResult.results.flatMap((item) => item.findings).length);
  } finally {
    service.dispose();
  }
});

test('QA service owns feedback, cancellation, and status projection', async () => {
  const { service, feedback } = createHarness();
  try {
    await service.checkSegment(segmentPayload());
    assert.equal(service.getStatus().enabled, true);
    assert.equal(service.cancelAssistant({}).cancelled, 0);
    assert.equal(service.cancel({ paused: true }).paused, true);
    assert.equal(service.getStatus().paused, true);

    const saved = service.saveFeedback({ requestId: 'request-1', findingId: 'finding-1', state: 'accepted' });
    assert.equal(saved.state, 'accepted');
    assert.equal(feedback.length, 1);
  } finally {
    service.dispose();
  }
});

test('QA service rejects document checks without segments', async () => {
  const { service } = createHarness();
  try {
    await assert.rejects(service.checkDocument({ segments: [] }), /at least one segment/i);
  } finally {
    service.dispose();
  }
});

test('QA service surfaces document-level SOURCE_TARGET_INCONSISTENT and LEXICAL_INCONSISTENT checks', async () => {
  const { service } = createHarness();
  try {
    const documentResult = await service.checkDocument({
      document: { id: 'document-consistency', name: 'Consistency Doc' },
      languages: { source: 'en', target: 'zh-CN' },
      segments: [
        { source: 'Save changes', target: '保存更改', segmentIndex: 0 },
        { source: 'Save changes', target: '保存修改', segmentIndex: 1 },
        { source: 'Configure dashboard layout', target: '配置仪表盘布局', segmentIndex: 2 },
        { source: 'Refresh dashboard metrics', target: '刷新仪表盘指标', segmentIndex: 3 },
        { source: 'Export dashboard report', target: '导出控制面板报告', segmentIndex: 4 },
        { source: 'Open dashboard settings', target: '打开仪表盘设置', segmentIndex: 5 }
      ]
    });
    const ruleIds = new Set(documentResult.results.flatMap((item) => item.findings).map((finding) => finding.ruleId));
    assert.equal(ruleIds.has('SOURCE_TARGET_INCONSISTENT'), true);
    assert.equal(ruleIds.has('LEXICAL_INCONSISTENT'), true);
  } finally {
    service.dispose();
  }
});

test('an offline fallback or ambiguous Preview cannot be used as an external mapping', async () => {
  const document = previewDocument();
  const live = {};
  const { service } = createHarness(document, live);
  try {
    await service.checkSegment();
    const eligible = () => service.getStatus().currentSnapshot?.handoffEligible;
    assert.equal(eligible(), true);
    for (const change of [{ running: false }, { connected: false }, { activeDocumentRevision: 6 },
      { activeDocumentId: 'old' }, { activeTargetLanguage: 'de' }, { activePreviewPartIds: ['other'] }]) {
      Object.assign(live, change);
      assert.equal(eligible(), false);
      delete live[Object.keys(change)[0]];
    }
    document.parts.push({ ...document.parts[0], previewPartId: 'another' });
    assert.equal(eligible(), false);
    document.parts[1].previewPartId = 'part';
    document.parts[1].sourceText = 'Other';
    assert.equal(eligible(), false);
    document.parts.pop();
    document.activePreviewPartIds.push('part');
    assert.equal(service.getStatus().currentSnapshot, null);
  } finally {
    service.dispose();
  }
});
