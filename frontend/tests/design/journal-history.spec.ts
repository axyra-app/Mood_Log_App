import { expect, test, type Page } from '@playwright/test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

test.use({ serviceWorkers: 'block', timezoneId: 'America/Bogota' });
const password = 'Solo-cuenta-ficticia-2026!';

async function register(page: Page, email: string) {
  await page.goto('/register');
  await page.locator('#firstName').fill('Persona');
  await page.locator('#lastName').fill('De prueba');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.locator('#confirmPassword').fill(password);
  await page.locator('#terms').press('Space');
  await page.locator('#adult-eligibility').press('Space');
  const legal = page.waitForResponse(res =>
    res.url().endsWith('/api/legal-acceptance') && res.request().method() === 'POST' && res.ok());
  await page.getByRole('button', { name: /^crear cuenta$/i }).click();
  await legal;
  await expect(page).toHaveURL(/dashboard|sensitive-data-consent/);
  await page.goto('/journal');
  await page.getByRole('button', { name: 'Gestionar autorización' }).click();
  await page.getByRole('checkbox').press('Space');
  await page.locator('button[type=submit]').click();
  await page.getByRole('button', { name: 'Continuar al diario' }).click();
}

test('encuentra una entrada anterior a las primeras 50 y pagina solo la cuenta activa', async ({ page, context, baseURL }) => {
  expect(new URL(baseURL!).origin).toBe('http://127.0.0.1:3000');
  expect(process.env.FIRESTORE_EMULATOR_HOST).toBe('127.0.0.1:8080');
  expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBe('127.0.0.1:9099');
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.setViewportSize({ width: 375, height: 812 });
  const email = `journal-history-${crypto.randomUUID()}@example.test`;
  await register(page, email);

  const app = initializeApp({ projectId: 'demo-mood-log-local' }, crypto.randomUUID());
  const auth = getAuth(app);
  const db = getFirestore(app);
  const { uid } = await auth.getUserByEmail(email);
  const other = await auth.createUser({ email: `unrelated-${crypto.randomUUID()}@example.test` });
  const fixtures = [];
  try {
    const batch = db.batch();
    const add = (userId: string, title: string, at: Date) => {
      const ref = db.collection('journalEntries').doc();
      fixtures.push(ref);
      batch.set(ref, {
        userId, title, content: 'Contenido totalmente ficticio', date: at, createdAt: at, updatedAt: at,
        tags: ['Rutina'], activities: [], emotions: [], isPrivate: true,
      });
    };
    for (let i = 0; i < 59; i++) {
      // Repeated values across a page boundary require the snapshot's implicit ID tie-breaker.
      add(uid, `Entrada reciente ${i}`, new Date(Date.UTC(2026, 11, 6, 16, 0, Math.floor(i / 10))));
    }
    add(uid, 'Entrada antigua única', new Date('2026-11-05T05:00:00Z'));
    add(other.uid, 'Registro ajeno que no debe aparecer', new Date('2026-11-05T18:00:00Z'));
    await batch.commit();
    await page.reload();
    const cards = page.locator('.diary-entry-list > div');
    await expect(cards).toHaveCount(25);
    await expect(page.getByRole('heading', { name: 'Entrada antigua única' })).toHaveCount(0);

    const date = page.getByLabel('Fecha', { exact: true });
    await date.fill('2026-11-05');
    await expect(page.getByRole('heading', { name: 'Entrada antigua única' })).toBeVisible();
    await expect(cards).toHaveCount(1);
    await expect(page.getByText('Registro ajeno que no debe aparecer')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Cargar más', exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(cards).toHaveCount(25);
    const load = page.getByRole('button', { name: 'Cargar más', exact: true });
    await load.click();
    await expect(cards).toHaveCount(50);
    await expect(page.getByRole('heading', { name: 'Entrada antigua única' })).toHaveCount(0);
    await load.click();
    await expect(cards).toHaveCount(60);
    await expect(load).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Entrada antigua única' })).toBeVisible();
    const names = await cards.locator('h3').allTextContents();
    expect(new Set(names).size).toBe(60);
    await expect(page.getByText('Registro ajeno que no debe aparecer')).toHaveCount(0);

    await page.getByRole('searchbox', { name: 'Buscar entradas' }).fill('antigua unica');
    await expect(cards).toHaveCount(1);
    await expect(page.getByRole('heading', { name: 'Entrada antigua única' })).toBeVisible();
  } finally {
    try {
      const cleanup = db.batch();
      for (const ref of fixtures) cleanup.delete(ref);
      await cleanup.commit();
      await auth.deleteUsers([uid, other.uid]);
    } finally {
      await deleteApp(app);
    }
  }
});
