import { lazy, Suspense } from 'react';
import { LoginPage } from './pages/LoginPage';
import { useSession } from './session';
import type { Role } from './types';

const PAGES: Record<Role, ReturnType<typeof lazy>> = {
  customer: lazy(() => import('./pages/CustomerPage')),
  restaurant: lazy(() => import('./pages/RestaurantPage')),
  rider: lazy(() => import('./pages/RiderPage')),
  admin: lazy(() => import('./pages/AdminPage')),
};

export function App() {
  const { session, signOut } = useSession();
  if (!session) return <LoginPage />;
  const Page = PAGES[session.user.role];
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="bar">
        <span className="brand">Tomato</span>
        <span className="who">
          {session.user.name} <small>{session.user.role}</small>
        </span>
        <button type="button" className="quiet" onClick={signOut}>
          Sign out
        </button>
      </header>
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<p className="loading">Loading…</p>}>
          <Page />
        </Suspense>
      </main>
    </>
  );
}
