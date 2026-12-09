import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldUseIosGoogleRedirect, markGoogleRedirect, consumeGoogleRedirect } from '../../src/utils/googleRedirect.ts';

const ios = {
  enabled: 'true', hostname: 'mood-log-app-main.vercel.app', protocol: 'https:', projectId: 'mood-log-app-01',
  userAgent: 'Mozilla/5.0 (iPhone)', platform: 'iPhone', maxTouchPoints: 5, standalone: true,
};
test('redirect is restricted to production standalone iOS and requires an explicit flag', () => {
  assert.equal(shouldUseIosGoogleRedirect(ios), true);
  for (const override of [
    { enabled: undefined }, { standalone: false }, { userAgent: 'Android', platform: 'Linux' },
    { hostname: 'preview.vercel.app' }, { protocol: 'http:' }, { projectId: 'fixture' },
  ]) assert.equal(shouldUseIosGoogleRedirect({ ...ios, ...override }), false);
});

test('the return marker is single-use and expires', () => {
  const entries = new Map();
  const storage = { setItem: (key, value) => entries.set(key, value),
    getItem: (key) => entries.get(key), removeItem: (key) => entries.delete(key) };
  assert.equal(consumeGoogleRedirect(storage), false);
  markGoogleRedirect(storage);
  assert.equal(consumeGoogleRedirect(storage), true);
  assert.equal(consumeGoogleRedirect(storage), false);
  markGoogleRedirect(storage);
  for (const key of entries.keys()) entries.set(key, String(Date.now() - 16 * 60_000));
  assert.equal(consumeGoogleRedirect(storage), false);
});
