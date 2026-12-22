
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.ts';
import { hasRole } from '../src/roles.ts';

const env = {
  DATABASE_URL: 'postgresql://test:test@localhost:5432/hostel_test',
  JWT_SECRET: 'a'.repeat(32),
  WEB_ORIGIN: 'http://localhost:5173',
};

test('config accepts a complete environment', () => {
  assert.equal(loadConfig(env).port, 4000);
});

test('config rejects a short JWT secret', () => {
  assert.throws(() =>
    loadConfig({ ...env, JWT_SECRET: 'short' })
  );
});

test('config rejects an invalid database URL', () => {
  assert.throws(() =>
    loadConfig({ ...env, DATABASE_URL: 'invalid-url' })
  );
});

test('config rejects a non-PostgreSQL database URL', () => {
  assert.throws(() =>
    loadConfig({ ...env, DATABASE_URL: 'https://example.com' })
  );
});

test('config rejects an invalid port', () => {
  assert.throws(() =>
    loadConfig({ ...env, PORT: '70000' })
  );
});

test('config rejects a web origin containing a path', () => {
  assert.throws(() =>
    loadConfig({ ...env, WEB_ORIGIN: 'http://localhost:5173/app' })
  );
});

test('accountant cannot pass an owner-only check', () => {
  assert.equal(hasRole('accountant', ['owner']), false);
});

test('missing role is refused', () => {
  assert.equal(hasRole(undefined, ['owner', 'accountant']), false);
});
