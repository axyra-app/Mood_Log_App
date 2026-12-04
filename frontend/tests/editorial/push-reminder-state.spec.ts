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
        await expect(page.getByRole('button', { name: /Guardar horario|Activar en este dispositivo|Activar notificaciones/ })).toHaveCount(0);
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


for (const platform of ['android', 'ios'] as const) {
  test('activación y desactivación independientes en ' + platform, async ({ browser, browserName, baseURL }) => {
    test.skip(platform === 'ios' ? browserName !== 'webkit' : browserName !== 'chromium', 'Use each phone browser engine');
    const endpoint = platform === 'ios' ? 'https://web.push.apple.com/local' : 'https://fcm.googleapis.com/fcm/send/local';
    const id = createHash('sha256').update(endpoint).digest('hex');
    const otherId = createHash('sha256').update('other phone').digest('hex');
    const saved = new Set([otherId]);
    const context = await browser.newContext({ ...devices[platform === 'ios' ? 'iPhone 13' : 'Pixel 7'], baseURL, serviceWorkers: 'block' });
    try {
      await context.addInitScript(({ platform, endpoint }) => {
        if (platform === 'ios') Object.defineProperty(navigator, 'standalone', { value: true });
        Object.defineProperty(window, 'Notification', { value: { permission: 'granted' } });
        Object.defineProperty(window, 'PushManager', { value: {} });
        let subscribed = false;
        const subscription = {
          endpoint,
          toJSON: () => ({ endpoint, keys: { p256dh: 'A'.repeat(87), auth: 'B'.repeat(22) } }),
          unsubscribe: async () => { subscribed = false; return true; },
        };
        Object.defineProperty(navigator, 'serviceWorker', { value: { getRegistration: async () => ({
          active: true,
          pushManager: {
            getSubscription: async () => subscribed ? subscription : null,
            subscribe: async () => { subscribed = true; return subscription; },
          },
        }) } });
      }, { platform, endpoint });
      await useEditorialFixture(context, baseURL!, {});
      await context.route('**/api/push-reminders*', async route => {
        const request = route.request();
        const method = request.method();
        if (method === 'GET') return route.fulfill({ json: {
          publicKey: 'Zg', time: '07:10', timeZone: 'America/Bogota',
          deviceIds: [...saved], deviceId: saved.size === 1 ? [...saved][0] : null, schedulerStatus: 'recent',
        } });
        if (method === 'PUT') {
          const data = request.postDataJSON();
          expect(data.subscription.endpoint).toBe(endpoint);
          expect(data.consent).toBe(true);
          expect(data.timeZone).toBe('America/Bogota');
          saved.add(id);
        } else if (method === 'DELETE') {
          expect(new URL(request.url()).searchParams.get('deviceId')).toBe(id);
          saved.delete(id);
        } else throw Error('Unexpected reminder method: ' + method);
        return route.fulfill({ json: { ok: true } });
      });
      const page = await context.newPage();
      await page.goto('/settings');
      await expect(page.getByText('1 dispositivo activo.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Desactivar notificaciones aquí' })).toHaveCount(0);
      await page.getByRole('button', { name: 'Activar en este dispositivo' }).click();
      await expect(page.getByText('2 dispositivos activos.')).toBeVisible();
      expect(saved.size).toBe(2);
      await page.getByRole('button', { name: 'Desactivar notificaciones aquí' }).click();
      await expect(page.getByText('Notificaciones desactivadas en este dispositivo.')).toBeVisible();
      await expect(page.getByText('1 dispositivo activo.')).toBeVisible();
      expect([...saved]).toEqual([otherId]);
    } finally { await context.close(); }
  });
}
