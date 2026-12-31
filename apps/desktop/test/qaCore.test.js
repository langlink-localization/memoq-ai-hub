'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { QA_CATEGORIES, createQaSnapshot } = require('../src/qa/qaContracts');
const {
  QA_RULE_CATALOG,
  RULE_METADATA,
  runDeterministicChecks,
  runDocumentDeterministicChecks
} = require('../src/qa/deterministicRules');
const { applyConfidenceThreshold, runAiQualityCheck } = require('../src/qa/aiQualityChecker');
const { createQaCoordinator, mergeFindings } = require('../src/qa/qaCoordinator');

function snapshot(target = 'Total: 10 USD on 2026-08-15.') {
  return createQaSnapshot({ document: { id: 'doc-1' }, segment: { source: 'Total: 10 USD on 2026-08-15.', target } });
}

test('QA content hash changes with target, rules, assets, and context policy', () => {
  const base = { document: { id: 'doc-1' }, segment: { source: 'A', target: 'B' }, configuration: { ruleSetVersion: '1', glossaryFingerprint: 'g1' } };
  const first = createQaSnapshot(base);
  const second = createQaSnapshot({ ...base, segment: { source: 'A', target: 'C' } });
  const third = createQaSnapshot({ ...base, configuration: { ...base.configuration, ruleSetVersion: '2' } });
  assert.notEqual(first.revision.contentHash, second.revision.contentHash);
  assert.notEqual(first.revision.contentHash, third.revision.contentHash);
  assert.equal(Object.isFrozen(first), true);
});

test('QA content hash ignores highlight ranges and capture timing but covers checked context', () => {
  const base = {
    document: { id: 'doc-1', name: 'Doc' },
    segment: { previewPartId: 'part-1', segmentIndex: 3, source: 'A', target: 'B' },
    languages: { source: 'ZH', target: 'JA' },
    context: { above: '', below: '', summary: '', fullText: '' },
    contextPolicy: { includeSummary: false, includeFullText: false, maxAdjacentCharacters: 1200 },
    configuration: { ruleSetVersion: '1' }
  };
  const first = createQaSnapshot(base);
  const drifted = createQaSnapshot({
    ...base,
    document: { ...base.document, name: 'Doc renamed' },
    segment: {
      ...base.segment,
      segmentIndex: 9,
      sourceFocusedRange: { start: 1, end: 2 },
      targetFocusedRange: { start: 3, end: 4 }
    },
    revision: { previewRevision: 42, capturedAt: '2026-08-16T00:00:00.000Z' }
  });

  assert.equal(first.revision.contentHash, drifted.revision.contentHash);

  const changedContext = createQaSnapshot({ ...base, context: { ...base.context, above: 'new above' } });
  const changedPolicy = createQaSnapshot({ ...base, contextPolicy: { ...base.contextPolicy, includeSummary: true } });
  const changedConfiguration = createQaSnapshot({ ...base, configuration: { ruleSetVersion: '2' } });
  const changedTarget = createQaSnapshot({ ...base, segment: { ...base.segment, target: 'C' } });
  const changedPart = createQaSnapshot({ ...base, segment: { ...base.segment, previewPartId: 'part-2' } });
  const changedLanguages = createQaSnapshot({ ...base, languages: { source: 'ZH', target: 'EN' } });
  assert.notEqual(first.revision.contentHash, changedContext.revision.contentHash);
  assert.notEqual(first.revision.contentHash, changedPolicy.revision.contentHash);
  assert.notEqual(first.revision.contentHash, changedConfiguration.revision.contentHash);
  assert.notEqual(first.revision.contentHash, changedTarget.revision.contentHash);
  assert.notEqual(first.revision.contentHash, changedPart.revision.contentHash);
  assert.notEqual(first.revision.contentHash, changedLanguages.revision.contentHash);
});

