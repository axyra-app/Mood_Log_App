import { expect, test } from '@playwright/test';
import { useEditorialFixture } from './fixture';

test('la pausa deja el botón inactivo y el canal de solicitudes visible', async ({ context, page, baseURL }) => {
  await useEditorialFixture(context, baseURL!, undefined, 'password');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'Eliminar mi cuenta' })).toBeDisabled();
  await expect(page.getByText(/El borrado automático está pausado/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Solicitar eliminación por correo' }))
    .toHaveAttribute('href', 'mailto:moodloga@gmail.com');
  await expect(page.getByRole('button', { name: 'Descargar mis datos' })).toBeEnabled();
});
