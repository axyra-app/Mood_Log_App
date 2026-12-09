import { expect, test } from '@playwright/test';

for (const routePath of ['/login', '/register']) {
  test(`GOOGLE opens a single Firebase request from ` + routePath, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone) Mobile Safari' });
      Object.defineProperty(navigator, 'standalone', { value: true });
      const calls: unknown[] = [];
      Object.defineProperty(window, '__moodWindowOpens', { value: calls });
      window.open = (...args) => {
        calls.push(args);
        return null; // iPhone may prevent a redundant temporary window.
      };
    });
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== baseURL) return route.abort();
      if (url.pathname !== '/src/contexts/AuthContext.tsx') return route.continue();
      const response = await route.fetch();
      const source = await response.text();
      const body = source.replace(/\bsignInWithPopup\s*,/, '');
      expect(body).not.toBe(source);
      await route.fulfill({ response, body: body + `
        const signInWithPopup = async (_auth, provider) => {
          globalThis.__moodGoogleCalls = [...(globalThis.__moodGoogleCalls || []), {
            provider: provider.providerId, params: provider.getCustomParameters(),
          }];
          const code = globalThis.__moodGoogleCalls.length === 1 ? 'auth/popup-blocked' : 'auth/popup-closed-by-user';
          throw Object.assign(new Error('fixture'), { code });
        };
      ` });
    });
    await page.goto(routePath);
    const google = page.getByRole('button', { name: 'Continuar con Google' });
    if (routePath === '/register') {
      await expect(google).toBeDisabled();
      await page.locator('#terms').press('Space');
      await expect(google).toBeDisabled();
      await page.locator('#adult-eligibility').press('Space');
    }
    await google.click();
    await expect(page.getByText(/abre mood-log-app-main\.vercel\.app en Safari/)).toBeVisible();
    await expect(google).toBeEnabled();
    await google.click();
    await expect(page.getByText('Cerraste la ventana de Google.', { exact: false })).toBeVisible();
    await expect(google).toBeEnabled();
    const state = await page.evaluate(() => ({
      firebaseCalls: Reflect.get(window, '__moodGoogleCalls'),
      windowOpens: Reflect.get(window, '__moodWindowOpens'),
    }));
    expect(state.firebaseCalls).toEqual(Array.from({ length: 2 }, () => ({
      provider: 'google.com', params: { prompt: 'select_account' },
    })));
    expect(state.windowOpens).toEqual([]);
  });
}
