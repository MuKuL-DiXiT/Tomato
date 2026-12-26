import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api';
import { useSession } from '../session';
import type { Session } from '../types';
import { ErrorNote } from '../ui';

export function LoginPage() {
  const { signIn } = useSession();
  const [registering, setRegistering] = useState(false);
  const submit = useMutation({
    mutationFn: (body: Record<string, FormDataEntryValue>) =>
      api<Session>('POST', registering ? '/api/auth/register' : '/api/auth/login', body),
    onSuccess: signIn,
  });

  return (
    <main className="login">
      <h1 className="brand">Tomato</h1>
      <h2>{registering ? 'Create a customer account' : 'Sign in'}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit.mutate(Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        {registering && (
          <label>
            Name
            <input name="name" autoComplete="name" required maxLength={100} />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={registering ? 'new-password' : 'current-password'}
            minLength={registering ? 8 : 1}
            required
          />
          {registering && <small>At least 8 characters</small>}
        </label>
        {submit.error && <ErrorNote error={submit.error} />}
        <button type="submit" disabled={submit.isPending}>
          {submit.isPending ? 'One moment…' : registering ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <button
        type="button"
        className="quiet"
        onClick={() => {
          submit.reset();
          setRegistering(!registering);
        }}
      >
        {registering ? 'I already have an account' : 'New here? Create a customer account'}
      </button>
    </main>
  );
}