test('deterministic QA catches structural data, whitespace, length, terminology, and custom rules', () => {
  const findings = runDeterministicChecks(snapshot('  Total: 11 EUR  '), {
    terminologyMatches: [{ entry: { id: 'term-1', sourceTerm: 'Total', targetTerm: 'Sum' } }],
    rules: [{ id: 'rule-1', name: 'No EUR', type: 'contains', scope: 'target', value: 'EUR', severity: 'major', category: 'locale-convention' }]
  });
  const ids = new Set(findings.map((finding) => finding.ruleId));
  ['NUMBER_MISMATCH', 'DATE_MISMATCH', 'SENTENCE_END_PUNCT', 'WHITESPACE', 'currencies', 'required-term', 'rule-1'].forEach((id) => assert.equal(ids.has(id), true, id));
  const numberFinding = findings.find((finding) => finding.ruleId === 'NUMBER_MISMATCH');
  assert.deepEqual(numberFinding?.targetRange, { start: 9, length: 2 });
});

test('deterministic QA exposes all 26 @langlink/l10n-qa-core catalog rules with valid metadata', () => {
  assert.equal(QA_RULE_CATALOG.length, 26);
  const catalogIds = new Set(QA_RULE_CATALOG.map((rule) => rule.ruleId));
  assert.equal(catalogIds.has('SOURCE_TARGET_INCONSISTENT'), true);
  assert.equal(catalogIds.has('LEXICAL_INCONSISTENT'), true);
  assert.equal(catalogIds.has('SCRIPT_VARIANT_MIX'), true);
  assert.equal(catalogIds.has('LOCALE_TERM_VARIANT'), true);
  for (const rule of QA_RULE_CATALOG) {
    const metadata = RULE_METADATA[rule.ruleId];
    assert.ok(metadata, `missing RULE_METADATA for ${rule.ruleId}`);
    assert.equal(QA_CATEGORIES.includes(metadata.category), true, `invalid category for ${rule.ruleId}`);
    assert.ok(metadata.title.length > 0, `empty title for ${rule.ruleId}`);
  }
});

test('deterministic QA maps inline tags, empty target, placeholders, glossary, and neutral severity', () => {
  const tagFindings = runDeterministicChecks(createQaSnapshot({
    document: { id: 'doc-tags' },
    segment: { source: 'Bitte <b>jetzt</b> speichern.', target: 'Please save now.' }
  }));
  assert.equal(tagFindings.some((finding) => finding.ruleId === 'TAG_MISMATCH' && finding.severity === 'critical'), true);

  const emptyFindings = runDeterministicChecks(createQaSnapshot({
    document: { id: 'doc-empty' },
    segment: { source: 'Continue', target: '' }
  }));
  assert.equal(emptyFindings.some((finding) => finding.ruleId === 'EMPTY_TARGET' && finding.severity === 'critical'), true);

  const placeholderFindings = runDeterministicChecks(createQaSnapshot({
    document: { id: 'doc-ph' },
    segment: { source: 'Hello {0}', target: '你好' }
  }));
  assert.equal(placeholderFindings.some((finding) => finding.ruleId === 'PLACEHOLDER_MISSING'), true);

  const lengthFindings = runDeterministicChecks(createQaSnapshot({
    document: { id: 'doc-len' },
    segment: { source: 'This is a long source sentence with enough characters to trigger length ratio checks.', target: '短' }
  }), { enabledRules: ['LENGTH_RATIO'] });
  assert.equal(lengthFindings.some((finding) => finding.ruleId === 'LENGTH_RATIO' && finding.severity === 'info'), true);

  const workspaceTerm = { id: 'term-ws', source: 'Workspace', target: '工作区' };
  const glossaryFindings = runDeterministicChecks(createQaSnapshot({
    document: { id: 'doc-tb' },
    segment: { segmentIndex: 0, source: 'Open Workspace', target: '打开项目' }
  }), {
    glossary: [workspaceTerm],
    segmentTermHits: new Map([['0', {
      source: [{ entry: workspaceTerm, start: 5, end: 14, matchKind: 'exact', caseMatch: 'exact' }],
      target: []
    }]])
  });
  assert.equal(glossaryFindings.some((finding) => finding.ruleId === 'TERM_MISSING' && finding.termId === 'term-ws'), true);
});

