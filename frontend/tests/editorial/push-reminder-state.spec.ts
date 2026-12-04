import { createHash } from 'node:crypto';
import { devices, expect, test } from '@playwright/test';
import { useEditorialFixture } from './fixture';

for (const scenario of ['browser-tab', 'blocked-permission', 'subscribed'] as const) {
  test(`estado de recordatorios en iPhone · ${scenario}`, async ({ browser, browserName, baseURL }) => {
    test.skip(browserName !== 'webkit', 'Exercise the iPhone viewport with WebKit');
    const endpoint = 'https://web.push.apple.com/fixture-only';
    const context = await browser.newContext({ ...devices['iPhone 13'], baseURL, serviceWorkers: 'block' });
    try {
      await context.addInitScript(({ scenario, endpoint }) => {
        Object.defineProperty(navigator, 'standalone', { value: scenario !== 'browser-tab' });
        Object.defineProperty(window, 'Notification', { value: { permission: scenario === 'blocked-permission' ? 'denied' : 'granted' } });
        Object.defineProperty(window, 'PushManager', { value: {} });
        Object.defineProperty(navigator, 'serviceWorker', {
          value: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({ endpoint }) } }) },
        });
      }, { scenario, endpoint });
      await useEditorialFixture(context, baseURL!, {
        publicKey: 'fixture-key', deviceId: createHash('sha256').update(endpoint).digest('hex'),
        time: '07:10', timeZone: 'America/Bogota',
        schedulerStatus: scenario === 'subscribed' ? 'delayed' : 'recent',
      });
      const page = await context.newPage();
      await page.goto('/settings');
      await expect(page.getByText('Suscripción guardada.', { exact: true })).toBeVisible();
      await expect(page.getByText(/07:10 \(America\/Bogota\)/)).toBeVisible();
      if (scenario === 'browser-tab') {
        await expect(page.getByText('Cómo activar avisos en iPhone o iPad')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Guardar y recibir aquí' })).toHaveCount(0);
      } else if (scenario === 'blocked-permission') {
        await expect(page.getByText(/Las notificaciones están bloqueadas/)).toBeVisible();
        await expect(page.getByText(/registró un ciclo reciente/)).toBeVisible();
      } else {
        await expect(page.getByText(/Permiso concedido y suscripción reconocida/)).toBeVisible();
        await expect(page.getByText(/más de 12 minutos sin registrar una ejecución/)).toBeVisible();
      }
    } finally { await context.close(); }
  });
}
