import { expect, test } from '@playwright/test';
import { useEditorialFixture } from './fixture';

test.beforeEach(async ({ context, page, baseURL }) => {
  await useEditorialFixture(context, baseURL!);
  await page.clock.setFixedTime(new Date('2026-12-10T14:00:00Z'));
  await context.route('**/src/contexts/AuthContext.tsx', route => route.fulfill({
    contentType: 'text/javascript',
    body: `
      const user = JSON.parse(localStorage.getItem('first-run-test-user') || 'null');
      export const AuthProvider = ({children}) => children;
      export const useAuth = () => ({ user, loading: false, profileLoaded: true });
      export const hasCurrentAdultEligibility = () => true;
    `,
  }));
});

test('solo ofrece la guía para cuentas nuevas y deja entrar a las tres acciones', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => localStorage.setItem('first-run-test-user', JSON.stringify({
    uid: 'new-user', authCreatedAt: 'Thu, 10 Dec 2026 13:55:00 GMT',
  })));
  await page.goto('/dashboard');
  const guide = page.getByRole('region', { name: 'Empieza a tu ritmo' });
  await expect(guide).toBeVisible();
  await guide.getByRole('link', { name: 'Registra cómo te sientes' }).click();
  await expect(page).toHaveURL(/\/mood-flow$/);
  await page.goto('/dashboard');
  await guide.getByRole('link', { name: 'Escribe en tu diario' }).click();
  await expect(page).toHaveURL(/\/journal$/);
  await page.goto('/dashboard');
  await guide.getByRole('link', { name: 'Elige cuándo recibir un recordatorio' }).click();
  await expect(page).toHaveURL(/\/settings#recordatorio-diario$/);
});

test('cerrar es persistente para esa cuenta, sin afectar a otra ni mostrarla a cuentas anteriores', async ({ page }) => {
  await page.route(url => url.pathname === '/src/pages/Settings.tsx', route => route.fulfill({
    contentType: 'text/javascript', body: 'export default () => null;',
  }));
  await page.goto('/login');
  const setUser = async (uid: string, authCreatedAt?: string) => {
    await page.evaluate(user => localStorage.setItem('first-run-test-user', JSON.stringify(user)), { uid, authCreatedAt });
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: '¿Cómo te sentiste hoy?' })).toBeVisible();
  };

  const guide = page.getByRole('region', { name: 'Empieza a tu ritmo' });
  await setUser('old-user', 'Wed, 09 Dec 2026 01:00:00 GMT');
  await expect(guide).toHaveCount(0);
  await setUser('unknown-user');
  await expect(guide).toHaveCount(0);

  await setUser('first-user', 'Thu, 10 Dec 2026 13:55:00 GMT');
  await guide.getByRole('button', { name: 'Cerrar guía' }).click();
  await expect(guide).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: '¿Cómo te sentiste hoy?' })).toBeVisible();
  await expect(guide).toHaveCount(0);

  await setUser('second-user', 'Thu, 10 Dec 2026 13:55:00 GMT');
  await expect(guide).toBeVisible();

  await page.clock.setFixedTime(new Date('2026-12-18T14:00:00Z'));
  await page.reload();
  await expect(page.getByRole('heading', { name: '¿Cómo te sentiste hoy?' })).toBeVisible();
  await expect(guide).toHaveCount(0);
});
