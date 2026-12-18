import test from 'node:test';
import assert from 'node:assert/strict';
import { inactivityLimitMs, isInactive, ADMIN_CASHIER_INACTIVITY_MS } from '../src/lib/auth/session-policy.ts';

test('ningún rol tiene cierre automático por inactividad (decisión operativa 3-A)', () => {
  assert.equal(ADMIN_CASHIER_INACTIVITY_MS, null);
  for (const role of ['admin', 'superadmin', 'cashier', 'trainer', 'member', null, undefined]) {
    assert.equal(inactivityLimitMs(role), null, String(role));
  }
  assert.equal(isInactive(0, 10 ** 12, null), false);
});

test('isInactive sigue respetando un límite numérico explícito si se provee', () => {
  const limit = 15 * 60 * 1000;
  assert.equal(isInactive(1000, 1000 + limit - 1, limit), false);
  assert.equal(isInactive(1000, 1000 + limit, limit), true);
});
