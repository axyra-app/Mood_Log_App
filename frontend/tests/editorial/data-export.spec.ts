import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { useEditorialFixture } from './fixture';

for (const method of ['password', 'google'] as const) {
  test(`exportación privada con ${method}: confirma, cancela o descarga exclusivamente después de verificar`, async ({ context, page, baseURL }) => {
    let exportRequests = 0;
    const installed = method === 'google';
    if (installed) {
      await context.addInitScript(() => {
        Object.defineProperty(navigator, 'standalone', { value: true });
        Object.defineProperty(navigator, 'userAgent', { value: 'iPhone fixture' });
        Object.defineProperty(navigator, 'canShare', { value: ({ files }: ShareData) => files?.length === 1 });
        Object.defineProperty(navigator, 'share', { value: async ({ files }: ShareData) => {
          document.body.dataset.sharedFile = files?.[0]?.name;
          document.body.dataset.shareFromTap = String(navigator.userActivation.isActive);
        } });
      });
    }
    await useEditorialFixture(context, baseURL!, undefined, method);
    await context.route('**/src/services/userDataExportService.ts*', async route => {
      const response = await route.fetch();
      const source = await response.text();
      const body = source.replace(
        /import\s*\{\s*browserPopupRedirectResolver[^}]*\}\s*from\s*"[^"]+";?/,
        `const browserPopupRedirectResolver = {}; const GoogleAuthProvider = class {};
         const EmailAuthProvider = { credential: (_, password) => password };
         const reauthenticateWithCredential = async (_, password) => {
           if (password !== 'synthetic-password') throw { code: 'auth/wrong-password' };
           window.__exportVerified = true;
         };
         const reauthenticateWithPopup = async () => {
           if (window.__holdGoogle) await new Promise(resolve => window.__finishGoogle = resolve);
           if (!window.__googleAttempt++) throw { code: 'auth/popup-closed-by-user' };
           window.__exportVerified = true;
         };`,
      ).replace(/import\s*\{\s*auth\s*\}\s*from\s*"[^"]*firebase\.ts[^"]*";?/,
        `window.__googleAttempt = 0; const auth = { currentUser: {
         uid: 'fixture-user', email: 'fixture@example.test', providerData: [{ providerId: '${method === 'google' ? 'google.com' : 'password'}' }],
         getIdToken: async force => force && window.__exportVerified ? 'synthetic-verified' : 'synthetic-stale',
        } };`);
      if (body === source || !body.includes('window.__exportVerified') || !body.includes('const auth = { currentUser:')) {
        throw Error('Could not isolate the Firebase export fixture');
      }
      return route.fulfill({ response, body });
    });
    await context.route('**/api/user-data-export', route => {
      exportRequests++;
      expect(route.request().headers().authorization).toBe('Bearer synthetic-verified');
      expect(route.request().postData()).toBeNull();
      return route.fulfill({ contentType: 'application/x-ndjson', body: [
        { type: 'metadata', format: 'mood-log-user-data', formatVersion: 8, exportedAt: '2026-12-06T04:00:00Z',
          coverage: { status: 'partial', includedFirestorePaths: [], excluded: [], notes: [] },
          account: { uid: 'fixture-user', email: 'fixture@example.test', displayName: 'Cuenta ficticia' } },
        { type: 'document', path: 'journalEntries/synthetic-entry', data: { content: 'Entrada ficticia' } },
        { type: 'end', documentCount: 1 },
      ].map(record => JSON.stringify(record)).join('\n') + '\n' });
    });

    await page.setViewportSize({ width: method === 'google' ? 375 : 1440, height: 820 });
    await page.goto('/settings');
    const opening = page.getByRole('button', { name: 'Descargar mis datos' });
    await opening.click();
    await expect(page.getByRole('heading', { name: 'Confirma tu identidad' })).toBeFocused();
    expect(exportRequests).toBe(0);
    await page.getByRole('button', { name: 'Cancelar descarga' }).click();
    await expect(opening).toBeFocused();
    expect(exportRequests).toBe(0);

    await opening.click();
    const area = page.getByRole('region', { name: 'Exportar mis datos' });
    if (method === 'password') {
      await area.getByLabel('Contraseña actual').fill('synthetic-wrong');
      await area.getByRole('button', { name: 'Confirmar y descargar' }).click();
      await expect(area.getByRole('alert')).toContainText('No pudimos verificar');
      await expect(area.getByLabel('Contraseña actual')).toBeEmpty();
    } else {
      await area.getByRole('button', { name: 'Verificar con Google' }).click();
      await expect(area.getByRole('alert')).toContainText('Se canceló');
    }
    expect(exportRequests).toBe(0);

    if (method === 'password') await area.getByLabel('Contraseña actual').fill('synthetic-password');
    const verification = area.getByRole('button', { name: installed ? 'Verificar con Google' : 'Confirmar y descargar' });
    let file;
    if (installed) {
      // A stalled Google popup must not leave the UI blocked or export after cancellation.
      await page.clock.install();
      await page.evaluate(() => { (window as Window & { __holdGoogle?: boolean }).__holdGoogle = true; });
      await verification.click();
      await expect(area.getByRole('status')).toContainText('Esperando la verificación');
      await page.clock.fastForward(91_000);
      await expect(area.getByRole('alert')).toContainText('Google no terminó');
      await page.evaluate(() => {
        const fixture = window as Window & { __holdGoogle?: boolean; __finishGoogle?: () => void };
        fixture.__holdGoogle = false;
        fixture.__finishGoogle?.();
      });
      expect(exportRequests).toBe(0);

      const automaticDownload = page.waitForEvent('download', { timeout: 750 }).then(() => true, () => false);
      await verification.click();
      const save = area.getByRole('button', { name: 'Guardar en Archivos' });
      await expect(save).toBeFocused();
      expect(await automaticDownload).toBe(false);
      await save.click();
      await expect(page.locator('body')).toHaveAttribute('data-shared-file', 'mood-log-datos-2026-12-06.json');
      await expect(page.locator('body')).toHaveAttribute('data-share-from-tap', 'true');
      [file] = await Promise.all([page.waitForEvent('download'), area.getByRole('link', { name: 'Guardar JSON' }).click()]);
    } else {
      [file] = await Promise.all([page.waitForEvent('download'), verification.click()]);
      await expect(area.getByRole('status')).toContainText('Descarga iniciada');
    }
    expect(file.suggestedFilename()).toBe('mood-log-datos-2026-12-06.json');
    const content = JSON.parse(await readFile((await file.path())!, 'utf8'));
    expect(content.account.uid).toBe('fixture-user');
    expect(content.data.collections.journalEntries).toEqual([{ content: 'Entrada ficticia' }]);
    expect(exportRequests).toBe(1);
    if (installed) {
      const ready = area.getByRole('link', { name: 'Guardar JSON' });
      const localUrl = await ready.getAttribute('href');
      await area.getByRole('button', { name: 'Descartar copia preparada' }).click();
      await expect(opening).toBeFocused();
      expect(await page.evaluate(url => fetch(url!).then(() => false, () => true), localUrl)).toBe(true);
    }
  });
}
