import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startHarness, type Harness } from '../helpers/harness.js';

let h: Harness;

beforeAll(async () => {
  h = await startHarness();
});
afterAll(() => h.stop());

describe('auth lifecycle (refresh, logout, email verification, password reset)', () => {
  it('rotates refresh tokens, revokes on logout/reset, and verifies email', async () => {
    const reg = await h.call<{
      token: string;
      refresh_token: string;
      user: { id: string; email_verified: boolean };
    }>('POST', '/api/auth/register', {
      body: { name: 'Alice', email: 'alice@example.com', password: 'password123' },
    });
    expect(reg.status).toBe(201);
    expect(reg.body.refresh_token).toBeTruthy();
    expect(reg.body.user.email_verified).toBe(false);
    expect(reg.headers.get('x-content-type-options')).toBe('nosniff');
    expect(reg.headers.get('x-frame-options')).toBe('DENY');

    // Refresh rotates token; replaying old token fails with 401
    const ref1 = await h.call<{ token: string; refresh_token: string }>(
      'POST',
      '/api/auth/refresh',
      {
        body: { refresh_token: reg.body.refresh_token },
      },
    );
    expect(ref1.status).toBe(200);
    expect(ref1.body.refresh_token).not.toBe(reg.body.refresh_token);

    const replay = await h.call('POST', '/api/auth/refresh', {
      body: { refresh_token: reg.body.refresh_token },
    });
    expect(replay.status).toBe(401);

    // Email verification
    const reqVerify = await h.call<{ ok: true; token: string }>(
      'POST',
      '/api/auth/verify-email/request',
      { token: ref1.body.token },
    );
    expect(reqVerify.status).toBe(200);

    const confirmVerify = await h.call<{ verified: true }>(
      'POST',
      '/api/auth/verify-email/confirm',
      { body: { token: reqVerify.body.token } },
    );
    expect(confirmVerify.status).toBe(200);

    const me = await h.call<{ email_verified: boolean }>('GET', '/api/auth/me', {
      token: ref1.body.token,
    });
    expect(me.body.email_verified).toBe(true);

    // Password reset revokes active refresh tokens and updates password
    const reqReset = await h.call<{ ok: true; token: string }>(
      'POST',
      '/api/auth/password-reset/request',
      { body: { email: 'alice@example.com' } },
    );
    expect(reqReset.status).toBe(200);

    const confirmReset = await h.call<{ reset: true }>('POST', '/api/auth/password-reset/confirm', {
      body: { token: reqReset.body.token, password: 'new-password-456' },
    });
    expect(confirmReset.status).toBe(200);

    // Old refresh token is now revoked
    const afterReset = await h.call('POST', '/api/auth/refresh', {
      body: { refresh_token: ref1.body.refresh_token },
    });
    expect(afterReset.status).toBe(401);

    // Can log in with new password and log out
    const loginNew = await h.call<{ token: string; refresh_token: string }>(
      'POST',
      '/api/auth/login',
      { body: { email: 'alice@example.com', password: 'new-password-456' } },
    );
    expect(loginNew.status).toBe(200);

    const logout = await h.call<{ revoked: boolean }>('POST', '/api/auth/logout', {
      body: { refresh_token: loginNew.body.refresh_token },
    });
    expect(logout.status).toBe(200);
    expect(logout.body.revoked).toBe(true);
  });
});