test('document deterministic QA detects SOURCE_TARGET_INCONSISTENT and LEXICAL_INCONSISTENT across segments', async () => {
  const snapshots = [
    createQaSnapshot({ document: { id: 'doc-cons' }, languages: { source: 'en', target: 'zh-CN' }, segment: { segmentIndex: 0, source: 'Save changes', target: '保存更改' } }),
    createQaSnapshot({ document: { id: 'doc-cons' }, languages: { source: 'en', target: 'zh-CN' }, segment: { segmentIndex: 1, source: 'Save changes', target: '保存修改' } })
  ];
  const { findingsBySegment } = runDocumentDeterministicChecks(snapshots);
  assert.equal(findingsBySegment[1].some((finding) => finding.ruleId === 'SOURCE_TARGET_INCONSISTENT'), true);

  const coordinator = createQaCoordinator();
  const docResult = await coordinator.checkDocument({
    document: { id: 'doc-lex' },
    languages: { source: 'en', target: 'zh-CN' },
    segments: [
      { segmentIndex: 0, source: 'Configure dashboard layout', target: '配置仪表盘布局' },
      { segmentIndex: 1, source: 'Refresh dashboard metrics', target: '刷新仪表盘指标' },
      { segmentIndex: 2, source: 'Export dashboard report', target: '导出控制面板报告' },
      { segmentIndex: 3, source: 'Open dashboard settings', target: '打开仪表盘设置' }
    ]
  });
  const lexicalFindings = docResult.results.flatMap((item) => item.findings).filter((finding) => finding.ruleId === 'LEXICAL_INCONSISTENT');
  assert.ok(lexicalFindings.length >= 1, 'expected LEXICAL_INCONSISTENT finding');
});

test('deterministic QA skips disabled profile rules', () => {
  const findings = runDeterministicChecks(snapshot('Contains forbidden text'), {
    rules: [
      { id: 'enabled-rule', name: 'Enabled', type: 'contains', scope: 'target', value: 'forbidden', enabled: true },
      { id: 'disabled-rule', name: 'Disabled', type: 'contains', scope: 'target', value: 'forbidden', enabled: false }
    ]
  });
  const ids = findings.map((finding) => finding.ruleId);
  assert.equal(ids.includes('enabled-rule'), true);
  assert.equal(ids.includes('disabled-rule'), false);
});

test('AI thresholds hide low confidence and downgrade uncertain findings', () => {
  assert.equal(applyConfidenceThreshold({ severity: 'minor', confidence: 0.54 }), null);
  assert.equal(applyConfidenceThreshold({ severity: 'minor', confidence: 0.69 }).severity, 'info');
  assert.equal(applyConfidenceThreshold({ severity: 'major', confidence: 0.79, sourceEvidence: 'a', targetEvidence: 'b' }).severity, 'info');
  assert.equal(applyConfidenceThreshold({ severity: 'major', confidence: 0.8, sourceEvidence: 'a', targetEvidence: 'b' }).severity, 'major');
});

test('AI schema is repaired once and deterministic evidence wins duplicate merge', async () => {
  let calls = 0;
  const result = await runAiQualityCheck({
    snapshot: snapshot(),
    invoke: async () => ({ output: ++calls === 1 ? '{}' : JSON.stringify({ findings: [{ category: 'accuracy', severity: 'minor', title: 'Issue', message: 'Message', confidence: 0.7 }] }) })
  });
  assert.equal(result.repairAttempted, true);
  assert.equal(calls, 2);
  const duplicate = { ...result.findings[0], ruleId: 'same', sourceEvidence: 'x' };
  const deterministic = { ...duplicate, id: 'det', origin: 'deterministic' };
  assert.equal(mergeFindings([deterministic], [{ ...duplicate, id: 'ai', origin: 'ai' }])[0].id, 'det');
});

test('AI finding validation failures receive the single repair attempt', async () => {
  let calls = 0;
  const result = await runAiQualityCheck({
    snapshot: snapshot(),
    invoke: async () => ({
      output: JSON.stringify({
        findings: ++calls === 1
          ? [{ category: 'accuracy', severity: 'minor', title: 'Issue', message: 'Message' }]
          : []
      })
    })
  });
  assert.equal(result.repairAttempted, true);
  assert.equal(calls, 2);
});

test('AI provider failures are not mislabeled or retried as invalid output', async () => {
  let calls = 0;
  const providerError = new Error('provider unavailable');
  providerError.code = 'PROVIDER_REQUEST_FAILED';
  await assert.rejects(
    () => runAiQualityCheck({
      snapshot: snapshot(),
      invoke: async () => {
        calls += 1;
        throw providerError;
      }
    }),
    (error) => error.code === 'PROVIDER_REQUEST_FAILED'
  );
  assert.equal(calls, 1);
});

