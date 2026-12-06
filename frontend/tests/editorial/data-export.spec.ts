import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { useEditorialFixture } from './fixture';

for (const method of ['password', 'google'] as const) {
  test(`exportación privada con ${method}: confirma, cancela o descarga exclusivamente después de verificar`, async ({ context, page, baseURL }) => {
    let exportRequests = 0;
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
    const downloaded = page.waitForEvent('download');
    await area.getByRole('button', { name: method === 'google' ? 'Verificar con Google' : 'Confirmar y descargar' }).click();
    const file = await downloaded;
    expect(file.suggestedFilename()).toBe('mood-log-datos-2026-12-06.json');
    const content = JSON.parse(await readFile((await file.path())!, 'utf8'));
    expect(content.account.uid).toBe('fixture-user');
    expect(content.data.collections.journalEntries).toEqual([{ content: 'Entrada ficticia' }]);
    expect(exportRequests).toBe(1);
  });
}
