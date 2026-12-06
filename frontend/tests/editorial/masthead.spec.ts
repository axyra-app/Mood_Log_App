import { expect, test } from '@playwright/test';
import { useEditorialFixture } from './fixture';

for (const width of [320, 390, 1440]) {
  test(`barra interior como la portada a ${width}px`, async ({ baseURL, context, page }) => {
    await useEditorialFixture(context, baseURL!);
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.goto('/');
    const brand = page.getByRole('link', { name: 'Mood Log, inicio' });
    const style = () => brand.evaluate(el => [getComputedStyle(el).fontFamily, getComputedStyle(el).fontSize, getComputedStyle(el).color]);
    const theme = page.getByRole('button', { name: 'Cambiar a modo oscuro' });
    const expectedStyle = await style();
    const expectedBrandBox = await brand.boundingBox();
    const expectedThemeBox = await theme.boundingBox();

    await page.goto('/dashboard');
    await expect(brand).toHaveAttribute('href', '/dashboard');
    await expect(brand.locator('img')).toHaveAttribute('src', /Logo_Mood_log_app/);
    expect(await style()).toEqual(expectedStyle);
    expect(await brand.boundingBox()).toEqual(expectedBrandBox);
    expect(await theme.boundingBox()).toEqual(expectedThemeBox);
    await page.getByRole('button', { name: 'Registrar mi ánimo' }).click();
    await expect(page).toHaveURL(/\/mood-flow$/);
    await expect(page.getByRole('heading', { name: '¿Cómo te sientes hoy?' })).toBeVisible();
    expect(await style()).toEqual(expectedStyle);
    expect(await theme.boundingBox()).toEqual(expectedThemeBox);
    await theme.click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.getByRole('button', { name: 'Cambiar a modo claro' }).click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    const back = page.getByRole('link', { name: 'Volver al inicio' });
    await back.click();
    await expect(page).toHaveURL(/\/dashboard$/);

    const tools = page.getByRole('button', { name: 'Más herramientas' });
    await tools.click();
    await expect(tools).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(tools).toHaveAttribute('aria-expanded', 'false');

    await theme.click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.getByRole('link', { name: 'Ir al diario' }).click();
    await expect(page.getByRole('heading', { name: 'Mi Diario' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cambiar a modo claro' })).toBeVisible();
    await expect(page.locator('html')).toHaveClass(/dark/);
    const account = page.getByRole('button', { name: 'Menú de mi cuenta' });
    await account.click();
    await expect(account).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('link', { name: 'Mi perfil', exact: true }).click();
    await expect(page).toHaveURL(/\/profile$/);
    await expect(page.getByRole('button', { name: 'Cambiar a modo claro' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.getByRole('button', { name: 'Cambiar a modo claro' }).click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
  });
}

test('Ánimo conserva la barra y el regreso si falta autorización', async ({ baseURL, context, page }) => {
  await useEditorialFixture(context, baseURL!);
  await context.route('**/src/services/sensitiveDataConsentService.ts*', route => route.fulfill({
    contentType: 'text/javascript',
    body: `
      export const hasCurrentSensitiveSelfReportConsent = async () => false;
      export const grantSensitiveSelfReportConsent = async () => {};
      export const revokeSensitiveSelfReportConsent = async () => {};
    `,
  }));
  await page.setViewportSize({ width: 320, height: 800 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/mood-flow');
  await expect(page.getByRole('heading', { name: 'Antes de registrar tu ánimo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Revisar autorización' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cambiar a modo oscuro' })).toBeVisible();
  await page.getByRole('link', { name: 'Volver al inicio' }).click();
  await expect(page.getByRole('button', { name: 'Registrar mi ánimo' })).toBeVisible();
});
