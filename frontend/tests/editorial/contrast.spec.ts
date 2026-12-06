import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { useEditorialFixture } from './fixture';

async function measureContrast(area: Locator) {
  return area.evaluate(root => {
    type Color = [number, number, number, number];
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    const rgb = (css: string): Color => {
      const m = css.match(/^rgba?\(([^)]+)\)$/);
      if (!m) {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = '#010203';
        context.fillStyle = css;
        if (context.fillStyle === '#010203') throw Error('Could not read computed color: ' + css);
        context.fillRect(0, 0, 1, 1);
        const [r, g, b, alpha] = context.getImageData(0, 0, 1, 1).data;
        return [r / 255, g / 255, b / 255, alpha / 255];
      }
      const [r, g, b, alpha = 1] = m[1].split(/[,\s/]+/).map(Number);
      return [r / 255, g / 255, b / 255, alpha];
    };
    const over = (front: Color, back: Color): Color => [
      front[0] * front[3] + back[0] * (1 - front[3]),
      front[1] * front[3] + back[1] * (1 - front[3]),
      front[2] * front[3] + back[2] * (1 - front[3]),
      1,
    ];
    const luminance = ([r, g, b]: Color) => [r, g, b]
      .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
      .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (front: Color, back: Color) => {
      const a = luminance(over(front, back));
      const b = luminance(back);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    };
    const background = (node: Element) => {
      const layers: Color[] = [];
      for (let item: Element | null = node; item; item = item.parentElement) {
        const style = getComputedStyle(item);
        if (style.backgroundImage !== 'none') throw Error('Unexpected image or gradient behind measured text');
        const c = rgb(style.backgroundColor);
        layers.push(c);
        if (c[3] === 1) break;
      }
      return layers.reduceRight((back, front) => over(front, back), [1, 1, 1, 1] as Color);
    };
    const results: { label: string; contrast: number; minimum: number }[] = [];
    for (const item of [root, ...root.querySelectorAll('*')]) {
      if (!item.getClientRects().length || getComputedStyle(item).visibility !== 'visible' || item.closest('[aria-hidden=true]')) continue;
      for (const node of item.childNodes) {
        const label = node.nodeType === Node.TEXT_NODE ? node.textContent?.trim() : null;
        if (!label || !/[\p{L}\p{N}]/u.test(label)) continue;
        results.push({ label, contrast: ratio(rgb(getComputedStyle(item).color), background(item)), minimum: 4.5 });
      }
    }
    for (const svg of root.querySelectorAll('button:not(:disabled) svg, a svg, .editorial-mood-symbol')) {
      if (!svg.getClientRects().length) continue;
      const control = svg.closest('button, a') ?? svg;
      const label = control.getAttribute('aria-label') ?? control.textContent?.trim() ?? 'Icono';
      results.push({ label, contrast: ratio(rgb(getComputedStyle(svg).color), background(svg)), minimum: 3 });
    }
    for (const field of root.querySelectorAll('input:not(:disabled):not([type=checkbox]):not([type=range]), textarea:not(:disabled), select:not(:disabled)')) {
      if (!field.getClientRects().length) continue;
      const style = getComputedStyle(field);
      if (parseFloat(style.borderTopWidth) > 0 && field.parentElement) {
        results.push({ label: 'Borde de campo', contrast: ratio(rgb(style.borderTopColor), background(field.parentElement)), minimum: 3 });
      }
      if (field.getAttribute('placeholder')) {
        results.push({ label: 'Texto de ejemplo del campo', contrast: ratio(rgb(getComputedStyle(field, '::placeholder').color), background(field)), minimum: 4.5 });
      }
    }
    return results;
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  for (const width of [375, 390, 1440]) {
    test(`contraste editorial ${colorScheme} a ${width} px`, async ({ context, page, baseURL }, info) => {
      await useEditorialFixture(context, baseURL!);
      await page.setViewportSize({ width, height: 812 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });

      const metrics: Record<string, Awaited<ReturnType<typeof measureContrast>>> = {};
      const report = async (name: string, locator: Locator) => {
        await expect(locator).toBeVisible();
        metrics[name] = await measureContrast(locator);
        expect(metrics[name].length, name).toBeGreaterThan(0);
        for (const row of metrics[name]) {
          expect.soft(row.contrast, `${name} · ${row.label}`).toBeGreaterThanOrEqual(row.minimum);
        }
      };
      const snap = async (name: string, locator: Locator) => {
        await locator.evaluate(element => element.scrollIntoView({ block: 'center' }));
        await locator.screenshot({ path: info.outputPath(`${name}.png`) });
      };
      const fit = () => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

      await page.goto('/journal');
      const analysis = page.getByRole('region', { name: 'Análisis de IA', exact: true });
      await report('análisis persistido', analysis);
      await expect(analysis).toContainText('Positivo');
      await expect(analysis).toContainText('Pudiste reservar tiempo para ti.');
      await page.reload();
      await expect(analysis).toContainText('La entrada describe una pausa tranquila.');
      await fit();
      await snap('diario', analysis);

      await page.goto('/dashboard');
      const launch = page.getByRole('button', { name: /Abrir chat con MIA/ });
      await report('acceso a MIA', launch);
      expect(await launch.evaluate(button => getComputedStyle(button).backgroundImage)).toBe('none');
      if (width < 768) {
        const nav = page.getByRole('navigation', { name: 'Navegación principal' });
        await report('navegación', nav);
        const [navBox, buttonBox, lastTab] = await Promise.all([nav.boundingBox(), launch.boundingBox(), nav.getByRole('link', { name: 'Perfil' }).boundingBox()]);
        expect(buttonBox!.y).toBeGreaterThanOrEqual(navBox!.y);
        expect(buttonBox!.y + buttonBox!.height).toBeLessThanOrEqual(navBox!.y + navBox!.height);
        expect(buttonBox!.x).toBeGreaterThanOrEqual(lastTab!.x + lastTab!.width - 1);
        expect(buttonBox!.height).toBeGreaterThanOrEqual(44);
        await launch.click();
        const chat = page.getByRole('region', { name: 'Chat con MIA' });
        await report('panel de MIA', chat);
        await chat.getByRole('button', { name: 'Minimizar chat' }).click();
        await expect(chat.getByRole('button', { name: 'Expandir chat' })).toBeVisible();
        await expect.poll(async () => {
          const [minimized, endTab] = await Promise.all([chat.boundingBox(), nav.getByRole('link', { name: 'Perfil' }).boundingBox()]);
          return minimized!.y >= navBox!.y && minimized!.x >= endTab!.x + endTab!.width - 1;
        }).toBe(true);
        await chat.getByRole('button', { name: 'Cerrar chat' }).click();
      }
      await page.getByRole('button', { name: 'Ver todos', exact: true }).click();
      const cards = page.locator('.editorial-mood-record');
      await expect(cards).toHaveCount(10);
      for (let index = 0; index < 10; index++) {
        const card = cards.nth(index);
        await report(`registro ${index + 1}`, card);
        expect(await card.getByRole('button', { name: 'Editar estado de ánimo' }).evaluate(e => e.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      }
      const scoreSeven = cards.filter({ has: page.locator('.editorial-mood-value', { hasText: /^7\/10$/ }) });
      await snap('animo-7', scoreSeven);
      await page.screenshot({ path: info.outputPath('inicio.png') });
      await report('enlace Ver más', page.locator('.diary-preview a').first());
      await fit();

      await page.goto('/statistics');
      await expect(page.locator('.diary-trends')).toBeVisible();
      await report('métricas y tendencia', page.locator('.diary-summary'));
      await fit();

      await page.goto('/mood-flow');
      await report('selector de ánimo', page.locator('.diary-flow'));
      await fit();

      await page.goto('/profile');
      await report('perfil', page.locator('.private-profile'));
      await page.getByRole('button', { name: 'Editar nombre' }).click();
      await page.getByRole('textbox', { name: 'Nombre o apodo' }).fill('Otro nombre');
      await report('edición de perfil', page.locator('.private-profile'));
      await fit();

      await page.goto('/settings');
      const settings = page.locator('.diary-settings');
      await expect(settings).toBeVisible();
      await expect(settings.getByText('Apariencia', { exact: true })).toBeVisible();
      await report('ajustes', settings);
      await fit();

      await page.goto('/login');
      await expect(page.locator('form')).toBeVisible();
      await report('formulario de acceso', page.locator('form'));
      await fit();
      const path = info.outputPath('contraste.json');
      await writeFile(path, JSON.stringify(metrics, null, 2));
      await info.attach('contraste-computado', { contentType: 'application/json', path });
    });
  }
}
