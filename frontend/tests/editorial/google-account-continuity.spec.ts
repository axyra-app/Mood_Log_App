import { expect, test } from '@playwright/test';

for (const scenario of ['different', 'same', 'unavailable'] as const) {
  test(`Google login preserves diary identity: ${scenario}`, async ({ page, context, baseURL }) => {
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== baseURL || url.pathname.startsWith('/api/')) return route.abort();
      if (url.pathname !== '/src/contexts/AuthContext.tsx') return route.continue();
      const response = await route.fetch();
      const source = await response.text();
      const body = source.replace(/\b(?:onAuthStateChanged|signInWithPopup|signInWithEmailAndPassword|signOut|getDoc|setDoc)\s*,/g, '')
        .replace(/,\s*signOut\s*}/, ' }');
      expect(body).not.toBe(source);
      await route.fulfill({ response, body: body + `
        let listener;
        const diaryUid = 'original-diary';
        const googleUid = ${JSON.stringify(scenario)} === 'same' ? diaryUid : 'different-diary';
        const send = (uid, method) => {
          const user = uid ? { uid, email: 'owner@example.test', displayName: 'Dueña ficticia',
            metadata: { creationTime: new Date().toISOString() },
            providerData: [{ providerId: method }], getIdToken: async () => 'fixture' } : null;
          auth.currentUser = user;
          queueMicrotask(() => listener?.(user));
        };
        const onAuthStateChanged = (_auth, callback) => {
          listener = callback;
          queueMicrotask(() => listener === callback && callback(auth.currentUser));
          return () => { if (listener === callback) listener = undefined; };
        };
        const signInWithPopup = async () => send(googleUid, 'google.com');
        const signInWithEmailAndPassword = async () => send(diaryUid, 'password');
        const signOut = async () => send(null, '');
        const getDoc = async (ref) => {
          window.__moodCheckedUid = ref.id;
          if (${JSON.stringify(scenario)} === 'unavailable' && ref.id === googleUid) throw new Error('Offline');
          return { exists: () => ref.id === diaryUid, data: () => ({ displayName: 'Dueña ficticia' }) };
        };
        const setDoc = async () => { window.__moodProfileWrites = (window.__moodProfileWrites || 0) + 1; };
      ` });
    });
    await page.goto('/login');
    await page.getByRole('button', { name: 'Continuar con Google' }).click();
    if (scenario !== 'same') {
      await expect(page.getByRole('alert')).toContainText(scenario === 'different'
        ? 'No encontramos un perfil de Mood Log' : 'No pudimos cargar tu diario');
      await expect(page).toHaveURL(/\/login$/);
      await page.getByLabel('Correo electrónico').fill('owner@example.test');
      await page.locator('#login-password').fill('fixture-password');
      await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
    }
    await expect.poll(() => page.evaluate(() => Reflect.get(window, '__moodCheckedUid'))).toBe('original-diary');
    await expect(page).not.toHaveURL(/\/login$/);
    expect(await page.evaluate(() => Reflect.get(window, '__moodProfileWrites') ?? 0)).toBe(0);
  });
}
