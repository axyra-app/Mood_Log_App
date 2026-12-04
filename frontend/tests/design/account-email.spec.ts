import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const emulator = 'http://127.0.0.1:9099';
const emulatorProject = 'demo-mood-log-local';

test('correo capturado, contraseña nueva y verificación opcional en el emulador', async ({ context, page, request }) => {
  await context.route('**/*', route =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  const email = `correo-${crypto.randomUUID()}@example.test`;
  const oldPassword = 'Ficticia-2026-anterior!';
  const newPassword = 'Ficticia-2026-nueva!';
  const accounts = (action: string, data: object) => request.post(
    `${emulator}/identitytoolkit.googleapis.com/v1/accounts:${action}?key=fake`, { data });
  const registration = await accounts('signUp', { email, password: oldPassword, returnSecureToken: true });
  expect(registration.ok()).toBe(true);

  async function openCapturedEmail(inbox: Page, action: 'PASSWORD_RESET' | 'VERIFY_EMAIL', file: string, label: string) {
    const response = await request.get(`${emulator}/emulator/v1/projects/${emulatorProject}/oobCodes`);
    expect(response.ok()).toBe(true);
    const { oobCodes } = await response.json();
    const entry = oobCodes.find((item: { email: string; requestType: string }) =>
      item.email === email && item.requestType === action);
    expect(Boolean(entry?.oobCode)).toBe(true);

    // The emulator's capture is mapped to Mood Log's handler just as Firebase
    // Templates would do. Load only a local URL and keep the code in memory.
    const link = new URL('/account-action', 'http://127.0.0.1:3000');
    link.searchParams.set('mode', action === 'PASSWORD_RESET' ? 'resetPassword' : 'verifyEmail');
    link.searchParams.set('oobCode', entry.oobCode);
    const template = await readFile(new URL(`../../../docs/email/${file}.html`, import.meta.url), 'utf8');
    await inbox.setContent(template.replace('%LINK%', link.href.replaceAll('&', '&amp;')));
    await inbox.getByRole('link', { name: label }).click();
    await expect.poll(() => new URL(inbox.url()).pathname).toBe('/account-action');
    return link;
  }

  await page.goto('/forgot-password');
  await page.locator('#email').fill(email);
  await page.getByRole('button', { name: /Enviar enlace de recuperación/i }).click();
  await expect(page.getByText(/Si hay una cuenta asociada/)).toBeVisible();
  const inbox = await context.newPage();
  const resetLink = await openCapturedEmail(inbox, 'PASSWORD_RESET', 'reset-password', 'Crear una nueva contraseña');
  await inbox.getByLabel('Nueva contraseña', { exact: true }).fill(newPassword);
  await inbox.getByLabel('Repite la contraseña').fill(newPassword);
  await inbox.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(inbox.getByText('Tu contraseña se actualizó.')).toBeVisible();
  expect(new URL(inbox.url()).search).toBe('');
  await inbox.goto(resetLink.href);
  await expect(inbox.getByRole('alert')).toContainText('ya se usó');
  expect((await accounts('signInWithPassword', { email, password: oldPassword, returnSecureToken: true })).ok()).toBe(false);
  const session = await accounts('signInWithPassword', { email, password: newPassword, returnSecureToken: true });
  expect(session.ok()).toBe(true);
  const { idToken } = await session.json();

  // Verification is a supported action handler, not an automatic signup email.
  expect((await accounts('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken })).ok()).toBe(true);
  await openCapturedEmail(inbox, 'VERIFY_EMAIL', 'verify-email', 'Confirmar mi correo');
  await inbox.getByRole('button', { name: 'Confirmar cambio' }).click();
  await expect(inbox.getByText('Tu correo quedó confirmado.')).toBeVisible();
  const account = await accounts('lookup', { idToken });
  const { users } = await account.json();
  expect(users[0].emailVerified).toBe(true);
});
