import { expect, test } from '@playwright/test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

import { getLegalAcceptanceEventId } from '../../api/_lib/legalAcceptance.ts';
import { ADULT_ELIGIBILITY_VERSION, PRIVACY_NOTICE_VERSION, TERMS_VERSION } from '../../src/utils/legalVersions.ts';

test.use({ serviceWorkers: 'block', timezoneId: 'America/Bogota' });
const password = 'Solo-cuenta-ficticia-2026!';

test('encuentra una entrada anterior a las primeras 50 y pagina solo la cuenta activa', async ({ page, context, baseURL }) => {
  expect(new URL(baseURL!).origin).toBe('http://127.0.0.1:3000');
  expect(process.env.FIRESTORE_EMULATOR_HOST).toBe('127.0.0.1:8080');
  expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBe('127.0.0.1:9099');
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.setViewportSize({ width: 375, height: 812 });
  const email = `journal-history-${crypto.randomUUID()}@example.test`;

  const app = initializeApp({ projectId: 'demo-mood-log-local' }, crypto.randomUUID());
  const auth = getAuth(app);
  const db = getFirestore(app);
  const { uid } = await auth.createUser({ email, password });
  const other = await auth.createUser({ email: `unrelated-${crypto.randomUUID()}@example.test` });
  const fixtures = [];
  try {
    const batch = db.batch();
    const acceptedAt = Timestamp.now();
    const acceptance = { termsVersion: TERMS_VERSION, privacyNoticeVersion: PRIVACY_NOTICE_VERSION, acceptedAt };
    const profile = db.collection('users').doc(uid);
    const event = db.collection('legalAcceptanceEvents').doc(getLegalAcceptanceEventId(uid));
    fixtures.push(profile, event);
    batch.set(profile, {
      displayName: 'Persona ficticia', role: 'user', legalAcceptance: acceptance,
      adultEligibility: { isAdult: true, version: ADULT_ELIGIBILITY_VERSION, attestedAt: acceptedAt },
    });
    batch.set(event, { userId: uid, ...acceptance });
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
    await page.goto('/login');
    await page.locator('#login-email').fill(email);
    await page.locator('#login-password').fill(password);
    await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
    await expect(page).toHaveURL(/dashboard/, { timeout: 20_000 });
    await page.goto('/journal');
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
