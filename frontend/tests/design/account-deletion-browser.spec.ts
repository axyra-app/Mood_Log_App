import { expect, test, type Page } from '@playwright/test';

const password = 'Solo-cuenta-ficticia-2026!';
test.use({ serviceWorkers: 'block' });

async function register(page: Page, email: string) {
  await page.goto('/register');
  await page.locator('#firstName').fill('Persona');
  await page.locator('#lastName').fill('De prueba');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.locator('#confirmPassword').fill(password);
  await page.locator('#terms').press('Space');
  await page.locator('#adult-eligibility').press('Space');
  const legal = page.waitForResponse(res =>
    res.url().endsWith('/api/legal-acceptance') && res.request().method() === 'POST' && res.ok());
  await page.getByRole('button', { name: /^crear cuenta$/i }).click();
  await legal;
  await expect(page).toHaveURL(/dashboard|sensitive-data-consent/);
  await page.goto('/journal');
  await page.getByRole('button', { name: 'Gestionar autorización' }).click();
  await page.getByRole('checkbox').press('Space');
  await page.locator('button[type=submit]').click();
  await page.getByRole('button', { name: 'Continuar al diario' }).click();
}

async function saveNote(page: Page, title: string, isNew: boolean) {
  await page.getByRole('button', { name: isNew ? 'Nueva Entrada' : 'Editar entrada' }).click();
  await page.getByPlaceholder('Escribe un título para tu entrada...').fill(title);
  await page.getByPlaceholder(/Escribe aquí tu entrada/).fill('Contenido ficticio de prueba.');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText(isNew ? 'Entrada creada exitosamente' : 'Entrada actualizada exitosamente', { exact: true })).toBeVisible();
}


test('la eliminación desde Configuración verifica la identidad y no afecta a la otra cuenta', async ({ page, context, baseURL }) => {
  expect(new URL(baseURL!).origin).toBe('http://127.0.0.1:3000');
  await context.route('**/*', route =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.setViewportSize({ width: 375, height: 812 });
  const keptEmail = `kept-${crypto.randomUUID()}@example.test`;
  const removedEmail = `removed-${crypto.randomUUID()}@example.test`;
  const keptTitle = 'Nota de la cuenta que se conserva';
  await register(page, keptEmail);
  await saveNote(page, keptTitle, true);
  await page.getByRole('button', { name: 'Menú de mi cuenta' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/(login)?(?:\?|$)/);

  await register(page, removedEmail);
  await saveNote(page, 'Nota sintética que se elimina', true);
  await page.goto('/settings');
  let requests = 0;
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/delete-account') requests++;
  });

  const open = page.getByRole('button', { name: 'Eliminar mi cuenta' });
  const confirm = page.getByRole('button', { name: 'Verificar y eliminar definitivamente' });
  const input = page.getByLabel('Confirma tu contraseña actual');
  await open.click();
  await expect(confirm).toBeDisabled();
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  expect(requests).toBe(0);
  await open.click();
  await input.fill('contraseña-de-prueba-incorrecta');
  await page.locator('#delete-account-confirmation').fill('ELIMINAR');
  await confirm.click();
  await expect(page.getByText('La contraseña no es correcta. No se eliminó la cuenta.', { exact: true })).toBeVisible();
  expect(requests).toBe(0);

  await input.fill(password);
  const deletion = page.waitForResponse(res => new URL(res.url()).pathname === '/api/delete-account');
  await confirm.click();
  const response = await deletion;
  expect(response.status(), await response.text()).toBe(200);
  await expect(page).toHaveURL(/\/(login)?(?:\?|$)/);
  expect(requests).toBe(1);

  await login(page, removedEmail);
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole('alert')).toBeVisible();

  await login(page, keptEmail);
  await expect(page).toHaveURL(/dashboard/);
  await page.goto('/journal');
  await expect(page.getByRole('heading', { name: keptTitle })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nota sintética que se elimina' })).toHaveCount(0);

  await page.goto('/sensitive-data-consent', { waitUntil: 'domcontentloaded' });
  const revocation = page.waitForResponse(res =>
    new URL(res.url()).pathname === '/api/sensitive-data-consent' && res.request().method() === 'DELETE');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Retirar autorización' }).click();
  expect((await revocation).ok()).toBe(true);
  await page.goto('/journal');
  await expect(page.getByRole('heading', { name: keptTitle })).toBeVisible();
  await page.getByRole('button', { name: 'Nueva Entrada' }).click();
  await expect(page).toHaveURL(/sensitive-data-consent/);
  await expect(page.getByPlaceholder('Escribe un título para tu entrada...')).toHaveCount(0);
});

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
}
