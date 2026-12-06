import { expect, test } from '@playwright/test';

// This browser test belongs to the loopback-only Firebase emulator suite.
test('una entrada sin análisis se puede editar y conserva el cambio tras recargar', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!);
  expect(['127.0.0.1', 'localhost']).toContain(origin.hostname);
  await context.route('**/*', route => {
    const { hostname } = new URL(route.request().url());
    return ['127.0.0.1', 'localhost'].includes(hostname) ? route.continue() : route.abort();
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/register');
  await page.locator('#firstName').fill('Persona');
  await page.locator('#lastName').fill('De prueba');
  await page.locator('#email').fill(`journal-edit-${crypto.randomUUID()}@example.test`);
  await page.locator('#password').fill('Diario-ficticio-2026!');
  await page.locator('#confirmPassword').fill('Diario-ficticio-2026!');
  await page.locator('#terms').click();
  await page.locator('#adult-eligibility').click();
  await page.getByRole('button', { name: /^crear cuenta$/i }).click();
  await expect(page).toHaveURL(/dashboard|sensitive-data-consent/, { timeout: 20_000 });
  await page.goto('/journal');
  await page.getByRole('button', { name: 'Gestionar autorización' }).click();
  await page.getByRole('checkbox').check();
  await page.locator('button[type=submit]').click();
  await page.getByRole('button', { name: 'Continuar al diario' }).click();

  const title = page.getByPlaceholder('Escribe un título para tu entrada...');
  const content = page.getByPlaceholder(/Escribe aquí tu entrada/);
  const save = page.getByRole('button', { name: 'Guardar', exact: true });
  await page.getByRole('button', { name: 'Nueva Entrada' }).click();
  await title.fill('Nota original de prueba');
  await content.fill('Contenido original ficticio.');
  await save.click();
  await expect(page.getByText('Entrada creada exitosamente', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Editar entrada' }).click();
  await expect(title).toHaveValue('Nota original de prueba');
  await title.fill('Nota de prueba editada');
  await content.fill('Contenido ficticio editado.');
  await save.click();
  // The list can render an optimistic edit before Firestore confirms it.
  await expect(page.getByText('Entrada actualizada exitosamente', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Nota de prueba editada' })).toBeVisible();
  await expect(page.getByText('Contenido ficticio editado.', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nota original de prueba' })).toHaveCount(0);
});
