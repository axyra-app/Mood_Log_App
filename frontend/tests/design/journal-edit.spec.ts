import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => {
    const { hostname } = new URL(route.request().url());
    return hostname === '127.0.0.1' || hostname === 'localhost' ? route.continue() : route.abort();
  });
});

test('una entrada sin análisis se puede editar y conserva el cambio tras recargar', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/register');
  await page.locator('#firstName').fill('Persona');
  await page.locator('#lastName').fill('Ficticia');
  await page.locator('#email').fill(`redesign-${Date.now()}@example.test`);
  await page.locator('#password').fill('Diario-ficticio-2026!');
  await page.locator('#confirmPassword').fill('Diario-ficticio-2026!');
  await page.locator('#terms').click();
  await page.locator('#adult-eligibility').click();
  const legalAcceptance = page.waitForResponse(response =>
    new URL(response.url()).pathname === '/api/legal-acceptance' && response.request().method() === 'POST',
    { timeout: 15000 },
  );
  await page.getByRole('button', { name: /^crear cuenta$/i }).click();
  expect((await legalAcceptance).ok()).toBe(true);
  await expect(page).toHaveURL(/dashboard|sensitive-data-consent|complete-profile/, { timeout: 20_000 });
  await page.goto('/journal');
  const authorize = page.getByRole('button', { name: 'Gestionar autorización' });
  const newEntry = page.getByRole('button', { name: 'Nueva Entrada' });
  const profileName = page.getByPlaceholder('Tu nombre');
  await expect(profileName.or(newEntry).first()).toBeVisible({ timeout: 15_000 });
  if (await profileName.isVisible()) {
    await profileName.fill('Persona Ficticia');
    await page.getByPlaceholder('nombre_usuario').fill(`ficticia${Date.now()}`);
    await page.getByRole('button', { name: 'Comenzar' }).click();
    await expect(page.getByRole('button', { name: 'Registrar mi ánimo' })).toBeVisible();
    await page.goto('/journal');
  }
  await expect(authorize).toBeVisible();
  if (await authorize.isVisible()) {
    await authorize.click();
    await page.getByRole('checkbox').click();
    await page.locator('button[type=submit]').click();
    await page.getByRole('button', { name: 'Continuar al diario' }).click();
    await expect(page).toHaveURL(/journal/);
  }
  await expect(newEntry).toBeVisible();
  await expect(authorize).toBeHidden();
  await newEntry.click({ timeout: 10_000 });
  await page.getByPlaceholder('Escribe un título para tu entrada...').fill('Una pausa ficticia');
  await page.getByPlaceholder(/Escribe aquí tu entrada/).fill('Salí a caminar. Texto ficticio para validación local.');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Entrada creada exitosamente',{exact:true})).toBeVisible();
  await expect(page.getByText('Una pausa ficticia', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Una pausa ficticia', { exact: true })).toBeVisible();

  const title = page.getByPlaceholder('Escribe un título para tu entrada...');
  const body = page.getByPlaceholder(/Escribe aquí tu entrada/);
  const edit = page.getByRole('button', {name:'Editar entrada'});
  const save = page.getByRole('button', {name:'Guardar', exact:true});
  await expect(authorize).toBeHidden();
  await edit.click({ timeout: 10_000 });
  await expect(title).toHaveValue('Una pausa ficticia');
  await title.fill('Primera edición de prueba');
  await body.fill('Texto ficticio de la primera edición.');
  await save.click();
  await expect(page.getByText('Entrada actualizada exitosamente',{exact:true})).toBeVisible({timeout:26000});
  await expect(page.getByRole('heading',{name:'Primera edición de prueba'})).toBeVisible();
  await page.reload();
  await expect(page.getByText('Texto ficticio de la primera edición.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Una pausa ficticia' })).toHaveCount(0);
});
