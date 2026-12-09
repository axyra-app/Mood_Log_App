import { expect, test } from '@playwright/test';

for (const routePath of ['/login', '/register']) {
  test(`${routePath} asks Firebase to choose an account without a second window`, async ({ page, context, baseURL }) => {
    // Exercise the real AuthContext/UI, stubbing only Firebase Auth's popup entry
    // point so the test does not open Google, request an account or send data.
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
          throw Object.assign(new Error('fixture closed'), { code: 'auth/popup-closed-by-user' });
        };
      ` });
    });
    await page.addInitScript(() => {
      const calls: unknown[] = [];
      Object.defineProperty(window, '__moodWindowOpens', { value: calls });
      window.open = (...args) => {
        calls.push(args);
        return { closed: false, close: () => {} } as Window;
      };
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
    await expect(page.getByText('Cerraste la ventana de Google.', { exact: false })).toBeVisible();
    await expect(google).toBeEnabled();
    const state = await page.evaluate(() => ({
      firebaseCalls: Reflect.get(window, '__moodGoogleCalls'),
      windowOpens: Reflect.get(window, '__moodWindowOpens'),
    }));
    expect(state.firebaseCalls).toEqual([{ provider: 'google.com', params: { prompt: 'select_account' } }]);
    expect(state.windowOpens).toEqual([]);
  });
}
