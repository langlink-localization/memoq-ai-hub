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
