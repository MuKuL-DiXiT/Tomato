import { useMutation } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, CheckCircle2, Eye, EyeOff, MailCheck } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api';
import { useSession } from '../session';
import { Button, Card, ErrorState, Input } from '../ui';
import { AuthLayout } from './AuthLayout';

export default function AuthLifecyclePage({ mode }: { mode: 'forgot' | 'reset' | 'verify' }) {
  const { session } = useSession();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [token, setToken] = useState(params.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);

  const forgot = useMutation({
    mutationFn: () =>
      api<{ ok: true; token?: string }>('POST', '/api/auth/password-reset/request', {
        email: email.trim(),
      }),
  });

  const reset = useMutation({
    mutationFn: () =>
      api<{ reset: true }>('POST', '/api/auth/password-reset/confirm', {
        token: token.trim(),
        password,
      }),
  });

  const reqVerify = useMutation({
    mutationFn: () => api<{ ok: true; token?: string }>('POST', '/api/auth/verify-email/request'),
  });

  const confirmVerify = useMutation({
    mutationFn: (tok: string) =>
      api<{ verified: true }>('POST', '/api/auth/verify-email/confirm', { token: tok.trim() }),
  });

  const passwordToggle = (
    <button
      type="button"
      className="quiet icon-btn pw-toggle"
      aria-label={showPw ? 'Hide password' : 'Show password'}
      onClick={() => setShowPw((v) => !v)}
    >
      {showPw ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
    </button>
  );

  const isInvalidOrExpired = (err: Error | null) =>
    Boolean(err && /invalid|expired|token/i.test(err.message));

  return (
    <AuthLayout eyebrow="Account security">
      <div className="stack-md">
        <Link className="back" to={session ? '/' : '/login'}>
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Back to {session ? 'home' : 'sign in'}</span>
        </Link>

        {mode === 'forgot' && (
          <Card className="stack-md">
            <h1 style={{ margin: 0 }}>Forgot password</h1>
            {forgot.isSuccess ? (
              <div className="stack-md">
                <div className="inline-icon" style={{ color: 'var(--success)' }}>
                  <MailCheck size={20} aria-hidden="true" />
                  <strong>Check your inbox</strong>
                </div>
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                  If an account exists for that email address, reset instructions have been
                  prepared.
                </p>
                {forgot.data.token ? (
                  <Link
                    className="ds-btn ds-btn-primary"
                    to={`/reset-password?token=${forgot.data.token}`}
                  >
                    Continue to reset password
                  </Link>
                ) : (
                  <Link className="ds-btn ds-btn-secondary" to="/login">
                    Return to sign in
                  </Link>
                )}
              </div>
            ) : (
              <form
                className="stack-md"
                onSubmit={(e) => {
                  e.preventDefault();
                  forgot.mutate();
                }}
              >
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                  Enter your account email and we will prepare a password reset link.
                </p>
                <Input
                  label="Account email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                {forgot.error && <ErrorState error={forgot.error} />}
                <Button type="submit" loading={forgot.isPending}>
                  {forgot.isPending ? 'Sending…' : 'Send reset instructions'}
                </Button>
              </form>
            )}
          </Card>
        )}

        {mode === 'reset' && (
          <Card className="stack-md">
            <h1 style={{ margin: 0 }}>Reset password</h1>
            {reset.isSuccess ? (
              <div className="stack-md">
                <div className="inline-icon" style={{ color: 'var(--success)' }}>
                  <CheckCircle2 size={20} aria-hidden="true" />
                  <strong>Password updated</strong>
                </div>
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                  You can now sign in with your new password.
                </p>
                <Link className="ds-btn ds-btn-primary" to="/login">
                  Sign in with new password
                </Link>
              </div>
            ) : isInvalidOrExpired(reset.error) ? (
              <div className="stack-md">
                <div className="inline-icon" style={{ color: 'var(--danger)' }}>
                  <AlertTriangle size={20} aria-hidden="true" />
                  <strong>Reset link is invalid or expired</strong>
                </div>
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                  {reset.error?.message}. Request a fresh reset link to continue.
                </p>
                <Link className="ds-btn ds-btn-primary" to="/forgot-password">
                  Request a new reset link
                </Link>
              </div>
            ) : (
              <form
                className="stack-md"
                onSubmit={(e) => {
                  e.preventDefault();
                  reset.mutate();
                }}
              >
                <Input
                  label="Reset token"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  required
                />
                <Input
                  label="New password (at least 8 characters)"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  value={password}
                  rightAdornment={passwordToggle}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                {reset.error && <ErrorState error={reset.error} />}
                <Button type="submit" loading={reset.isPending}>
                  {reset.isPending ? 'Updating…' : 'Update password'}
                </Button>
              </form>
            )}
          </Card>
        )}

        {mode === 'verify' && (
          <Card className="stack-md">
            <h1 style={{ margin: 0 }}>Verify email</h1>
            {confirmVerify.isSuccess ? (
              <div className="stack-md">
                <div className="inline-icon" style={{ color: 'var(--success)' }}>
                  <CheckCircle2 size={20} aria-hidden="true" />
                  <strong>Your email is verified</strong>
                </div>
                <Link className="ds-btn ds-btn-primary" to="/">
                  Continue to Tomato
                </Link>
              </div>
            ) : isInvalidOrExpired(confirmVerify.error) ? (
              <div className="stack-md">
                <div className="inline-icon" style={{ color: 'var(--danger)' }}>
                  <AlertTriangle size={20} aria-hidden="true" />
                  <strong>Verification link invalid or expired</strong>
                </div>
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                  {confirmVerify.error?.message}
                </p>
                {session ? (
                  <Button
                    variant="primary"
                    loading={reqVerify.isPending}
                    onClick={() => {
                      confirmVerify.reset();
                      reqVerify.mutate();
                    }}
                  >
                    Request new verification token
                  </Button>
                ) : (
                  <Link className="ds-btn ds-btn-primary" to="/login">
                    Sign in to request a new link
                  </Link>
                )}
              </div>
            ) : (
              <div className="stack-md">
                {session && (
                  <Button
                    variant="ghost"
                    loading={reqVerify.isPending}
                    onClick={() => reqVerify.mutate()}
                  >
                    {reqVerify.isPending ? 'Requesting…' : 'Send verification token'}
                  </Button>
                )}
                {reqVerify.data?.token && (
                  <Button
                    variant="secondary"
                    loading={confirmVerify.isPending}
                    onClick={() => confirmVerify.mutate(reqVerify.data.token!)}
                  >
                    {confirmVerify.isPending ? 'Verifying…' : 'Verify now'}
                  </Button>
                )}
                <form
                  className="stack-md"
                  onSubmit={(e) => {
                    e.preventDefault();
                    confirmVerify.mutate(token);
                  }}
                >
                  <Input
                    label="Verification token"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    required
                  />
                  {confirmVerify.error && <ErrorState error={confirmVerify.error} />}
                  <Button type="submit" loading={confirmVerify.isPending}>
                    {confirmVerify.isPending ? 'Verifying…' : 'Confirm verification'}
                  </Button>
                </form>
              </div>
            )}
          </Card>
        )}
      </div>
    </AuthLayout>
  );
}
