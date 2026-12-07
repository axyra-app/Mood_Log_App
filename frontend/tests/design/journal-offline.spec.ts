import { expect, test, type Page } from '@playwright/test';

const password = 'Solo-cuenta-ficticia-2026!';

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

async function setFirestoreConnection(page: Page, online: boolean) {
  await page.evaluate(async (enabled) => {
    const { db } = await import('/src/services/firebase.ts');
    const source = await (await fetch('/src/services/firebase.ts')).text();
    const sdk = source.match(/from "([^"]*firebase_firestore[^"]*)"/)?.[1];
    if (!sdk) throw new Error('No se pudo resolver el módulo local de Firestore');
    const { disableNetwork, enableNetwork, waitForPendingWrites } = await import(sdk);
    if (enabled) {
      await enableNetwork(db);
      await waitForPendingWrites(db);
    } else {
      await disableNetwork(db);
    }
  }, online);
}

test('un guardado en espera no duplica la entrada al reconectar', async ({ page, context, baseURL }) => {
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  await context.route('**/*', route =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.setViewportSize({ width: 375, height: 812 });
  await register(page, `offline-${crypto.randomUUID()}@example.test`);
  const title = page.getByPlaceholder('Escribe un título para tu entrada...');
  const body = page.getByPlaceholder(/Escribe aquí tu entrada/);
  await page.getByRole('button', { name: 'Nueva Entrada' }).click();
  await title.fill('Guardado con desconexión');
  await body.fill('Texto ficticio que debe quedar en una sola entrada.');
  // Stop Firestore transport, not the HTTP consent API, so the write itself queues.
  await setFirestoreConnection(page, false);
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Guardando...' })).toBeDisabled();
  await expect(page.getByRole('status').filter({ hasText: 'Guardado pendiente de confirmación' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cerrar editor' })).toBeDisabled();
  await expect(title).toBeDisabled();
  await expect(body).toBeDisabled();
  // Dispatch directly to the React handler as well, to exercise its own guard.
  await body.dispatchEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true });
  await title.dispatchEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true });
  await expect(page.getByText('Entrada creada exitosamente', { exact: true })).toHaveCount(0);
  await expect(body).toHaveValue('Texto ficticio que debe quedar en una sola entrada.');
  await setFirestoreConnection(page, true);
  await expect(page.getByRole('heading', { name: 'Nueva Entrada del Diario' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Guardado con desconexión' }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Guardado con desconexión' })).toHaveCount(1);

  await page.getByRole('button', { name: 'Editar entrada' }).click();
  await body.fill('Texto editado después de la primera prueba.');
  await setFirestoreConnection(page, false);
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Guardado pendiente de confirmación' })).toBeVisible();
  await expect(body).toHaveValue('Texto editado después de la primera prueba.');
  await expect(page.getByText('Entrada actualizada exitosamente', { exact: true })).toHaveCount(0);
  await setFirestoreConnection(page, true);
  await expect(page.getByRole('heading', { name: 'Editar Entrada' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Guardado con desconexión' })).toHaveCount(1);
  await expect(page.getByText('Texto editado después de la primera prueba.', { exact: true })).toBeVisible();
});
