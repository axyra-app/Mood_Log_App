import { expect, test } from '@playwright/test';
import { useEditorialFixture } from './fixture';

test('Tendencias ofrece una reflexión desde el primer registro sin enviar la nota ni actuar sin permiso', async ({ context, page, baseURL }) => {
  await useEditorialFixture(context, baseURL!);
  await context.route('**/src/services/moodLogService.ts', route => route.fulfill({
    contentType: 'text/javascript',
    body: `
      export const getMoodLogsByDateRange = async () => [{
        id: 'single', mood: 6, energy: 4, createdAt: new Date(), notes: 'Nota privada ficticia'
      }];
    `,
  }));
  await context.route('**/src/services/specializedAgents.ts', route => route.fulfill({
    contentType: 'text/javascript',
    body: `
      export const empatheticCompanionAgent = {};
      export const moodAnalyzerAgent = { analyzeMood: async (data) => {
        sessionStorage.setItem('insight-input', JSON.stringify(data));
        return {
          summary: '¿Qué te dio un respiro en ese momento?',
          patterns: [], insights: [], recommendations: [], keyFactors: [], nextSteps: [],
        };
      }};
    `,
  }));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/statistics');

  const reflection = page.getByRole('region', { name: 'Reflexión sobre tu bienestar con IA' });
  const generate = reflection.getByRole('button', { name: 'Generar reflexión' });
  await expect(reflection.getByText(/Desde el primer registro/)).toBeVisible();
  await expect(generate).toBeDisabled();
  expect(await page.evaluate(() => sessionStorage.getItem('insight-input'))).toBeNull();
  await reflection.getByRole('checkbox').click();
  await generate.click();

  await expect(reflection.getByText('¿Qué te dio un respiro en ese momento?')).toBeVisible();
  const received = JSON.parse(await page.evaluate(() => sessionStorage.getItem('insight-input')) ?? 'null');
  expect(received.moodLogs).toHaveLength(1);
  expect(received.moodLogs[0]).not.toHaveProperty('notes');
  await reflection.getByRole('button', { name: /Desmarcar/ }).click();
  await expect(generate).toBeDisabled();
  await expect(reflection.getByText('¿Qué te dio un respiro en ese momento?')).toHaveCount(0);
});
