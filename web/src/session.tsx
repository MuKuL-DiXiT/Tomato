import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { configureApi } from './api';
import type { Session } from './types';

const KEY = 'tomato.session';

interface SessionContext {
  session: Session | null;
  signIn: (session: Session) => void;
  signOut: () => void;
}
const Context = createContext<SessionContext | null>(null);

function stored(): Session | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Session | null;
  } catch {
    return null;
  }
}

/** The session lives in sessionStorage, so each browser tab can be signed in as a different role. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const queries = useQueryClient();
  const [session, setSession] = useState(() => {
    const found = stored();
    configureApi(found?.token ?? null, () => undefined);
    return found;
  });

  const signOut = useCallback(() => {
    sessionStorage.removeItem(KEY);
    configureApi(null, () => undefined);
    queries.clear();
    setSession(null);
  }, [queries]);

  const signIn = useCallback(
    (next: Session) => {
      sessionStorage.setItem(KEY, JSON.stringify(next));
      configureApi(next.token, signOut);
      queries.clear();
      setSession(next);
    },
    [queries, signOut],
  );

  const value = useMemo(() => {
    // After a reload the token came from storage; attach the real handler now.
    configureApi(session?.token ?? null, signOut);
    return { session, signIn, signOut };
  }, [session, signIn, signOut]);
  return <Context value={value}>{children}</Context>;
}

export function useSession(): SessionContext {
  const value = useContext(Context);
  if (!value) throw new Error('useSession needs a SessionProvider');
  return value;
}
