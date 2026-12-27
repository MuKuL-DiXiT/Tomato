import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { configureApi } from './api';
import type { Session } from './types';

// sessionStorage keeps each tab independent so all four roles can be open side by side.
const KEY = 'tomato.session';

function read(): Session | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

interface SessionContext {
  session: Session | null;
  signIn: (next: Session) => void;
  signOut: () => void;
}

const Context = createContext<SessionContext | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(read);

  const signIn = useCallback((next: Session) => {
    sessionStorage.setItem(KEY, JSON.stringify(next));
    setSession(next);
  }, []);

  const signOut = useCallback(() => {
    const current = read();
    if (current?.refresh_token) {
      void fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refresh_token: current.refresh_token }),
      }).catch(() => undefined);
    }
    sessionStorage.removeItem(KEY);
    setSession(null);
  }, []);

  configureApi(session?.token ?? null, session?.refresh_token ?? null, signIn, signOut);

  return <Context.Provider value={{ session, signIn, signOut }}>{children}</Context.Provider>;
}

export function useSession(): SessionContext {
  const ctx = useContext(Context);
  if (!ctx) throw new Error('useSession must be inside SessionProvider');
  return ctx;
}
