import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';
import { sign, verifySignature } from '../../src/modules/payments/signature.js';
import { hashPassword, verifyPassword } from '../../src/modules/auth/passwords.js';
import { haversineKm, offsetKm } from '../../src/platform/geo.js';

describe('webhook signature', () => {
  const body = Buffer.from('{"id":"1"}');
  const header = sign('secret-1', 1000, body);
  const verify = (h: string | undefined, b = body, now = 1000) =>
    verifySignature(h, b, 'secret-1', 300, now);

  it('accepts a valid signature inside the window', () => {
    expect(verify(header)).toBe('valid');
    expect(verify(header, body, 1300)).toBe('valid');
    expect(verify(header, body, 700)).toBe('valid');
  });
  it('rejects stale, future, tampered, forged and malformed ones', () => {
    expect(verify(header, body, 1301)).toBe('stale');
    expect(verify(header, body, 699)).toBe('stale');
    expect(verify(header, Buffer.from('{"id": "1"}'))).toBe('mismatch');
    expect(verify(sign('secret-2', 1000, body))).toBe('mismatch');
    expect(verify(header.replace('t=1000', 't=1001'))).toBe('mismatch');
    for (const bad of [
      undefined,
      '',
      't=1000',
      'v1=abc',
      't=x,v1=00',
      `t=1000,v1=${'z'.repeat(64)}`,
    ])
      expect(verify(bad)).toBe('malformed');
  });
});

describe('passwords', () => {
  it('verifies only the right password and salts every hash', async () => {
    const [a, b] = await Promise.all([
      hashPassword('correct horse'),
      hashPassword('correct horse'),
    ]);
    expect(a).not.toBe(b);
    expect(await verifyPassword('correct horse', a)).toBe(true);
    expect(await verifyPassword('wrong horse', a)).toBe(false);
  });
});

describe('config', () => {
  it('refuses development secrets in production', () => {
    expect(() => loadConfig({ APP_ENV: 'production' })).toThrow(/JWT_SECRET/);
  });
  it('treats empty variables as unset', () => {
    expect(loadConfig({ PORT: '', EVAL_HOOKS_ENABLED: '' })).toMatchObject({
      PORT: 3000,
      EVAL_HOOKS_ENABLED: false,
    });
  });
});

describe('geo', () => {
  it('measures distance and is consistent with offsetKm', () => {
    const a = { lat: 12.9716, lng: 77.5946 };
    expect(haversineKm(a, a)).toBe(0);
    for (const bearing of [0, 90, 215])
      expect(haversineKm(a, offsetKm(a, 5, bearing))).toBeCloseTo(5, 1);
  });
});
