import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { expect, test } from '@playwright/test';

test('el worker registrado usa texto genérico y abre el registro con eventos simulados', async ({ context, page }) => {
  const script = await readFile(new URL('../../public/push-events.js', import.meta.url), 'utf8');
  const harness = `
    self.addEventListener('message', event => {
      const reply = event.ports[0];
      self.registration.showNotification = async (title, options) => reply.postMessage({ title, ...options });
      self.clients.openWindow = async path => reply.postMessage(path);
      const simulated = new Event(event.data);
      simulated.waitUntil = pending => event.waitUntil(pending);
      simulated.data = { text: () => 'texto ficticio que el worker debe ignorar' };
      simulated.notification = { close() {} };
      self.dispatchEvent(simulated);
    });
  `;
  const server = createServer((request, response) => {
    if (request.url === '/sw.js') {
      response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(script + harness);
    } else {
      response.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>Mood Log · prueba local</title>');
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Could not start local worker harness');
    const origin = `http://127.0.0.1:${address.port}`;
    await context.route('**/*', route =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.goto(origin);
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
    });
    const send = (action: string) => page.evaluate(async (action) => {
      const worker = (await navigator.serviceWorker.ready).active!;
      return await new Promise(resolve => {
        const channel = new MessageChannel();
        channel.port1.onmessage = event => resolve(event.data);
        worker.postMessage(action, [channel.port2]);
      });
    }, action);
    expect(await send('push')).toMatchObject({
      title: 'Mood Log',
      body: '¿Cómo va tu día? Tómate un momento para registrar cómo te sientes.',
      tag: 'mood-log-daily',
    });
    expect(await send('notificationclick')).toBe('/mood-flow');
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
