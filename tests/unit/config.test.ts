import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';

const validProd = {
  APP_ENV: 'production',
  JWT_SECRET: 'a-very-long-and-secure-production-jwt-secret-0123456789',
  PAYMENT_WEBHOOK_SECRET: 'whsec_prod_secret_987654321',
  EVAL_HOOKS_ENABLED: 'false',
  SEED_DEMO_DATA: 'false',
  ORDER_ALLOW_CLIENT_PRICES: 'false',
  PAYMENT_PROVIDER: 'none',
};

describe('production config guards', () => {
  it('accepts a valid production config', () => {
    expect(loadConfig(validProd).APP_ENV).toBe('production');
  });

  it.each([
    ['JWT_SECRET', { JWT_SECRET: '' }, /JWT_SECRET/],
    [
      'PAYMENT_WEBHOOK_SECRET',
      { PAYMENT_WEBHOOK_SECRET: 'whsec_aiopen_r2_test' },
      /PAYMENT_WEBHOOK_SECRET/,
    ],
    ['EVAL_HOOKS_ENABLED', { EVAL_HOOKS_ENABLED: 'true' }, /EVAL_HOOKS_ENABLED/],
    ['SEED_DEMO_DATA', { SEED_DEMO_DATA: 'true' }, /SEED_DEMO_DATA/],
    [
      'ORDER_ALLOW_CLIENT_PRICES',
      { ORDER_ALLOW_CLIENT_PRICES: 'true' },
      /ORDER_ALLOW_CLIENT_PRICES/,
    ],
    ['PAYMENT_PROVIDER=mock', { PAYMENT_PROVIDER: 'mock' }, /PAYMENT_PROVIDER/],
  ])('refuses to start in production when %s is unsafe', (_label, override, pattern) => {
    expect(() => loadConfig({ ...validProd, ...override })).toThrow(pattern);
  });
});
