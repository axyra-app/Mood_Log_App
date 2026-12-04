import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => {
    const { hostname } = new URL(route.request().url());
    return hostname === '127.0.0.1' || hostname === 'localhost' ? route.continue() : route.abort();
  });
});

for (const width of [1440, 375]) {
  test(`portada editorial a ${width} px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Si hoy solo tienes una palabra');
    await expect(page.getByRole('link', { name: 'Empezar mi diario' }).first()).toHaveAttribute('href', '/register');
    await expect(page.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute('href', '/login');
    const save = page.getByRole('button', { name: 'Guardar ejemplo' });
    await expect(save).toBeDisabled();
    const contrast = await page.getByRole('link', { name: 'Empezar mi diario' }).first().evaluate(element => {
      const style = getComputedStyle(element);
      const luminance = (color: string) => color.match(/\d+/g)!.slice(0, 3)
        .map(channel => Number(channel) / 255)
        .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
        .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
      const [dark, light] = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => a - b);
      return (light + 0.05) / (dark + 0.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    const radio = page.getByRole('radio', { name: 'En calma' });
    await radio.focus();
    await page.keyboard.press('Space');
    await expect(radio).toBeChecked();
    await save.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status').filter({ hasText: 'Ejemplo guardado' })).toBeVisible();
    await expect(page.locator('#historial li').first()).toContainText('Hoy');
    await expect(page.locator('#historial li').first()).toContainText('En calma');
    await expect(page.locator('#historial li')).toHaveCount(3);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('.book-arrival')).toHaveCSS('animation-name', 'none');
    for (const position of [0, 1, 2, 3, 4, 5]) {
      await page.evaluate(position => {
        window.scrollTo(0, (document.documentElement.scrollHeight - window.innerHeight) * position / 5);
      }, position);
      await page.screenshot({ path: info.outputPath(`vista-${position + 1}.png`), animations: 'disabled' });
    }
    await page.reload();
    await expect(page.locator('#historial li')).toHaveCount(2);
    await page.getByRole('link', { name: 'Empezar mi diario' }).first().click();
    await expect(page).toHaveURL(/register$/);
    await page.goto('/');
    await page.getByRole('link', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/login$/);
  });
}

test('diario privado con cuenta ficticia y recarga', async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/register');
  await page.locator('#firstName').fill('Persona');
  await page.locator('#lastName').fill('Ficticia');
  await page.locator('#email').fill(`redesign-${Date.now()}@example.test`);
  await page.locator('#password').fill('Diario-ficticio-2026!');
  await page.locator('#confirmPassword').fill('Diario-ficticio-2026!');
  await page.locator('#terms').click();
  await page.locator('#adult-eligibility').click();
  await page.getByRole('button', { name: /^crear cuenta$/i }).click();
  await expect(page).toHaveURL(/dashboard|sensitive-data-consent|complete-profile/, { timeout: 20_000 });
  await page.goto('/journal');
  const authorize = page.getByRole('button', { name: 'Gestionar autorización' });
  const newEntry = page.getByRole('button', { name: 'Nueva Entrada' });
  const profileName = page.getByPlaceholder('Tu nombre');
  await expect(profileName.or(newEntry).first()).toBeVisible({ timeout: 15_000 });
  if (await profileName.isVisible()) {
    await profileName.fill('Persona Ficticia');
    await page.getByPlaceholder('nombre_usuario').fill(`ficticia${Date.now()}`);
    await page.getByRole('button', { name: 'Comenzar' }).click();
    await expect(page.getByRole('button', { name: 'Registrar mi ánimo' })).toBeVisible();
    await page.goto('/journal');
  }
  await expect(authorize).toBeVisible();
  if (await authorize.isVisible()) {
    await authorize.click();
    await page.getByRole('checkbox').click();
    await page.locator('button[type=submit]').click();
    await page.getByRole('button', { name: 'Continuar al diario' }).click();
    await expect(page).toHaveURL(/journal/);
  }
  await expect(newEntry).toBeVisible();
  await expect(authorize).toBeHidden();
  await newEntry.click();
  await page.getByPlaceholder('Escribe un título para tu entrada...').fill('Una pausa ficticia');
  await page.getByPlaceholder(/Escribe aquí tu entrada/).fill('Salí a caminar. Texto ficticio para validación local.');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Una pausa ficticia', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Una pausa ficticia', { exact: true })).toBeVisible();
  await page.goto('/dashboard');
  await page.clock.install({ time: new Date('2026-12-03T04:58:00Z') });
  await page.reload();
  const phrase = page.getByRole('complementary', { name: 'Una frase para hoy' });
  const register = page.getByRole('button', { name: 'Registrar mi ánimo' });
  await expect(phrase).toBeVisible();
  await expect(register).toBeInViewport();
  const firstPhrase = await phrase.innerText();
  expect((await phrase.boundingBox())!.y).toBeGreaterThan((await register.boundingBox())!.y);
  await page.reload();
  await expect.poll(() => phrase.innerText()).toBe(firstPhrase);
  const requests: string[] = [];
  const track = (request: { url(): string }) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/') || !['localhost', '127.0.0.1'].includes(url.hostname)) requests.push(url.pathname);
  };
  page.on('request', track);
  await page.context().setOffline(true);
  await page.clock.fastForward(3 * 60_000);
  await expect.poll(() => phrase.innerText()).not.toBe(firstPhrase);
  expect(requests).toEqual([]);
  page.off('request', track);
  await page.context().setOffline(false);
  await page.clock.setSystemTime(new Date());
  await register.click();
  await expect(page).toHaveURL(/mood-flow/);
  await page.getByRole('button', { name: /Regular/ }).click();
  await page.getByRole('button', { name: /Continuar/ }).click();
  await page.getByRole('button', { name: /Continuar/ }).click();
  await page.getByRole('button', { name: 'Guardar registro' }).click();
  await expect(page.getByText('Estado de ánimo guardado.', { exact: true })).toBeVisible();
  const screens = [
    ['dashboard', '.diary-home'],
    ['mood-flow', '.diary-flow'],
    ['journal', '.diary-journal'],
    ['statistics', '.diary-trends'],
    ['profile', '.diary-profile'],
    ['settings', '.diary-settings'],
  ];
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    for (const [route, ready] of screens) {
      await page.goto('/' + route);
      await expect(page).toHaveURL(new RegExp('/' + route + '$'));
      await expect(page.locator(ready)).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.screenshot({ path: info.outputPath(`${route}-${width}.png`), animations: 'disabled' });
    }
  }

  await page.context().grantPermissions(['notifications'], { origin: 'http://127.0.0.1:3000' });
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/push-events.js');
    await navigator.serviceWorker.ready;

    // The only real network traffic is to Firebase Emulator and the loopback API.
    // Routing in the browser cannot intercept a native PushManager enrollment.
    let subscription: PushSubscription | null = null;
    PushManager.prototype.getSubscription = async () => subscription;
    PushManager.prototype.subscribe = async () => {
      const endpoint = 'https://fcm.googleapis.com/fcm/send/' + crypto.randomUUID();
      subscription = {
        endpoint,
        toJSON: () => ({ endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } }),
        unsubscribe: async () => {
          subscription = null;
          return true;
        },
      } as PushSubscription;
      return subscription;
    };
  });
  await expect(page.getByRole('button', { name: 'Activar notificaciones' })).toBeEnabled();
  const hour = page.getByLabel('Hora del recordatorio');
  await hour.fill('20:15');
  await page.getByRole('button', { name: 'Activar notificaciones' }).click();
  await expect(page.getByText('Recordatorio guardado para este dispositivo.')).toBeVisible();
  await expect(page.getByText(/Hora guardada: 20:15/)).toBeVisible();
  await page.getByRole('button', { name: 'Desactivar notificaciones' }).click();
  await expect(page.getByText('Recordatorio desactivado para tu cuenta.')).toBeVisible();
  await expect.poll(() => page.evaluate(async () => {
    const worker = await navigator.serviceWorker.ready;
    return await worker.pushManager.getSubscription() === null;
  })).toBe(true);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Activar notificaciones' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Desactivar notificaciones' })).toHaveCount(0);
  await page.goto('/settings/password');
  await page.getByRole('button', { name: 'Enviar enlace de confirmación' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Enlace enviado' })).toBeVisible();
});
