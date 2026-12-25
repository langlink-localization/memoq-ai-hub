import { expect } from '@playwright/test';
import { expectNoHorizontalOverflow, expectShellGeometry, measureShellGeometry, setThemePreference } from '@langlink-tech/antd-kit/testing';
import { openDashboard, shellState, test } from './desktop.mjs';

const events = (page) => page.evaluate(() => window.memoqDesktop.events);
const accent = (page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ll-color-primary'));
const preference = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('langlink.theme')));

async function changeSetting(page, name) {
  const target = page.getByRole('menuitem', { name });
  await target.click();
  await expect(target).toHaveClass(/ant-dropdown-menu-item-selected/);
}

test('default theme follows the OS, then accent, density and mode survive reload and reopening', async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openDashboard(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const before = await accent(page);
  expect(before.trim()).not.toBe('');
  await page.getByTestId('ll-display-settings').click();
  await changeSetting(page, /Teal/);
  await expect.poll(() => accent(page)).not.toBe(before);
  await changeSetting(page, /Comfortable/);
  await changeSetting(page, /Dark/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem', { name: /Teal/ })).toBeHidden();
  const selected = { accent: 'plunet-teal', mode: 'dark', density: 'comfortable' };
  await expect.poll(() => preference(page)).toEqual(selected);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const teal = await accent(page);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard');
  await expect.poll(() => preference(page)).toEqual(selected);
  await expect.poll(() => accent(page)).toBe(teal);
  await expect(page.locator('html')).toHaveAttribute('data-density', 'comfortable');
  const reopened = await context.newPage();
  try {
    await openDashboard(reopened);
    await expect.poll(() => preference(reopened)).toEqual(selected);
    await expect.poll(() => accent(reopened)).toBe(teal);
    await expect(reopened.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(reopened.locator('html')).toHaveAttribute('data-density', 'comfortable');
  } finally {
    await reopened.close();
  }
});

test('wide-window rail choice survives reload and temporary compact and drawer breakpoints', async ({ page }) => {
  await openDashboard(page);
  const collapse = page.getByRole('button', { name: 'Collapse sidebar' });
  const expand = page.getByRole('button', { name: 'Expand sidebar' });
  await collapse.press('Enter');
  await expect.poll(async () => (await shellState(page)).stored.navCollapsed).toBe(true);
  await page.reload();
  await expect(expand).toBeVisible();
  await expect.poll(async () => (await measureShellGeometry(page)).siderWidth).toBe(80);
  expect((await expectShellGeometry(page, { collapsed: true })).siderWidth).toBe(80);
  await expand.click();
  await expect.poll(async () => (await shellState(page)).stored.navCollapsed).toBe(false);
  for (const width of [1024, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    if (width === 390) await expect(page.getByRole('button', { name: 'Open navigation' })).toBeVisible();
    if (width === 1440) await expect(collapse).toBeVisible();
    const expected = width === 390 ? null : width === 1024 ? 80 : 248;
    await expect.poll(async () => (await measureShellGeometry(page)).siderWidth).toBe(expected);
    const geometry = await expectShellGeometry(page, { collapsed: width === 1024 });
    expect(geometry.siderWidth).toBe(expected);
    expect((await shellState(page)).stored.navCollapsed).toBe(false);
  }
});

test('menu and brand route through the same dirty-provider guard and retain the destination', async ({ page }) => {
  await openDashboard(page);
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  await nav.getByText('Configure', { exact: true }).click();
  await nav.getByRole('link', { name: 'AI Services' }).click();
  await expect(page).toHaveTitle('AI Services · memoQ AI Hub');
  const provider = page.locator('input[value="Test provider"]');
  await provider.fill('Uncommitted provider');
  const home = page.getByRole('link', { name: 'memoQ AI Hub' });
  await home.click();
  const dialog = page.getByRole('dialog', { name: 'Unsaved changes' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Save and continue' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Stay here' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('input[value="Uncommitted provider"]')).toBeVisible();
  await nav.getByRole('link', { name: 'Translation Records' }).click();
  await dialog.getByRole('button', { name: 'Discard and continue' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Translation Records');
  await expect.poll(async () => (await shellState(page)).stored.activePage).toBe('history');
  await page.reload();
  await expect(page).toHaveTitle('Translation Records · memoQ AI Hub');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Translation Records');
  await home.click();
  await expect(page).toHaveTitle('Dashboard · memoQ AI Hub');
  expect(new URL(page.url()).hash).toBe('');
});

test('desktop skip link, refresh, assistant and language selection remain available', async ({ page }) => {
  await openDashboard(page);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('ll-app-shell-content')).toBeFocused();
  const before = (await events(page)).length;
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect.poll(async () => (await events(page)).length).toBeGreaterThan(before);
  await page.getByRole('button', { name: 'Open assistant window' }).click();
  await expect.poll(() => events(page)).toContain('assistant');
  await page.getByRole('combobox', { name: 'Language' }).click();
  await page.getByText('中文', { exact: true }).click();
  await expect(page).toHaveTitle('概览 · memoQ AI Hub');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(page).toHaveTitle('概览 · memoQ AI Hub');
});

for (const width of [320, 390, 720]) {
  test(`drawer keyboard, focus, navigation and secondary actions at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openDashboard(page);
    const opener = page.getByRole('button', { name: 'Open navigation' });
    const drawer = page.getByRole('dialog', { name: 'Primary navigation' });
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(opener).toBeFocused();
    await expect(opener).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Enter');
    await expect(drawer).toBeVisible();
    await expect(opener).toHaveAttribute('aria-expanded', 'true');
    await expect(opener).toHaveAttribute('aria-controls', 'navigation-drawer');
    await expect(drawer).toHaveId('navigation-drawer');
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(opener).toBeFocused();
    await page.keyboard.down('Space');
    await expect(opener).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.up('Space');
    await expect(opener).toHaveAttribute('aria-expanded', 'true');
    await drawer.getByRole('link', { name: 'Translation Records' }).click();
    await expect(drawer).toBeHidden();
    await expect(page).toHaveTitle('Translation Records · memoQ AI Hub');
    await expectNoHorizontalOverflow(page);
    const more = page.getByRole('button', { name: 'More', exact: true });
    await more.click();
    await page.getByRole('menuitem', { name: 'Open assistant window' }).click();
    await expect.poll(() => events(page)).toContain('assistant');
    await more.click();
    await page.getByText('中文', { exact: true }).click();
    await expect(page).toHaveTitle('翻译记录 · memoQ AI Hub');
    await expectNoHorizontalOverflow(page);
  });
}

test.describe('touch navigation', () => {
  test.use({ hasTouch: true });
  for (const width of [320, 390, 720, 768, 1280, 1440]) {
    test(`header and menu hit targets at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openDashboard(page);
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
      async function checkTargets(root, selector, count) {
        const hits = root.locator(selector);
        await expect(hits).toHaveCount(count);
        await expect.poll(async () => hits.evaluateAll((targets) => targets.flatMap((element) => {
          const rect = element.getBoundingClientRect();
          const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          if (rect.height >= 44 && rect.width >= 44 && element.contains(top)) return [];
          return [{ label: element.ariaLabel || element.innerText, width: rect.width, height: rect.height }];
        }))).toEqual([]);
      }
      await checkTargets(page.getByTestId('pro-layout-global-header'),
        'button, a[href], [role="button"], .app-language-select', width < 768 ? 4 : 5);
      await expectNoHorizontalOverflow(page);
      if (width < 768) {
        await page.getByRole('button', { name: 'Open navigation' }).tap();
        const drawer = page.getByRole('dialog', { name: 'Primary navigation' });
        await expect(drawer).toBeVisible();
        expect((await drawer.boundingBox()).width).toBeLessThanOrEqual(320);
      }
      await checkTargets(page.getByRole('navigation', { name: 'Primary navigation' }), '[role="menuitem"], a[href]', 8);
    });
  }
});

for (const hasTouch of [false, true]) {
  test.describe(hasTouch ? 'touch window resizing' : 'pointer window resizing', () => {
    test.use({ hasTouch });
    for (const density of ['compact', 'comfortable']) {
      for (const status of ['Connected', 'Disconnected']) {
        test(`header stays inside the window in ${density} mode when ${status}`, async ({ page }) => {
          await page.setViewportSize({ width: 320, height: 844 });
          await setThemePreference(page, { mode: 'light', density });
          await openDashboard(page, 'en', status);
          await expect(page.locator('html')).toHaveAttribute('data-density', density);
          const header = page.getByTestId('pro-layout-global-header');
          // A wide header can leave a cached action width behind after shrinking.
          for (const width of [320, 1280, 320, 390]) {
            await page.setViewportSize({ width, height: 844 });
            if (width < 768) {
              await expect(header.getByRole('button', { name: 'Open navigation' })).toBeInViewport({ ratio: 1 });
              await expect(header.getByRole('button', { name: 'More', exact: true })).toBeInViewport({ ratio: 1 });
            } else {
              await expect(header.getByRole('button', { name: 'Refresh', exact: true })).toBeInViewport({ ratio: 1 });
            }
            await expect(header.getByRole('link', { name: 'memoQ AI Hub' })).toBeInViewport({ ratio: 1 });
            await expect(header.getByText(status, { exact: true })).toBeInViewport({ ratio: 1 });
            await expect(header.getByTestId('ll-display-settings')).toBeInViewport({ ratio: 1 });
            await expectNoHorizontalOverflow(page);
          }
        });
      }
    }
  });
}
