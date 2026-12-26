import { Bike, ChefHat, LogOut, MapPin, Shield, ShoppingBag, UtensilsCrossed } from 'lucide-react';
import { lazy, Suspense, type ReactNode } from 'react';
import { LoginPage } from './pages/LoginPage';
import { useSession } from './session';
import type { Role } from './types';

const PAGES: Record<Role, ReturnType<typeof lazy>> = {
  customer: lazy(() => import('./pages/CustomerPage')),
  restaurant: lazy(() => import('./pages/RestaurantPage')),
  rider: lazy(() => import('./pages/RiderPage')),
  admin: lazy(() => import('./pages/AdminPage')),
};

const ROLE_ICON: Record<Role, ReactNode> = {
  customer: <ShoppingBag size={15} aria-hidden="true" />,
  restaurant: <ChefHat size={15} aria-hidden="true" />,
  rider: <Bike size={15} aria-hidden="true" />,
  admin: <Shield size={15} aria-hidden="true" />,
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
        <div className="bar-inner">
          <div className="brand-group">
            <span className="brand">
              <UtensilsCrossed size={20} aria-hidden="true" />
              <span>tomato</span>
            </span>
            <span className="city-pill">
              <MapPin size={13} aria-hidden="true" />
              <span>Bengaluru Central</span>
            </span>
          </div>
          <div className="who-group">
            <span className="who">
              <strong>{session.user.name}</strong>
              <small className="role-pill">
                {ROLE_ICON[session.user.role]}
                <span>{session.user.role}</span>
              </small>
            </span>
            <button type="button" className="quiet icon-btn" onClick={signOut}>
              <LogOut size={16} aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<p className="loading">Loading…</p>}>
          <Page />
        </Suspense>
      </main>
    </>
  );
}
