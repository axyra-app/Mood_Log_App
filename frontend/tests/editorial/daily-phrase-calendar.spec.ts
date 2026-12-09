import { expect, test } from '@playwright/test';
import { useEditorialFixture } from './fixture';

test('inicio cambia la frase al entrar y al volver tras medianoche Bogotá', async ({ context, page, baseURL }) => {
  await useEditorialFixture(context, baseURL!);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.clock.install({ time: new Date('2027-01-01T04:59:00.000Z') });
  await page.goto('/dashboard');
  const phrase = page.getByRole('complementary', { name: 'Una frase para hoy' });
  await expect(phrase).toContainText('Antes de la medianoche, agradece una cosa');
  await page.clock.fastForward(61_000);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(phrase).toContainText('No tienes que cambiar de vida hoy. Cambia el siguiente paso.');
  await page.reload();
  await expect(phrase).toContainText('No tienes que cambiar de vida hoy. Cambia el siguiente paso.');
});