test('coordinator cancels an active AI request and discards stale response', async () => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const coordinator = createQaCoordinator({ invokeAi: async () => pending });
  const request = coordinator.checkSegment({ ...snapshot(), requestId: 'request-1', ai: { enabled: true } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(coordinator.cancel({ requestId: 'request-1' }).cancelled, 1);
  release({ output: JSON.stringify({ findings: [] }) });
  assert.equal((await request).status, 'stale');
});

test('coordinator opens a bounded circuit after repeated AI failures', async () => {
  const coordinator = createQaCoordinator({ invokeAi: async () => { throw new Error('offline'); } });
  for (let index = 0; index < 3; index += 1) {
    const result = await coordinator.checkSegment({ document: { id: 'circuit-doc' }, segment: { source: 'A', target: `B${index}` }, ai: { enabled: true } });
    assert.equal(result.status, 'local-only');
  }
  const status = coordinator.getStatus();
  assert.equal(status.consecutiveAiFailures, 3);
  assert.notEqual(status.circuitOpenUntil, '');
});

test('coordinator preserves resolved route, repair state, and elapsed time for invalid AI output', async () => {
  const coordinator = createQaCoordinator({
    invokeAi: async () => {
      const error = new SyntaxError('response is not valid JSON');
      error.providerId = 'provider-resolved';
      error.model = 'model-resolved';
      throw error;
    }
  });
  const result = await coordinator.checkSegment({
    ...snapshot(),
    ai: { enabled: true, providerId: 'provider-requested', model: 'draft_model_internal' }
  });
  assert.equal(result.status, 'local-only');
  assert.equal(result.execution.ai.status, 'failed');
  assert.equal(result.execution.ai.errorCode, 'QA_INVALID_AI_OUTPUT');
  assert.equal(result.execution.ai.providerId, 'provider-resolved');
  assert.equal(result.execution.ai.model, 'model-resolved');
  assert.equal(result.execution.ai.repairAttempted, true);
  assert.ok(result.execution.ai.durationMs >= 0);
});

test('coordinator reports deterministic-only completion separately from AI execution', async () => {
  const coordinator = createQaCoordinator();
  const result = await coordinator.checkSegment({ document: { id: 'clean-doc' }, segment: { source: 'Hello', target: '你好' }, ai: { enabled: false } });
  assert.equal(result.execution.deterministic.status, 'complete');
  assert.equal(result.execution.deterministic.findingCount, 0);
  assert.equal(result.execution.ai.requested, false);
  assert.equal(result.execution.ai.executed, false);
  assert.equal(result.execution.ai.status, 'disabled');
});

test('coordinator exposes candidate, displayed, filtered, route, and cache diagnostics without filtered finding text', async () => {
  let calls = 0;
  const coordinator = createQaCoordinator({
    invokeAi: async () => {
      calls += 1;
      return {
        output: JSON.stringify({ findings: [
          { category: 'accuracy', severity: 'major', title: 'Visible', message: 'Visible issue', confidence: 0.9, sourceEvidence: 'a', targetEvidence: 'b' },
          { category: 'style', severity: 'minor', title: 'Hidden secret finding', message: 'Hidden body', confidence: 0.4 }
        ] }),
        providerId: 'provider-1',
        model: 'model-1'
      };
    }
  });
  const payload = { ...snapshot(), ai: { enabled: true, providerId: 'provider-1', model: 'model-1' } };
  const first = await coordinator.checkSegment(payload);
  assert.deepEqual({
    candidate: first.execution.ai.candidateCount,
    displayed: first.execution.ai.displayedCount,
    filtered: first.execution.ai.filteredCount
  }, { candidate: 2, displayed: 1, filtered: 1 });
  assert.equal(first.execution.ai.providerId, 'provider-1');
  assert.equal(JSON.stringify(first).includes('Hidden secret finding'), false);
  const second = await coordinator.checkSegment(payload);
  assert.equal(second.execution.ai.cacheHit, true);
  assert.equal(calls, 1);
});
