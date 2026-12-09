import { expect, test } from '@playwright/test';
import { useEditorialFixture } from './fixture';

test.beforeEach(async ({ context, page, baseURL }) => {
  await useEditorialFixture(context, baseURL!);
  await context.route('**/src/contexts/AuthContext.tsx*', route => route.fulfill({
    contentType: 'text/javascript',
    body: 'export const AuthProvider = ({children}) => children; export const useAuth = () => ({user:null,loading:false,profileLoaded:true}); export const hasCurrentAdultEligibility = () => true;',
  }));
  await page.setViewportSize({ width: 375, height: 812 });
});

for (const ios of [true, false]) {
  const browser = ios ? 'Safari' : 'Chrome';
  test(`Instagram móvil sugiere ${browser} y solo copia la ruta pública`, async ({ context, page, baseURL }) => {
    await context.addInitScript(({ ios }) => {
      Object.defineProperty(navigator, 'userAgent', { value: `Mozilla/5.0 (${ios ? 'iPhone' : 'Android'}) Instagram 400.0` });
      Object.defineProperty(navigator, 'clipboard', { value: {
        writeText: async (url: string) => {
          if (!ios) throw new DOMException('blocked in fixture', 'NotAllowedError');
          document.body.dataset.handoffUrl = url;
        },
      } });
    }, { ios });

    await page.goto('/login?sample=private-value#private-fragment');
    const notice = page.getByRole('dialog', { name: /Para una mejor experiencia/ });
    await expect(notice).toHaveAccessibleName(`Para una mejor experiencia, abre Mood Log en ${browser}`);
    await expect(page.getByRole('complementary', { name: 'Instalar Mood Log' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    await expect(notice.getByRole('button', { name: 'Copiar enlace' })).toBeFocused();
    await notice.getByRole('button', { name: 'Copiar enlace' }).click();
    const expected = new URL('/login', baseURL!).href;
    if (ios) {
      await expect(notice.getByRole('status')).toContainText('Enlace copiado');
      await expect(page.locator('body')).toHaveAttribute('data-handoff-url', expected);
    } else {
      await expect(notice.getByRole('status')).toContainText('Mantén presionado');
      await expect(notice.getByRole('textbox')).toHaveValue(expected);
    }
    if (ios) await page.keyboard.press('Escape');
    else await notice.getByRole('button', { name: 'Seguir aquí' }).click();
    await expect(notice).toHaveCount(0);
    await page.getByRole('link', { name: 'Crear una cuenta' }).click();
    await expect(notice).toHaveCount(0);
    await page.reload();
    await expect(notice).toHaveCount(0);
    await page.goto('/account-action?mode=resetPassword');
    await expect(notice).toHaveCount(0);
  });

  test(`navegador ${browser} conserva las instrucciones para instalar`, async ({ context, page }) => {
    await context.addInitScript(({ ios }) => {
      Object.defineProperty(navigator, 'userAgent', { value: `Mozilla/5.0 (${ios ? 'iPhone' : 'Android'}) Mobile Safari` });
    }, { ios });
    await page.goto('/');
    await expect(page.getByRole('dialog', { name: /Para una mejor experiencia/ })).toHaveCount(0);
    const notice = page.getByRole('complementary', { name: 'Instalar Mood Log' });
    await notice.getByRole('button', { name: 'Ver cómo agregarla' }).click();
    await expect(notice).toContainText(`Abre Mood Log en ${browser}`);
  });
}

test('Instagram no interrumpe el enlace de recuperación y sí muestra el aviso al abrir el enlace principal', async ({ context, page }) => {
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'iPhone Instagram fixture' });
  });
  const notice = page.getByRole('dialog', { name: /Para una mejor experiencia/ });
  await page.goto('/account-action?mode=resetPassword&oobCode=synthetic');
  await expect(notice).toHaveCount(0);
  await page.goto('/');
  await expect(notice).toBeVisible();
  await expect(notice.getByRole('button', { name: 'Seguir aquí' })).toBeVisible();
});
