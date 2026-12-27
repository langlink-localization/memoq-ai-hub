import { createHash } from 'node:crypto';
import { expect } from '@playwright/test';
import { expectNoHorizontalOverflow } from '@langlink-tech/antd-kit/testing';
import { openDashboard, test } from './desktop.mjs';

test('copy one finding, check a reply, and reject a stale or altered card without side effects', async ({ page }) => {
  await openDashboard(page);
  await page.evaluate(() => {
    const bridge = window.memoqDesktop;
    bridge.review = {
      requestId: 'first', status: 'complete', contentHash: 'a'.repeat(64),
      document: { id: 'private-document' }, revision: { previewRevision: 7 },
      segment: { previewPartId: 'private-part', segmentIndex: 2, source: 'private-source', target: 'private-target' },
      findings: [{ id: 'issue', ruleId: 'number', message: 'Verify the number', severity: 'major',
        category: 'accuracy', origin: 'deterministic', sourceEvidence: '12', targetEvidence: '15', suggestedTranslation: '12 files' }]
    };
    bridge.getQaStatus = async () => ({ latestResult: bridge.review, latestResultStale: !bridge.review });
    bridge.getQaHistoryEntry = async () => ({ feedback: [] });
    bridge.copyText = async (value) => { bridge.events.push('copy'); bridge.copied = value; };
    bridge.saveQaFeedback = async () => { bridge.events.push('feedback'); };
  });
  await page.getByText('Quality Checks', { exact: true }).first().click();
  await expect(page.getByText('private-source')).toBeVisible();
  const open = page.getByRole('button', { name: 'Share a finding' });
  await open.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: /note or reply/i }).fill('Please verify');
  const copy = dialog.getByRole('button', { name: 'Copy review card' });
  await copy.click();
  await expect(dialog).toBeHidden();
  const text = await page.evaluate(() => window.memoqDesktop.copied);
  expect(text).not.toContain('private-');
  const card = JSON.parse(text);
  expect(card.comment).toBe('Please verify');
  await page.evaluate(() => { window.memoqDesktop.review.requestId = 'second'; });
  await open.click();
  const paste = dialog.getByRole('textbox', { name: /paste a review card/i });
  await paste.fill(JSON.stringify({ ...card, comment: '<b>Check 12</b>' }));
  await expect(dialog.getByText(/Evidence matches/)).toBeVisible();
  const note = dialog.getByText('<b>Check 12</b>', { exact: true });
  await expect(note).toBeVisible();
  await expect(note.locator('b')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Open navigation', includeHidden: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await paste.fill(JSON.stringify({ ...card, suggestion: 'UNAPPROVED' }));
  await expect(dialog.getByText(/Version or evidence mismatch/)).toBeVisible();
  await expect(copy).toHaveCount(0);
  await paste.fill(text);
  await expect(copy).toBeVisible();
  await page.evaluate(() => { window.memoqDesktop.review = null; });
  await expect(dialog.getByText(/Version or evidence mismatch/)).toBeVisible();
  await expect(copy).toHaveCount(0);
  expect(await page.evaluate(() => window.memoqDesktop.events.filter((event) => ['copy', 'feedback'].includes(event)))).toEqual(['copy']);
});

test('a QA MCP pointer matches only this file and a connected Preview, even without local findings', async ({ page }) => {
  await openDashboard(page);
  const posts = [];
  page.on('request', request => { if (request.method() !== 'GET') posts.push(request.method()); });
  await page.evaluate(() => {
    const bridge = window.memoqDesktop;
    bridge.review = {
      requestId: 'test', status: 'complete', contentHash: 'a'.repeat(64),
      document: { id: 'doc-42' }, revision: { previewRevision: 7 },
      segment: { previewPartId: 'private-part', segmentIndex: 0, source: 'Click here now', target: 'Cliquezicimaintenant' },
      findings: []
    };
    bridge.live = true;
    bridge.getQaStatus = async () => ({
      latestResult: bridge.review, latestResultStale: false,
      currentSnapshot: { ...bridge.review.segment, contentHash: bridge.review.contentHash,
        handoffEligible: bridge.live, documentId: bridge.review.document.id, previewRevision: 7 }
    });
    bridge.getQaHistoryEntry = async () => ({ feedback: [] });
    bridge.copyText = async (value) => { bridge.events.push('copy'); bridge.copied = value; };
    bridge.saveQaFeedback = async () => { bridge.events.push('feedback'); };
  });
  await page.getByText('Quality Checks', { exact: true }).first().click();
  await expect(page.getByText('Click here now')).toBeVisible();
  await page.getByRole('button', { name: 'Share a finding' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', { name: 'QA MCP reference' }).click();
  await dialog.getByRole('textbox', { name: 'Project ID' }).fill('p-102');
  await dialog.getByRole('textbox', { name: 'Unit ID' }).fill('1');
  const file = dialog.locator('input[type=file]');
  const choose = (value) => file.setInputFiles({ name: 'private.xlf', mimeType: 'application/xml', buffer: Buffer.from(value) });
  await choose('sample');
  await dialog.getByRole('button', { name: 'Copy mapping' }).click();
  await expect.poll(() => page.evaluate(() => window.memoqDesktop.copied)).toBeTruthy();
  const text = await page.evaluate(() => window.memoqDesktop.copied);
  expect(text).not.toMatch(/private|Click|Cliquez|sample/);
  const b = JSON.parse(text);
  const hash = (value) => createHash('sha256').update(value).digest('hex');
  expect(b.fileSha256).toBe(hash('sample'));
  const reviewId = hash('current review');
  const ruleId = 'TAG_SPACING_MISMATCH';
  const segmentKey = '0:0:0';
  const referenceSha256 = hash(JSON.stringify([reviewId, segmentKey, ruleId, b.projectId, b.documentId, b.unitId,
    b.mid, b.fileSha256, b.segmentSha256, b.previewSha256]));
  await dialog.getByRole('textbox', { name: /Current reviewId/ }).fill(reviewId);
  await dialog.getByRole('textbox', { name: /Paste memoqReference/ }).fill(JSON.stringify({
    kind: 'qa-memoq-reference/v1', reviewId, segmentKey, ruleId, referenceSha256, binding: b
  }));
  const verify = dialog.getByRole('button', { name: 'Verify against Preview' });
  await verify.click();
  const matched = dialog.getByText(/Matched 0:0:0/);
  await expect(matched).toBeVisible();
  await expect(dialog.getByText('Click here now')).toBeVisible();
  await expect(verify).toBeEnabled();
  await expect(page.getByText('Copied to the local clipboard', { exact: true })).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('reference-wide.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Open navigation', includeHidden: true })).toBeVisible();
  await matched.scrollIntoViewIfNeeded();
  await expect(matched).toBeInViewport({ ratio: 1 });
  await expectNoHorizontalOverflow(page);
  await expect.poll(async () => dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await choose('changed');
  await expect(matched).toBeHidden();
  await verify.click();
  await expect(dialog.getByText(/Cannot confirm this mapping/)).toBeVisible();
  await choose('sample');
  await verify.click();
  await expect(dialog.getByText('Cliquezicimaintenant')).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByText(/Local Preview only/)).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: test.info().outputPath('reference-narrow.png') });
  await page.evaluate(() => { window.memoqDesktop.live = false; });
  await expect(dialog.getByText(/Select one unique segment/)).toBeVisible();
  await expect(verify).toHaveCount(0);
  expect(await page.evaluate(() => window.memoqDesktop.events.filter((event) => ['copy', 'feedback'].includes(event)))).toEqual(['copy']);
  expect(posts).toEqual([]);
});
