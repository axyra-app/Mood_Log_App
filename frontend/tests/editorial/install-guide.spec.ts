import { expect, test } from '@playwright/test';
import { useEditorialFixture } from './fixture';

test.beforeEach(async ({ context, page, baseURL }) => {
  await useEditorialFixture(context, baseURL!);
  await context.route('**/src/contexts/AuthContext.tsx*', route => route.fulfill({
    contentType: 'text/javascript',
    body: 'export const AuthProvider = ({ children }) => children; export const useAuth = () => ({user:null,loading:false,profileLoaded:true}); export const hasCurrentAdultEligibility = () => true;',
  }));
  await page.setViewportSize({ width: 375, height: 812 });
});

test('la portada enlaza a una guía visible de iPhone y Android', async ({ page }) => {
  await page.goto('/');
  const link = page.getByRole('link', { name: 'Instalar en mi celular' });
  await expect(link).toBeInViewport();
  await link.click();
  await expect(page.getByRole('heading', { name: 'Instala Mood Log' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Pasos para iPhone' })).toContainText('Agregar a pantalla de inicio');
  await page.getByRole('button', { name: 'Android' }).click();
  await expect(page.getByRole('button', { name: 'Android' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('list', { name: 'Pasos para Android' })).toContainText('menú ⋮ de Chrome');
  await expect(page.getByText('No perdiste tus registros', { exact: false })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await page.getByRole('link', { name: 'Prefiero seguir en el navegador' }).click();
  await expect(page.getByRole('heading', { name: 'Vuelve a tu diario' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cómo instalar Mood Log' })).toHaveAttribute('href', '/instalar');
});

test('al abrir el acceso desde el ícono se sugiere la misma cuenta', async ({ context, page }) => {
  await context.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  await page.goto('/login');
  await expect(page.getByText('No tienes que registrarte otra vez', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continuar con Google' })).toBeVisible();
});
