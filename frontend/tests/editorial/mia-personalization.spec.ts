import { expect, test } from '@playwright/test';
import { useEditorialFixture } from './fixture';

test('MIA saluda, administra el recuerdo y ofrece dos permisos independientes', async ({ context, page, baseURL }) => {
  await useEditorialFixture(context, baseURL!);
  await context.route('**/src/components/MiaPersonalization.tsx', async route => {
    const response = await route.fetch();
    const source = await response.text();
    const body = source.replace(/import\s*\{\s*deleteField,\s*doc,\s*onSnapshot,\s*serverTimestamp,\s*updateDoc\s*\}\s*from\s*"[^"]*";?/,
      `const deleteField = () => null, serverTimestamp = () => null, doc = (_, _table, uid) => uid;
      const getKey = id => 'mia-fixture-' + id;
      const onSnapshot = (id, callback) => {
        callback({ metadata: {}, data: () => ({ settings: { miaMemory: localStorage.getItem(getKey(id)) } }) });
        return () => {};
      };
      const updateDoc = async (id, changes) => {
        if (changes['settings.miaMemory'] === null) localStorage.removeItem(getKey(id));
        else localStorage.setItem(getKey(id), changes['settings.miaMemory']);
      };`);
    if (body === source) throw new Error('No se pudo aislar la memoria de Firebase');
    await route.fulfill({ response, body });
  });
  await context.route('**/src/components/FloatingChatBubble.tsx', async route => {
    const response = await route.fetch();
    const source = await response.text();
    const body = source.replace(/import\s*\{\s*auth\s*\}\s*from\s*"[^"]*services\/firebase\.ts[^"]*";?/,
      'const auth = { currentUser: { uid: "fixture-user" } };');
    if (body === source) throw new Error('No se pudo aislar Firebase Auth');
    await route.fulfill({ response, body });
  });
  await context.route('**/src/services/specializedAgents.ts', route => route.fulfill({
    contentType: 'text/javascript',
    body: `export const empatheticCompanionAgent = { chat: async (_, _consent, context) => {
      sessionStorage.setItem('mia-flags', JSON.stringify(context));
      return '¿Qué te serviría hoy? Respuesta ficticia.';
    } }; export const moodAnalyzerAgent = {};`,
  }));
  await page.addInitScript(() => {
    const viewport = Object.assign(new EventTarget(), { height: 812, offsetTop: 0 });
    Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true });
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/statistics');
  await page.getByRole('button', { name: /Abrir chat con MIA/ }).click();
  const chat = page.getByRole('region', { name: 'Chat con MIA' });
  await expect(chat.getByText(/^Hola, Persona\./)).toBeVisible();
  await chat.getByRole('checkbox', { name: /Autorizo enviar/ }).click();
  const composer = chat.getByRole('textbox', { name: 'Mensaje para MIA' });
  await composer.fill('Hola mía, me recuerdas mi nombre?');
  const setKeyboard = (height: number, offsetTop: number) => page.evaluate(({ height, offsetTop }) => {
    const viewport = window.visualViewport!;
    Object.assign(viewport, { height, offsetTop });
    viewport.dispatchEvent(new Event('resize'));
  }, { height, offsetTop });
  await setKeyboard(330, 35);
  const submit = chat.getByRole('button', { name: 'Enviar mensaje a MIA' });
  await expect.poll(async () => {
    const field = await composer.boundingBox();
    const button = await submit.boundingBox();
    return !!(field && button && field.y >= 35 && button.y + button.height <= 366);
  }).toBe(true);
  expect(await composer.evaluate(element => getComputedStyle(element).fontSize)).toBe('16px');
  await expect(composer).toHaveValue('Hola mía, me recuerdas mi nombre?');
  await chat.getByRole('button', { name: 'Enviar mensaje a MIA' }).click();
  await expect(chat.getByText('En tu perfil apareces como Persona.')).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('mia-flags'))).toBeNull();
  await chat.getByRole('button', { name: 'Personalizar MIA' }).click();
  const memory = chat.getByRole('checkbox', { name: /Usar mi recuerdo/ });
  const mood = chat.getByRole('checkbox', { name: /Usar mis registros/ });
  await expect(memory).not.toBeChecked();
  await expect(mood).not.toBeChecked();
  await expect(memory).toBeDisabled();
  await expect(composer).toHaveCount(0);
  const memoryField = chat.getByRole('textbox', { name: 'Mi recuerdo para MIA' });
  await memoryField.fill('Me ayuda caminar.');
  await expect.poll(async () => {
    const field = await memoryField.boundingBox();
    return !!(field && field.y >= 35 && field.y + field.height <= 366);
  }).toBe(true);
  expect(await memoryField.evaluate(element => getComputedStyle(element).fontSize)).toBe('16px');
  await chat.getByRole('button', { name: 'Guardar recuerdo' }).click();
  await expect(chat.getByText('Recuerdo guardado en tu cuenta.')).toBeVisible();
  await memory.check();
  await expect(mood).not.toBeChecked();
  await chat.getByRole('button', { name: 'Cerrar personalización' }).click();
  await setKeyboard(812, 0);
  await expect(composer).toBeVisible();
  await composer.fill('Hola');
  await chat.getByRole('button', { name: 'Enviar mensaje a MIA' }).click();
  await expect(chat.getByText(/Respuesta ficticia/)).toBeVisible();
  expect(JSON.parse((await page.evaluate(() => sessionStorage.getItem('mia-flags'))) ?? 'null')).toEqual({ useMemory: true, useMood: false });

  await page.reload();
  await page.getByRole('button', { name: /Abrir chat con MIA/ }).click();
  await chat.getByRole('button', { name: 'Personalizar MIA' }).click();
  await expect(chat.getByRole('textbox', { name: 'Mi recuerdo para MIA' })).toHaveValue('Me ayuda caminar.');
  await mood.check();
  await chat.getByRole('button', { name: 'Borrar recuerdo' }).click();
  await expect(chat.getByText('Recuerdo eliminado de Mood Log.')).toBeVisible();
  await expect(memory).not.toBeChecked();
  await expect(mood).toBeChecked();
  await chat.getByRole('button', { name: 'Cerrar personalización' }).click();
  await chat.getByRole('button', { name: 'Retirar permiso' }).click();
  await chat.getByRole('button', { name: 'Personalizar MIA' }).click();
  await expect(mood).not.toBeChecked();
});
