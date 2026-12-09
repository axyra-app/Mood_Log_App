import { expect, test } from '@playwright/test';
import { useEditorialFixture } from './fixture';

for (const theme of ['light', 'dark'] as const) {
  test(`guardar el ánimo termina en una confirmación sin repetir cifras ni enviar datos a IA (${theme})`, async ({ context, page, baseURL }) => {
    await useEditorialFixture(context, baseURL!);
    await context.route('**/src/hooks/useMood.ts', route => route.fulfill({
      contentType: 'text/javascript',
      body: `
        const state = {
          moodLogs: [], loading: false, getMoodTrend: () => 0, getMoodStreak: () => 0, getAverageMood: () => 0,
          createMoodLog: async () => {
            const count = Number(sessionStorage.getItem('mood-saves')) + 1;
            sessionStorage.setItem('mood-saves', String(count));
            if (count === 1) throw Error('No se guardó la prueba');
            await new Promise(resolve => setTimeout(resolve, 150));
            return { id: 'test-mood' };
          },
        };
        export const useMood = () => state;
      `,
    }));
    const aiRequests: string[] = [];
    page.on('request', request => {
      if (new URL(request.url()).pathname.startsWith('/api/ai')) aiRequests.push(request.url());
    });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/mood-flow');
    await page.getByRole('button', { name: /Increíble/ }).click();
    const note = page.getByLabel('Una frase, si quieres');
    await note.fill('Una nota ficticia');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Continuar' }).click();

    const save = page.getByRole('button', { name: 'Guardar registro' });
    const done = page.getByRole('heading', { name: 'Registro guardado' });
    await save.click();
    await expect(page.getByText('No se guardó la prueba')).toBeVisible();
    await expect(done).toHaveCount(0);
    await expect(save).toBeEnabled();
    await page.getByRole('button', { name: 'Atrás' }).click();
    await page.getByRole('button', { name: 'Atrás' }).click();
    await expect(note).toHaveValue('Una nota ficticia');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await save.evaluate(button => {
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });
    await expect(done).toBeVisible();
    await expect(done).toBeFocused();
    await expect(page.getByText('Resumen de tu registro')).toHaveCount(0);
    await expect(page.getByText(/Groq/)).toHaveCount(0);
    await expect(save).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem('mood-saves'))).toBe('2');
    expect(aiRequests).toEqual([]);
    await expect(page.getByRole('main').getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/dashboard');
    await expect(page.getByRole('main').getByRole('link', { name: 'Ver mis tendencias' })).toHaveAttribute('href', '/statistics');
    expect(await page.locator('html').evaluate(element => element.scrollWidth)).toBe(375);
  });
}
