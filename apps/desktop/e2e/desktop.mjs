import { expect, test as base } from '@playwright/test';
import { settlePage } from '@langlink-tech/antd-kit/testing';

// A fresh browser context per test. The renderer sees no filesystem or Electron
// main process, and the bridge deliberately exposes no writes or external services.
function desktopFixture({ locale = 'en', status = 'Connected' } = {}) {
  const { localStorage } = window;
  if (!localStorage.getItem('memoq-ai-hub.locale')) localStorage.setItem('memoq-ai-hub.locale', locale);
  if (!localStorage.getItem('memoq-ai-hub.shell')) {
    localStorage.setItem('memoq-ai-hub.shell', JSON.stringify({ activePage: 'dashboard', navCollapsed: false }));
  }
  const events = [];
  window.memoqDesktop = {
    events,
    getAppState: async () => {
      events.push('refresh');
      return {
        startup: { status: 'ready' },
        dashboard: {
          runtimeStatus: { connectionStatus: status },
          checklist: [
            { key: 'install-plugin', completed: true },
            { key: 'provider-hub', completed: true, count: 1 },
            { key: 'asset-hub', optional: true },
            { key: 'context-builder' },
            { key: 'history' }
          ]
        },
        providerHub: { providers: [{ id: 'local', name: 'Test provider', type: 'openai', model: 'local' }] }
      };
    },
    openAssistantWindow: async () => { events.push('assistant'); },
    recordRendererLog: async ({ event, message }) => { events.push([event, message]); }
  };
}

export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin === 'http://127.0.0.1:4179') return route.continue();
      errors.push(`Unexpected external request to ${url.origin}`);
      return route.abort();
    });
    await use(page);
    expect(errors).toEqual([]);
    if (page.url() !== 'about:blank') {
      expect(await page.evaluate(() => window.memoqDesktop.events.filter(Array.isArray))).toEqual([]);
    }
  }
});

export async function openDashboard(page, locale = 'en', status = 'Connected') {
  await page.addInitScript(desktopFixture, { locale, status });
  await page.goto('/');
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute('content', /script-src 'self';/);
  await expect(page.getByTestId('ll-app-shell-content')).toBeVisible();
  await expect(page.getByTestId('ll-page-content')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(locale === 'en' ? 'Dashboard' : '概览');
  await expect(page).toHaveTitle(locale === 'en' ? 'Dashboard · memoQ AI Hub' : '概览 · memoQ AI Hub');
  await expect(page.locator('.dashboard-journey-step')).toHaveCount(5);
  await expect(page.locator('.dashboard-journey-step').last()).toBeVisible();
  await settlePage(page);
}

export async function shellState(page) {
  return page.evaluate(() => ({
    stored: JSON.parse(localStorage.getItem('memoq-ai-hub.shell')),
    mode: document.documentElement.dataset.theme,
    density: document.documentElement.dataset.density
  }));
}
