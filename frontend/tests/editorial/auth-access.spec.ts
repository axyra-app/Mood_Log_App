import { expect, test, type Locator } from '@playwright/test';
import { useEditorialFixture } from './fixture';

async function targetSize(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(box!.width).toBeGreaterThanOrEqual(44);
}

for (const scheme of ['light', 'dark'] as const) {
  for (const width of [375, 1440]) {
    test('acceso editorial ' + scheme + ' a ' + width + ' px', async ({ context, page, baseURL }, info) => {
      await useEditorialFixture(context, baseURL!);
      await context.route('**/src/contexts/AuthContext.tsx*', route => route.fulfill({
        contentType: 'text/javascript',
        body: 'export const AuthProvider = ({children}) => children; export const useAuth = () => ({user: location.pathname === "/settings/password" ? { uid: "fixture-user", email: "test@example.test", displayName: "Prueba local", username: "prueba-local" } : null, loading: false, profileLoaded: true}); export const hasCurrentAdultEligibility = () => true;',
      }));
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      await page.goto('/login');
      await expect(page.getByRole('button', { name: 'Cambiar a modo oscuro' })).toBeVisible();
      if (scheme === 'dark') await page.getByRole('button', { name: 'Cambiar a modo oscuro' }).click();
      await expect.poll(() => page.locator('html').evaluate(node => node.classList.contains('dark'))).toBe(scheme === 'dark');

      async function screen(title: RegExp, shot: string) {
        const h1 = page.getByRole('heading', { level: 1, name: title });
        await expect(h1).toBeVisible();
        await expect(page.locator('.access-brand')).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        expect(await page.locator('html').evaluate(node => node.classList.contains('dark'))).toBe(scheme === 'dark');
        for (const control of await page.locator('.access-primary,.access-secondary,.access-link,.access-theme,.access-icon').all()) {
          if (await control.isVisible()) await targetSize(control);
        }
        const contrast = await page.locator('.access-heading h1, .access-heading p, .access-primary:not(:disabled), .access-field > label').evaluateAll(nodes => {
          const luma = (color: string) => (color.match(/[0-9.]+/g) ?? []).slice(0, 3)
            .map(Number).map(ch => ch / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
            .reduce((total, value, index) => total + value * [.2126, .7152, .0722][index], 0);
          return nodes.map(el => {
            let layer: Element | null = el;
            while (layer && getComputedStyle(layer).backgroundColor === 'rgba(0, 0, 0, 0)') layer = layer.parentElement;
            const color = luma(getComputedStyle(el).color);
            const background = luma(getComputedStyle(layer ?? document.body).backgroundColor);
            return { text: el.textContent, ratio: (Math.max(color, background) + .05) / (Math.min(color, background) + .05) };
          });
        });
        for (const sample of contrast) expect(sample.ratio, sample.text ?? '').toBeGreaterThanOrEqual(4.5);
        await page.screenshot({ path: info.outputPath(shot + '.png'), fullPage: true, animations: 'disabled' });
      }

      await screen(/Vuelve a tu diario/, 'inicio-sesion');
      const pass = page.getByLabel('Contraseña', { exact: true });
      expect(await pass.getAttribute('type')).toBe('password');
      await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
      expect(await pass.getAttribute('type')).toBe('text');
      await expect(page.getByRole('button', { name: 'Ocultar contraseña' })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('button', { name: 'Continuar con Google' }).locator('svg')).toHaveCount(1);

      await page.getByRole('link', { name: 'Crear una cuenta' }).click();
      await screen(/Empieza tu diario/, 'registro');
      const create = page.getByRole('button', { name: 'Crear cuenta', exact: true });
      await expect(create).toBeDisabled();
      await page.getByRole('checkbox', { name: /Acepto los/ }).click();
      await page.getByRole('checkbox', { name: /Confirmo que tengo 18/ }).click();
      await expect(create).toBeEnabled();
      await page.getByRole('button', { name: /Desmarcar: términos marcados/i }).click();
      await expect(create).toBeDisabled();

      await page.getByRole('link', { name: 'Inicia sesión', exact: true }).click();
      await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click();
      await screen(/Recupera tu contraseña/, 'recuperar');
      await expect(page.getByLabel('Correo electrónico')).toBeVisible();

      await page.goto('/account-action?mode=resetPassword');
      await screen(/Crea una nueva contraseña/, 'restablecer');
      await expect(page.getByRole('alert')).toContainText('no es válido');
      await expect(page.getByRole('link', { name: 'Solicitar otro enlace' })).toBeVisible();

      await page.goto('/settings/password');
      await screen(/Cambia tu contraseña/, 'cambiar');
      await expect(page.getByRole('link', { name: 'Volver a configuración' })).toBeVisible();
    });
  }
}
