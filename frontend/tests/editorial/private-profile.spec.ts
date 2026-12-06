import { expect, test } from '@playwright/test';
import { useEditorialFixture } from './fixture';

for (const [width, theme] of [[375, 'dark'], [1440, 'light']] as const) {
  test(`perfil privado: ${width}px, ${theme}, edición y persistencia`, async ({ baseURL, context, page }, info) => {
    await useEditorialFixture(context, baseURL!);
    await context.route('**/src/contexts/AuthContext.tsx*', route => route.fulfill({
      contentType: 'text/javascript',
      body: `
        import React from '/node_modules/.vite/deps/react.js';
        const { useState, createContext, useContext } = React;
        const Ctx = createContext(null);
        export function AuthProvider({ children }) {
          const [displayName, setName] = useState(() => sessionStorage.getItem('test-name') || 'inicial');
          const user = { uid: 'fixture-user', displayName, email: 'inicial@example.test' };
          return React.createElement(Ctx.Provider, { value: {
            user: location.pathname === '/login' ? null : user, loading: false, profileLoaded: true,
            logout: async () => {}, updateUserProfile: async (name) => {
              if (name === 'fallo') throw new Error('simulated offline');
              sessionStorage.setItem('test-name', name); setName(name);
            }
          } }, children);
        }
        export const useAuth = () => useContext(Ctx);
        export const hasCurrentAdultEligibility = () => true;
      `,
    }));
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.goto('/login');
    await expect(page.locator('.access-brand img')).toHaveAttribute('src', /Logo_Mood_log_app/);
    await expect.poll(() => page.locator('.access-brand img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    if (theme === 'dark') await page.getByRole('button', { name: 'Cambiar a modo oscuro' }).click();
    await page.goto('/complete-profile');
    await expect(page).toHaveURL(/\/profile$/);
    await expect(page.getByRole('heading', { name: 'Tu espacio personal.' })).toBeVisible();
    await expect(page.getByText('inicial@example.test')).toBeVisible();
    await expect(page.getByText('Biografía')).toHaveCount(0);
    await expect.poll(() => page.locator('html').evaluate(el => el.classList.contains('dark'))).toBe(theme === 'dark');
    for (const button of await page.locator('.private-profile button, .private-profile a').all()) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.getByRole('button', { name: 'Editar nombre' }).click();
    await page.getByRole('textbox', { name: 'Nombre o apodo' }).fill('   ');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByRole('alert')).toContainText('Escribe un nombre');
    await page.getByRole('textbox', { name: 'Nombre o apodo' }).fill('fallo');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByRole('alert')).toContainText('Conservamos tu cambio');
    await expect(page.getByRole('textbox', { name: 'Nombre o apodo' })).toHaveValue('fallo');
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.getByText('inicial', { exact: true }).last()).toBeVisible();
    await page.getByRole('button', { name: 'Editar nombre' }).click();
    await page.getByRole('textbox', { name: 'Nombre o apodo' }).fill('  Juana  ');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByRole('status')).toContainText('Nombre guardado');
    await page.reload();
    await expect(page.locator('.private-profile').getByText('Juana', { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath('perfil-privado.png'), fullPage: true });
    await page.getByRole('link', { name: 'Abrir configuración' }).click();
    await expect(page).toHaveURL(/\/settings$/);
  });
}
