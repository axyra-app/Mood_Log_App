import assert from 'node:assert/strict';
import test from 'node:test';
import { getProtectedRouteDecision } from '../src/utils/protectedRouteDecision.ts';

const baseInput = {
  loading: false,
  isAuthenticated: true,
  adultEligible: true,
  acceptanceState: 'current',
};

test('protected route checks authentication, age and acceptance without requiring a public profile', () => {
  assert.equal(getProtectedRouteDecision({ ...baseInput, loading: true }), 'loading');
  assert.equal(getProtectedRouteDecision({ ...baseInput, isAuthenticated: false }), 'login');
  assert.equal(getProtectedRouteDecision({ ...baseInput, adultEligible: false }), 'age-confirmation');
  assert.equal(getProtectedRouteDecision({ ...baseInput, acceptanceState: 'checking' }), 'checking-acceptance');
  assert.equal(getProtectedRouteDecision({ ...baseInput, acceptanceState: 'required' }), 'legal-acceptance');
  assert.equal(getProtectedRouteDecision({ ...baseInput, acceptanceState: 'error' }), 'acceptance-error');
  assert.equal(getProtectedRouteDecision(baseInput), 'allowed');
});
