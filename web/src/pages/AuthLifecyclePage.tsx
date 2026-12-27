import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api';
import { useSession } from '../session';
import { ErrorNote } from '../ui';

export default function AuthLifecyclePage({ mode }: { mode: 'forgot' | 'reset' | 'verify' }) {
  const { session } = useSession();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [token, setToken] = useState(params.get('token') ?? '');
  const [password, setPassword] = useState('');

  const forgot = useMutation({
    mutationFn: () =>
      api<{ ok: true; token?: string }>('POST', '/api/auth/password-reset/request', { email }),
  });

  const reset = useMutation({
    mutationFn: () =>
      api<{ reset: true }>('POST', '/api/auth/password-reset/confirm', { token, password }),
  });

  const reqVerify = useMutation({
    mutationFn: () => api<{ ok: true; token?: string }>('POST', '/api/auth/verify-email/request'),
  });

  const confirmVerify = useMutation({
    mutationFn: (tok: string) =>
      api<{ verified: true }>('POST', '/api/auth/verify-email/confirm', { token: tok }),
  });

  return (
    <div className="login" style={{ margin: '0 auto' }}>
      <Link className="back inline-icon" to={session ? '/' : '/login'}>
        <ArrowLeft size={16} aria-hidden="true" />
        <span>Back</span>
      </Link>

      <div className="card">
        {mode === 'forgot' && (
          <>
            <h1 style={{ marginTop: 0 }}>Forgot password</h1>
            {forgot.isSuccess ? (
              <div className="stack-md">
                <p>If an account exists for {email}, a reset link has been prepared.</p>
                {forgot.data.token && (
                  <Link
                    className="btn btn-primary"
                    to={`/reset-password?token=${forgot.data.token}`}
                  >
                    Continue to reset password
                  </Link>
                )}
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  forgot.mutate();
                }}
              >
                <label>
                  Account email
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </label>
                {forgot.error && <ErrorNote error={forgot.error} />}
                <button type="submit" className="btn btn-primary" disabled={forgot.isPending}>
                  {forgot.isPending ? 'Sending…' : 'Send reset instructions'}
                </button>
              </form>
            )}
          </>
        )}

        {mode === 'reset' && (
          <>
            <h1 style={{ marginTop: 0 }}>Reset password</h1>
            {reset.isSuccess ? (
              <div className="stack-md">
                <p className="inline-icon">
                  <CheckCircle2 size={20} style={{ color: 'var(--success)' }} aria-hidden="true" />
                  <span>Password updated.</span>
                </p>
                <Link className="btn btn-primary" to="/login">
                  Sign in with new password
                </Link>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  reset.mutate();
                }}
              >
                <label>
                  Reset token
                  <input value={token} onChange={(e) => setToken(e.target.value)} required />
                </label>
                <label>
                  New password (at least 8 characters)
                  <input
                    type="password"
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </label>
                {reset.error && <ErrorNote error={reset.error} />}
                <button type="submit" className="btn btn-primary" disabled={reset.isPending}>
                  {reset.isPending ? 'Updating…' : 'Update password'}
                </button>
              </form>
            )}
          </>
        )}

        {mode === 'verify' && (
          <>
            <h1 style={{ marginTop: 0 }}>Verify email</h1>
            {confirmVerify.isSuccess ? (
              <div className="stack-md">
                <p className="inline-icon">
                  <CheckCircle2 size={20} style={{ color: 'var(--success)' }} aria-hidden="true" />
                  <span>Your email is verified.</span>
                </p>
                <Link className="btn btn-primary" to="/">
                  Continue
                </Link>
              </div>
            ) : (
              <div className="stack-md">
                {session && (
                  <button
                    type="button"
                    className="quiet"
                    disabled={reqVerify.isPending}
                    onClick={() => reqVerify.mutate()}
                  >
                    {reqVerify.isPending ? 'Requesting…' : 'Send verification token'}
                  </button>
                )}
                {reqVerify.data?.token && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => confirmVerify.mutate(reqVerify.data.token!)}
                  >
                    Verify now
                  </button>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    confirmVerify.mutate(token);
                  }}
                >
                  <label>
                    Verification token
                    <input value={token} onChange={(e) => setToken(e.target.value)} required />
                  </label>
                  {confirmVerify.error && <ErrorNote error={confirmVerify.error} />}
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={confirmVerify.isPending}
                  >
                    {confirmVerify.isPending ? 'Verifying…' : 'Confirm verification'}
                  </button>
                </form>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
