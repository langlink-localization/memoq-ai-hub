import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname, '..', '..');

function readText(relativePath) {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8').replace(/\r\n?/g, '\n');
}

test('desktop-contract.json satisfies shared contract schema', () => {
  const contract = JSON.parse(readText('packages/contracts/desktop-contract.json'));

  assert.equal(contract.productName, 'memoQ AI Hub');
  assert.match(String(contract.contractVersion), /^\d+$/);
  assert.ok(['127.0.0.1', 'localhost'].includes(contract.defaultHost));
  assert.equal(Number.isInteger(contract.defaultPort) && contract.defaultPort > 0 && contract.defaultPort <= 65535, true);

  for (const [key, routePath] of Object.entries(contract.routes || {})) {
    assert.match(routePath, /^\//, `route ${key} must start with /`);
  }
  assert.equal(contract.preview?.protocolVersion, 'V1');
  assert.equal(typeof contract.integration?.pluginDllName, 'string');
  assert.ok(Object.keys(contract.errorCodes || {}).length > 0);
  for (const [key, code] of Object.entries(contract.errorCodes)) {
    assert.match(code, /^[A-Z0-9_]+$/, `errorCode ${key} must be UPPER_SNAKE_CASE`);
  }
});

test('native plugin contract and gateway routes match packages/contracts/desktop-contract.json', () => {
  const contract = JSON.parse(readText('packages/contracts/desktop-contract.json'));
  const pluginContract = readText('native/plugin/MemoQ.AI.Desktop.Plugin/MemoQAIHubContract.cs');
  const gatewayHelper = readText('native/plugin/MemoQ.AI.Desktop.Plugin/MemoQAIDesktopServiceHelper.cs');

  const versionMatch = pluginContract.match(/public const string Version = "([^"]+)";/);
  assert.ok(versionMatch, 'MemoQAIHubContract.cs must declare Version');
  assert.equal(versionMatch[1], String(contract.contractVersion));

  const versionPathMatch = pluginContract.match(/public const string DesktopVersionPath = "([^"]+)";/);
  assert.ok(versionPathMatch, 'MemoQAIHubContract.cs must declare DesktopVersionPath');
  assert.equal(versionPathMatch[1], contract.routes.desktopVersion);

  const contractRoutes = new Set(Object.values(contract.routes));
  const usedRoutes = [...gatewayHelper.matchAll(/"(\/(?:mt|desktop|qa|health)[^"]*)"/g)].map((m) => m[1]);
  assert.ok(usedRoutes.length >= 4, 'expected plugin gateway helper to call contract routes');
  for (const route of usedRoutes) {
    assert.ok(contractRoutes.has(route), `plugin route ${route} missing from desktop-contract.json`);
  }
});

test('translation-result-evidence contract fields exist across desktop and plugin consumers', () => {
  const doc = readText('packages/contracts/translation-result-evidence.md');
  const runtimeTranslation = readText('apps/desktop/src/runtime/runtimeTranslationService.js');
  const runtimeAggregation = readText('apps/desktop/src/runtime/runtimeAggregationService.js');
  const pluginSession = readText('native/plugin/MemoQ.AI.Desktop.Plugin/MemoQAIDesktopSession.cs');
  const pluginMapper = readText('native/plugin/MemoQ.AI.Desktop.Plugin/MemoQAIHubResponseMapper.cs');

  for (const field of ['nonRetryableSegmentIndexes', 'historyRequestId', 'historySegmentIndex', 'nonRetryableSegments']) {
    assert.ok(doc.includes(field), `contract doc missing ${field}`);
    assert.ok(
      runtimeTranslation.includes(field) || runtimeAggregation.includes(field),
      `desktop runtime missing ${field}`
    );
    assert.ok(
      pluginSession.includes(field) || pluginMapper.includes(field),
      `native plugin missing ${field}`
    );
  }
});
