import { expect, test } from '@playwright/test';

test('installed iPhone login returns on the same page and consumes the redirect result once', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (url.pathname !== '/src/contexts/AuthContext.tsx') return route.continue();
    const response = await route.fetch();
    const source = await response.text();
    const body = source.replace(/\b(?:getRedirectResult|signInWithPopup|signInWithRedirect|useGoogleRedirectForLogin)\s*,/g, '')
      .replace(/,\s*useGoogleRedirectForLogin\s*}/, ' }');
    expect(body).not.toBe(source);
    await route.fulfill({ response, body: body + '\n' + FIXTURE });
  });
  await page.goto('/login');
  expect(await page.evaluate(() => sessionStorage.getItem('fixture-resumed'))).toBeNull();
  await Promise.all([
    page.waitForEvent('framenavigated', { predicate: frame => frame === page.mainFrame() }),
    page.getByRole('button', { name: 'Continuar con Google' }).click(),
  ]);
  await expect(page.getByText(/No se pudo completar el acceso con Google/)).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('fixture-resumed'))).toBe('1');
  expect(await page.evaluate(() => sessionStorage.getItem('fixture-mode'))).toBe('redirect:select_account');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Continuar con Google' })).toBeEnabled();
  await expect(page.getByText(/No se pudo completar el acceso con Google/)).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem('fixture-resumed'))).toBe('1');
});

const FIXTURE = [
  'const useGoogleRedirectForLogin = true;',
  'const signInWithPopup = () => { throw Error("Unexpected popup"); };',
  'const signInWithRedirect = async (_auth, provider) => {',
  '  sessionStorage.setItem("fixture-mode","redirect:" + provider.getCustomParameters().prompt);',
  '  location.reload(); return await new Promise(() => {});',
  '};',
  'const getRedirectResult = async () => {',
  '  sessionStorage.setItem("fixture-resumed",String(Number(sessionStorage.getItem("fixture-resumed") || 0) + 1));',
  '  throw Object.assign(new Error("fixture"), {code: "auth/internal-error"});',
  '};',
].join('\n');
