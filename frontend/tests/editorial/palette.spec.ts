import { expect, test } from '@playwright/test';
import { useEditorialFixture } from './fixture';

test('paletas personales: contraste, persistencia y aislamiento por cuenta', async ({ context, page, baseURL }) => {
  test.setTimeout(45_000);
  await useEditorialFixture(context, baseURL!);
  await context.route('**/src/contexts/AuthContext.tsx', route => route.fulfill({
    contentType: 'text/javascript',
    body: `
      const id = localStorage.getItem('editorial-palette-user') || 'cuenta-a';
      const user = id === 'sin-cuenta' ? null : { uid: id, displayName: 'Persona ficticia', email: 'fixture@example.test' };
      export const AuthProvider = ({children}) => children;
      export const useAuth = () => ({ user, loading: false, profileLoaded: true, logout: async () => {} });
      export const hasCurrentAdultEligibility = () => true;
    `,
  }));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/settings');
  const html = page.locator('html');
  const palettes = page.getByRole('group', { name: 'Colores de mi diario' });
  const mode = page.getByRole('switch', { name: 'Activar modo oscuro' });
  await expect(palettes.getByRole('radio', { name: 'Verde pino' })).toBeChecked({ timeout: 15_000 });

  for (const [label, id] of [['Verde pino', 'pino'], ['Azul tinta', 'tinta'], ['Terracota', 'arcilla'], ['Malva', 'malva']]) {
    await palettes.getByRole('radio', { name: label }).check();
    await expect(html).toHaveAttribute('data-mood-palette', id);
    for (const dark of [false, true]) {
      if (await mode.getAttribute('aria-checked') !== String(dark)) await mode.click();
      const contrast = await html.evaluate((element, darkMode) => {
        const style = getComputedStyle(element);
        const luminance = (key: string) => {
          const channels = style.getPropertyValue(key).trim().slice(1).match(/../g);
          if (!channels || channels.length !== 3) throw Error(key);
          return channels.map(hex => Number.parseInt(hex, 16) / 255)
            .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
            .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
        };
        const pairs = [
          ['--book-accent', '--mood-canvas'],
          ['--book-accent', '--editorial-panel'],
          ['--mood-text', '--mood-surface'],
          ['--mood-text-muted', '--mood-canvas'],
          ['--mood-action-text', '--mood-action'],
          ['--editorial-tag-text', '--editorial-tag'],
          ...(darkMode ? [] : [['--mood-surface', '--editorial-control']]),
        ];
        return Object.fromEntries(pairs.map(([front, back]) => {
          const [a, b] = [luminance(front), luminance(back)];
          return [front + ' sobre ' + back, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)];
        }));
      }, dark);
      for (const [pair, ratio] of Object.entries(contrast)) {
        expect(ratio, `${label}, ${dark ? 'oscuro' : 'claro'}, ${pair}`).toBeGreaterThanOrEqual(pair.endsWith('--editorial-control') ? 3 : 4.5);
      }
    }
  }
  expect(await html.evaluate(element => element.scrollWidth)).toBe(375);
  await page.goto('/dashboard');
  await expect(html).toHaveAttribute('data-mood-palette', 'malva');
  await page.goto('/settings');
  await expect(palettes.getByRole('radio', { name: 'Malva' })).toBeChecked({ timeout: 15_000 });

  await page.evaluate(() => localStorage.setItem('editorial-palette-user', 'cuenta-b'));
  await page.reload();
  await expect(palettes.getByRole('radio', { name: 'Verde pino' })).toBeChecked({ timeout: 15_000 });
  await palettes.getByRole('radio', { name: 'Terracota' }).check();
  await page.evaluate(() => localStorage.setItem('editorial-palette-user', 'sin-cuenta'));
  await page.goto('/login');
  await expect(html).toHaveAttribute('data-mood-palette', 'pino');
  await page.evaluate(() => localStorage.setItem('editorial-palette-user', 'cuenta-a'));
  await page.goto('/settings');
  await expect(palettes.getByRole('radio', { name: 'Malva' })).toBeChecked({ timeout: 15_000 });
});
