import { expect, test, devices } from '@playwright/test';

test.use({ ...devices['Pixel 7'], defaultBrowserType: 'chromium' });

for (const retry of [false, true]) {
  test(`Google registration opens the diary without another login (retry: ${retry})`, async ({ page, context, baseURL }) => {
    let accepted = false;
    let attempts = 0;
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== baseURL) return route.abort();
      if (url.pathname === '/api/legal-acceptance') {
        if (route.request().method() === 'POST') {
          expect(route.request().headers().authorization).toBe('Bearer fixture-google-token');
          attempts += 1;
          if (retry && attempts === 1) return route.fulfill({ status: 503, json: { accepted: false } });
          accepted = true;
        }
        return route.fulfill({ json: { accepted } });
      }
      if (url.pathname.startsWith('/api/')) return route.abort();
      if (url.pathname !== '/src/contexts/AuthContext.tsx') return route.continue();
      const response = await route.fetch();
      const source = await response.text();
      const body = source.replace(/\b(?:onAuthStateChanged|signInWithPopup|getDoc|setDoc)\s*,/g, '');
      expect(body).not.toBe(source);
      await route.fulfill({ response, body: body + `
        let listener;
        let profile;
        let releaseFirstRead;
        const onAuthStateChanged = (_auth, callback) => {
          listener = callback;
          queueMicrotask(() => listener === callback && callback(auth.currentUser));
          return () => { if (listener === callback) listener = undefined; };
        };
        const signInWithPopup = async () => {
          window.__googlePrompts = (window.__googlePrompts || 0) + 1;
          const user = {
            uid: 'first-google-registration', email: 'new@example.test', displayName: 'Cuenta ficticia',
            metadata: { creationTime: new Date().toISOString() },
            providerData: [{ providerId: 'google.com' }],
            getIdToken: async () => 'fixture-google-token',
          };
          auth.currentUser = user;
          listener(user);
          window.__registrationObserverReads = window.__registrationReads || 0;
          return { user };
        };
        const getDoc = async (ref) => {
          if (ref.id !== 'first-google-registration') throw new Error('Wrong profile');
          const snapshot = profile;
          // Delay the listener's initial stale read to model it completing after
          // registration. The new flow has no concurrent read to delay.
          if (!snapshot && !window.__registrationReads && !window.__registrationReadReleased) {
            window.__registrationReads = 1;
            await new Promise(resolve => { releaseFirstRead = resolve; });
          }
          return { exists: () => Boolean(snapshot), data: () => snapshot };
        };
        window.__releaseRegistrationRead = () => {
          window.__registrationReadReleased = true;
          releaseFirstRead?.();
        };
        const setDoc = async (ref, data) => {
          if (ref.id !== 'first-google-registration') throw new Error('Wrong profile');
          window.__registrationWrites = (window.__registrationWrites || 0) + 1;
          profile = { ...profile, ...data };
          if (data.adultEligibility) {
            profile.adultEligibility = { ...data.adultEligibility, attestedAt: new Date() };
          }
        };
      ` });
    });

    await page.goto('/register');
    const loginVisits: string[] = [];
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame() && new URL(frame.url()).pathname === '/login') loginVisits.push(frame.url());
    });
    await page.locator('#terms').press('Space');
    await page.locator('#adult-eligibility').press('Space');
    await page.getByRole('button', { name: 'Continuar con Google' }).click();
    await expect.poll(() => page.evaluate(() => Reflect.get(window, '__registrationReads'))).toBe(1);
    // Only registration may read/write the profile before legal acceptance.
    expect(await page.evaluate(() => Reflect.get(window, '__registrationObserverReads'))).toBe(0);
    await page.evaluate(() => Reflect.get(window, '__releaseRegistrationRead')());
    if (retry) {
      await expect(page.getByRole('alert')).toContainText('no se confirmó');
      await expect(page).toHaveURL(/\/register$/);
      await page.getByRole('button', { name: 'Reintentar registro' }).click();
    }
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText('Verificando acceso…')).toHaveCount(0);
    expect(loginVisits).toEqual([]);
    expect(await page.evaluate(() => Reflect.get(window, '__googlePrompts'))).toBe(1);
    expect(await page.evaluate(() => Reflect.get(window, '__registrationWrites'))).toBe(1);
    expect(attempts).toBe(retry ? 2 : 1);
  });
}
