import { expect, test } from '@playwright/test';
import { useEditorialFixture } from './fixture';

for (const scheme of ['light', 'dark'] as const) {
  for (const width of [375, 1440]) {
    test(`portada de Mood Log ${scheme} a ${width} px`, async ({ context, page, baseURL }, info) => {
      await useEditorialFixture(context, baseURL!);
      await context.route('**/src/contexts/AuthContext.tsx*', route => route.fulfill({
        contentType: 'text/javascript',
        body: 'export const AuthProvider = ({children}) => children; export const useAuth = () => ({user:null,loading:false,profileLoaded:true}); export const hasCurrentAdultEligibility = () => true;',
      }));
      await page.setViewportSize({ width, height: 812 });
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      await page.goto('/');
      const toggle = page.getByRole('button', { name: 'Cambiar a modo oscuro' });
      await expect(toggle).toBeVisible();
      if (scheme === 'dark') await toggle.click();
      await expect.poll(() => page.locator('html').evaluate(el => el.classList.contains('dark'))).toBe(scheme === 'dark');
      const title = page.getByRole('heading', { level: 1 });
      await expect(title).toHaveText('Si hoy solo tienes una palabra, con eso basta.');
      await expect(title).toBeInViewport();
      const start = page.getByRole('link', { name: 'Empezar mi diario' }).first();
      await expect(start).toBeInViewport();
      await expect(start).toHaveAttribute('href', '/register');
      await expect(page.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute('href', '/login');
      await expect(page.locator('main form, #ejemplo')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(await page.locator('.field-intro').evaluate(e => getComputedStyle(e).animationName)).toBe('none');

      const contrast = await page.locator('.field-hero :is(h1, em, p, a), .field-method :is(h2, h3, p), .field-privacy-inner :is(h2, p, a)').evaluateAll(nodes => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        const rgba = (css: string) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = css;
          ctx.fillRect(0, 0, 1, 1);
          return ctx.getImageData(0, 0, 1, 1).data;
        };
        const light = (css: string) => Array.from(rgba(css)).slice(0, 3)
          .map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
          .reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
        return nodes.map(el => {
          let parent: Element | null = el;
          while (parent && rgba(getComputedStyle(parent).backgroundColor)[3] === 0) parent = parent.parentElement;
          const ink = light(getComputedStyle(el).color);
          const paper = light(getComputedStyle(parent ?? document.body).backgroundColor);
          return { text: el.textContent, ratio: (Math.max(ink, paper) + .05) / (Math.min(ink, paper) + .05) };
        });
      });
      for (const { text, ratio } of contrast) expect(ratio, text ?? '').toBeGreaterThanOrEqual(4.5);

      await page.getByRole('link', { name: 'Ver cómo funciona' }).focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/#como-funciona$/);
      await expect(page.getByRole('heading', { name: 'Un diario a tu ritmo.' })).toBeInViewport();
      for (const pos of [0, 1, 2, 3, 4, 5]) {
        await page.evaluate(pos => window.scrollTo(0, (document.documentElement.scrollHeight - window.innerHeight) * pos / 5), pos);
        await page.screenshot({ path: info.outputPath(`portada-${pos + 1}.png`), animations: 'disabled' });
      }
    });
  }
}
