import { expect, test } from '@playwright/test';
import { useEditorialFixture } from './fixture';

for (const outcome of ['success', 'conflict'] as const) {
  test(`Settings links Google without signing into another diary: ${outcome}`, async ({ baseURL, context, page }) => {
    await useEditorialFixture(context, baseURL!);
    await context.route('**/src/pages/Settings.tsx*', async route => {
      const response = await route.fetch();
      const source = await response.text();
      const body = source.replace(/\blinkWithPopup\s*,/, '')
        .replace(/,\s*linkWithPopup\s*}/, ' }')
        .replace(/\bgetDoc\s*,/, '')
        .replace(/\bauth\s*,/, '');
      expect(body).not.toBe(source);
      await route.fulfill({ response, body: body + `
        const identity = { uid: 'fixture-user', email: 'fixture@example.test', providerData: [{ providerId: 'password' }] };
        const auth = { currentUser: identity };
        const getDoc = async () => ({ exists: () => true, data: () => ({ settings: {} }) });
        const linkWithPopup = async (user, provider) => {
          window.__moodLink = { uid: user.uid, provider: provider.providerId };
          if (${JSON.stringify(outcome)} === 'conflict')
            throw Object.assign(new Error('fixture conflict'), { code: 'auth/credential-already-in-use' });
          user.providerData.push({ providerId: provider.providerId });
          return { user };
        };
      ` });
    });
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Vincular Google' }).click();
    await expect(page.getByRole(outcome === 'success' ? 'status' : 'alert')).toContainText(outcome === 'success'
      ? 'Google quedó vinculado a este mismo diario' : 'ya está vinculada a otro perfil');
    expect(await page.evaluate(() => Reflect.get(window, '__moodLink'))).toEqual({
      uid: 'fixture-user', provider: 'google.com'
    });
    await expect(page).toHaveURL(/\/settings$/);
  });
}
