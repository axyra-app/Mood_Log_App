import { expect, test } from '@playwright/test';
import { useEditorialFixture } from './fixture';

for (const width of [320, 1440]) {
  test(`diario: filtros combinables y navegación por teclado a ${width}px`, async ({ page, context, baseURL }) => {
    await useEditorialFixture(context, baseURL!);
    await context.addInitScript(() => {
      const entry = (id: string, title: string, content: string, tags: string[], date: Date) =>
        ({ id, title, content, tags, date, activities: [], emotions: [] });
      localStorage.setItem('editorial-journal-fixture', JSON.stringify([
        entry('a', 'Café de la mañana', 'Una pausa', ['Ánimo'], new Date(2026, 11, 6, 12)),
        entry('b', 'Caminar', 'Un día al aire libre', ['Rutina'], new Date(2026, 11, 7, 12)),
      ]));
    });
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/journal');
    const scope = page.getByRole('region', { name: 'Buscar y filtrar entradas' });
    const search = scope.getByRole('searchbox', { name: 'Buscar entradas' });
    await expect(page.getByRole('heading', { name: 'Café de la mañana' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Caminar' })).toBeVisible();
    await search.fill('CAFE');
    await expect(scope.getByRole('status')).toHaveText('1 entrada encontrada');
    await expect(page.getByRole('heading', { name: 'Caminar' })).toHaveCount(0);
    await search.press('Tab');
    const date = scope.getByLabel('Fecha', { exact: true });
    await expect(date).toBeFocused();
    await date.fill('2026-12-07');
    await expect(page.getByRole('heading', { name: 'No se encontraron entradas' })).toBeVisible();
    const tag = scope.getByRole('combobox', { name: 'Etiqueta' });
    await scope.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(date).toHaveValue('');
    await tag.selectOption('Rutina');
    await expect(scope.getByRole('status')).toHaveText('1 entrada encontrada');
    await expect(page.getByRole('heading', { name: 'Caminar' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Café de la mañana' })).toHaveCount(0);
    if (width === 320) await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    const fits = () => scope.evaluate(element => element.scrollWidth <= element.clientWidth
      && [...element.querySelectorAll('input,select,button')].every(control => {
        const box = control.getBoundingClientRect();
        const area = element.getBoundingClientRect();
        return box.left >= area.left - 1 && box.right <= area.right + 1 && box.height >= 44;
      }));
    expect(await fits()).toBe(true);
    await page.getByRole('button', { name: /modo oscuro/i }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    expect(await fits()).toBe(true);
  });
}
