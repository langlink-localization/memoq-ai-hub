import { writeFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import axe from 'axe-core';
import {
  expectNoHorizontalOverflow, expectShellGeometry, expectTypographyContract, measureShellGeometry, prepareStablePage, setThemePreference,
  STABLE_SCREENSHOT, WCAG_AA_TAGS, ZOOM_200_VIEWPORT
} from '@langlink-tech/antd-kit/testing';
import { openDashboard, test } from './desktop.mjs';

const densities = ['compact', 'comfortable'];
const widths = [320, 390, 720, 767, 768, 769, 1024, 1199, 1200, 1280, 1440, 1920];

async function checkLayout(page, width, density, testInfo) {
  const rail = width < 768 ? null : width < 1200 ? 80 : 248;
  await expect(page.locator('html')).toHaveAttribute('data-density', density);
  await expect.poll(async () => (await measureShellGeometry(page)).siderWidth).toBe(rail);
  const geometry = await expectShellGeometry(page, { collapsed: rail === 80 });
  expect(geometry.headerHeight).toBe(56);
  expect(geometry.siderWidth).toBe(rail);
  expect(geometry.contentPadding).toBe(density === 'compact' ? 16 : 24);
  expect(geometry.pageSectionGap).toBe(density === 'compact' ? 12 : 24);
  const typography = await expectTypographyContract(page, testInfo);
  expect(typography.metrics.pageTitleSize).toBe(24);
  await expectNoHorizontalOverflow(page);
  await expect(page.getByTestId('ll-display-settings')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('pro-layout-global-header').getByText('Connected', { exact: true })).toBeInViewport({ ratio: 1 });
  if (rail === null) {
    await expect(page.getByRole('button', { name: 'Open navigation' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'More', exact: true })).toBeInViewport({ ratio: 1 });
  }
  await writeFile(testInfo.outputPath(`geometry-${width}-${density}.json`), JSON.stringify({ width, density, geometry }));
}

for (const width of widths) {
  for (const density of densities) {
    test(`dashboard geometry ${width} ${density}`, async ({ page }, testInfo) => {
      await page.setViewportSize(width === 720 ? ZOOM_200_VIEWPORT : { width, height: width < 720 ? 844 : 900 });
      await setThemePreference(page, { mode: 'light', density });
      await openDashboard(page);
      await checkLayout(page, width, density, testInfo);

      const title = page.getByRole('heading', { level: 1 });
      const px = await title.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
      await title.evaluate((element, size) => { element.style.fontSize = `${size}px`; }, px * 2);
      await expect(title).toHaveCSS('font-size', `${px * 2}px`);
      await expectNoHorizontalOverflow(page);
      expect(await title.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    });
  }
}

for (const mode of ['light', 'dark']) {
  for (const width of [320, 1440]) {
    test(`dashboard accessibility ${width} ${mode}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await setThemePreference(page, { mode, density: width === 320 ? 'comfortable' : 'compact' });
      // The kit's inline axe script tag is blocked by production CSP. Preload
      // the same engine via the browser test context, keeping the policy intact.
      await page.addInitScript({ content: axe.source });
      await openDashboard(page);
      await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
      const report = await page.evaluate(async (tags) => {
        const results = await window.axe.run(document, { runOnly: { type: 'tag', values: tags } });
        return {
          textSamples: results.passes.find((rule) => rule.id === 'color-contrast')?.nodes.length ?? 0,
          incomplete: results.incomplete.map((rule) => ({ id: rule.id, nodes: rule.nodes.map((node) => node.target) })),
          violations: results.violations.map((rule) => ({ id: rule.id, nodes: rule.nodes.map((node) => [node.target, node.failureSummary]) }))
        };
      }, WCAG_AA_TAGS);
      await testInfo.attach('axe', { contentType: 'application/json', body: JSON.stringify(report) });
      expect(report.violations).toEqual([]);
      expect(report.textSamples).toBeGreaterThan(0);
      await expectNoHorizontalOverflow(page);
    });
  }
  for (const density of densities) {
    for (const width of [390, 1280, 1440]) {
      test(`dashboard pixels ${width} ${mode} ${density}`, async ({ page }, testInfo) => {
        await prepareStablePage(page);
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        await setThemePreference(page, { mode, density });
        await openDashboard(page);
        await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
        await checkLayout(page, width, density, testInfo);
        // Linux is the only baseline platform. Other platforms exercise the same rendered state.
        if (process.platform === 'linux') {
          await expect(page).toHaveScreenshot(`dashboard-${width}-${mode}-${density}.png`, { ...STABLE_SCREENSHOT, fullPage: true });
        }
      });
    }
  }
}
