import { expect, test } from '@playwright/test';
import { useEditorialFixture } from './fixture';

test('Configuración enlaza a la solicitud sin reactivar el borrado ni iniciar acciones', async ({ context, page, baseURL }) => {
  await useEditorialFixture(context, baseURL!, undefined, 'password');
  const deleteRequests: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/delete-account') deleteRequests.push(request.method());
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'Eliminar mi cuenta' })).toBeDisabled();
  await expect(page.getByText(/El borrado automático está pausado/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Descargar mis datos' })).toBeEnabled();
  await page.getByRole('link', { name: 'Solicitar eliminación de cuenta' }).click();
  await expect(page).toHaveURL(/\/eliminar-cuenta$/);
  await expect(page.getByRole('heading', { name: 'Solicitar la eliminación de mi cuenta' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Redactar correo de solicitud' }))
    .toHaveAttribute('href', /^mailto:moodloga@gmail\.com\?subject=[^&]+$/);
  await expect(page.getByText(/no envía nada ni elimina tu cuenta/)).toBeVisible();
  expect(deleteRequests).toEqual([]);
});

for (const width of [375, 1440]) {
  test(`solicitud pública sin cuenta desde privacidad a ${width} px`, async ({ context, page, baseURL }) => {
    await useEditorialFixture(context, baseURL!);
    await context.route('**/src/contexts/AuthContext.tsx', route => route.fulfill({
      contentType: 'text/javascript', body: `
        export const AuthProvider = ({ children }) => children;
        export const useAuth = () => ({ user: null, loading: false, profileLoaded: true });
        export const hasCurrentAdultEligibility = () => false;
      `,
    }));
    await page.setViewportSize({ width, height: 820 });
    await page.goto('/privacy');
    await page.getByRole('link', { name: 'Solicitar eliminación de cuenta o datos' }).click();
    await expect(page.getByText(/sin iniciar sesión/)).toBeVisible();
    await expect(page.getByText(/No incluyas contraseñas/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
