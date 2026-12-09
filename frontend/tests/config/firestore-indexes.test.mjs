import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const indexesPath = new URL('../../../firebase/firestore.indexes.json', import.meta.url);
const config = JSON.parse(await readFile(indexesPath, 'utf8'));
const vercelConfigPath = new URL('../../vercel.json', import.meta.url);
const vercelConfig = JSON.parse(await readFile(vercelConfigPath, 'utf8'));
const indexHtmlPath = new URL('../../index.html', import.meta.url);
const indexHtml = await readFile(indexHtmlPath, 'utf8');

test('Firestore composite indexes do not repeat field paths', () => {
  for (const index of config.indexes) {
    const fieldPaths = index.fields.map(({ fieldPath }) => fieldPath);
    assert.equal(
      new Set(fieldPaths).size,
      fieldPaths.length,
      `${index.collectionGroup} has duplicate field paths: ${fieldPaths.join(', ')}`,
    );
  }
});

test('Firestore composite indexes do not define duplicate index shapes', () => {
  const shapes = config.indexes.map((index) => JSON.stringify({
    collectionGroup: index.collectionGroup,
    queryScope: index.queryScope,
    fields: index.fields,
  }));

  assert.equal(new Set(shapes).size, shapes.length, 'Firestore index configuration repeats an index');
});

const appHeaderSource = '/:path((?!__/auth/|__/auth$).*)';

test('Vercel config applies security headers to app routes', () => {
  const globalHeaders = vercelConfig.headers.find(({ source }) => source === appHeaderSource)?.headers ?? [];
  const headers = new Map(globalHeaders.map(({ key, value }) => [key.toLowerCase(), value]));

  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.equal(headers.get('x-frame-options'), 'DENY');
  assert.equal(headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(headers.get('permissions-policy'), 'camera=(), geolocation=(), microphone=()');
  assert.match(headers.get('strict-transport-security') ?? '', /^max-age=31536000$/);
  assert.ok(headers.has('content-security-policy-report-only'));
  const enforcedCsp = (headers.get('content-security-policy') ?? '')
    .split(';').map((directive) => directive.trim()).filter(Boolean).sort();
  assert.deepEqual(enforcedCsp, ["base-uri 'self'", "frame-ancestors 'none'", "object-src 'none'"]);
});

test('Vercel installs exactly the dependency tree recorded in the lockfile', () => {
  assert.equal(vercelConfig.installCommand, 'npm ci');
});

test('HTML does not request a nonexistent hand-authored PWA manifest', () => {
  assert.equal(indexHtml.includes('href=\"/manifest.json\"'), false);
});

test('report-only CSP allows required Firebase, Google sign-in, and app resources without removed hosts', () => {
  const globalHeaders = vercelConfig.headers.find(({ source }) => source === appHeaderSource)?.headers ?? [];
  const policy = globalHeaders.find(
    ({ key }) => key.toLowerCase() === 'content-security-policy-report-only',
  )?.value ?? '';

  for (const directive of [
    "default-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    'https://*.googleapis.com',
    'https://*.firebaseapp.com',
    'https://accounts.google.com',
    "worker-src 'self' blob:",
  ]) {
    assert.ok(policy.includes(directive), `CSP is missing ${directive}`);
  }
  assert.equal(policy.includes('https://i.postimg.cc'), false);
});

test('only the exact Firebase helper prefix is rewritten and frameable by the same origin', () => {
  const [proxy] = vercelConfig.rewrites;
  assert.equal(proxy.source, '/__/auth/:path*');
  assert.equal(proxy.destination, 'https://mood-log-app-01.firebaseapp.com/__/auth/:path*');
  const headerRule = new RegExp('^/' + appHeaderSource.slice('/:path('.length, -1) + '$');
  for (const route of ['/', '/login', '/register', '/api/ai', '/__/auth-other']) assert.match(route, headerRule);
  for (const route of ['/__/auth', '/__/auth/iframe', '/__/auth/handler']) assert.doesNotMatch(route, headerRule);
  const helper = new Map(vercelConfig.headers.find(({ source }) => source === proxy.source)?.headers
    .map(({ key, value }) => [key, value]) ?? []);
  assert.equal(helper.get('X-Frame-Options'), 'SAMEORIGIN');
  assert.match(helper.get('Content-Security-Policy'), /frame-ancestors 'self'/);
  assert.equal(helper.get('Cache-Control'), 'no-store');
});
