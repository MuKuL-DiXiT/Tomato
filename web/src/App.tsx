import {
  Bike,
  ChefHat,
  LogOut,
  MapPin,
  Moon,
  Shield,
  ShoppingBag,
  Sun,
  UtensilsCrossed,
  WifiOff,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { useCart } from './cart';
import { useSession } from './session';
import type { Role } from './types';

const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const AuthLifecyclePage = lazy(() => import('./pages/AuthLifecyclePage'));
const CustomerPage = lazy(() => import('./pages/CustomerPage'));
const RestaurantMenuPage = lazy(() => import('./pages/RestaurantMenuPage'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage'));
const TrackOrderPage = lazy(() => import('./pages/TrackOrderPage'));
const SupportPage = lazy(() => import('./pages/SupportPage'));
const RestaurantPage = lazy(() => import('./pages/RestaurantPage'));
const RiderPage = lazy(() => import('./pages/RiderPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));

const ROLE_ICON: Record<Role, ReactNode> = {
  customer: <ShoppingBag size={15} aria-hidden="true" />,
  restaurant: <ChefHat size={15} aria-hidden="true" />,
  rider: <Bike size={15} aria-hidden="true" />,
  admin: <Shield size={15} aria-hidden="true" />,
};

const HOME_BY_ROLE: Record<Role, string> = {
  customer: '/',
  restaurant: '/restaurant',
  rider: '/rider',
  admin: '/admin',
};

function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('tomato.theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return 'dark';
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('tomato.theme', theme);
  }, [theme]);

  return { theme, toggle: () => setTheme((t) => (t === 'light' ? 'dark' : 'light')) };
}

function useOnlineBanner() {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [reconnected, setReconnected] = useState(false);

  useEffect(() => {
    const onOffline = () => {
      setOnline(false);
      setReconnected(false);
    };
    const onOnline = () => {
      setOnline(true);
      setReconnected(true);
      window.setTimeout(() => setReconnected(false), 3_000);
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  return { online, reconnected };
}

export function App() {
  const { session, signOut } = useSession();
  const { theme, toggle } = useTheme();
  const { online, reconnected } = useOnlineBanner();
  const { cart, itemCount } = useCart();
  const location = useLocation();
  const navigate = useNavigate();

  // Redirect legacy #order=<id> URLs to /orders/<id>
  useEffect(() => {
    const m = /^#order=([\w-]+)$/.exec(location.hash);
    if (m?.[1]) void navigate(`/orders/${m[1]}`, { replace: true });
  }, [location.hash, navigate]);

  const role = session?.user.role;
  const home = role ? HOME_BY_ROLE[role] : '/login';

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      {!online && (
        <div className="offline-banner" role="status" aria-live="polite">
          <WifiOff size={15} aria-hidden="true" />
          <span>You are offline. Showing cached data until connection returns.</span>
        </div>
      )}
      {online && reconnected && (
        <div className="offline-banner reconnected" role="status" aria-live="polite">
          <span>Back online. Syncing latest updates.</span>
        </div>
      )}
      {session && (
        <header className="bar">
          <div className="bar-inner">
            <div className="brand-group">
              <Link className="brand" to={home}>
                <UtensilsCrossed size={20} aria-hidden="true" />
                <span>tomato</span>
              </Link>
              <span className="city-pill">
                <MapPin size={13} aria-hidden="true" />
                <span>
                  {role === 'customer'
                    ? cart.address.split(',')[0] || 'Bengaluru Central'
                    : 'Bengaluru Central'}
                </span>
              </span>
              <nav className="app-nav" aria-label="Primary navigation">
                {role === 'customer' && (
                  <>
                    <Link
                      className={`app-nav-link${location.pathname === '/' ? ' active' : ''}`}
                      to="/"
                    >
                      Browse
                    </Link>
                    <Link
                      className={`app-nav-link${location.pathname === '/support' ? ' active' : ''}`}
                      to="/support"
                    >
                      Support
                    </Link>
                  </>
                )}
                {role === 'restaurant' && (
                  <Link
                    className={`app-nav-link${location.pathname === '/restaurant' ? ' active' : ''}`}
                    to="/restaurant"
                  >
                    Kitchen
                  </Link>
                )}
                {role === 'rider' && (
                  <Link
                    className={`app-nav-link${location.pathname === '/rider' ? ' active' : ''}`}
                    to="/rider"
                  >
                    Delivery
                  </Link>
                )}
                {role === 'admin' && (
                  <Link
                    className={`app-nav-link${location.pathname === '/admin' ? ' active' : ''}`}
                    to="/admin"
                  >
                    Operations
                  </Link>
                )}
              </nav>
            </div>
            <div className="who-group">
              {role === 'customer' && itemCount > 0 && (
                <Link className="btn btn-primary cart-nav-pill" to="/checkout">
                  <ShoppingBag size={15} aria-hidden="true" />
                  <span>{itemCount}</span>
                </Link>
              )}
              <button
                type="button"
                className="quiet icon-btn"
                onClick={toggle}
                aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
              >
                {theme === 'light' ? (
                  <Moon size={16} aria-hidden="true" />
                ) : (
                  <Sun size={16} aria-hidden="true" />
                )}
              </button>
              <span className="who">
                <strong>{session.user.name}</strong>
                <small className="role-pill">
                  {ROLE_ICON[session.user.role]}
                  <span>{session.user.role}</span>
                </small>
              </span>
              <button type="button" className="quiet icon-btn nowrap" onClick={signOut}>
                <LogOut size={16} aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </header>
      )}
      <main id="main" tabIndex={-1} key={location.pathname} className="page-enter">
        <Suspense fallback={<p className="loading">Loading…</p>}>
          <Routes>
            <Route
              path="/login"
              element={session ? <Navigate to={home} replace /> : <LoginPage initialMode="login" />}
            />
            <Route
              path="/register/customer"
              element={
                session ? <Navigate to={home} replace /> : <LoginPage initialMode="customer" />
              }
            />
            <Route
              path="/register/restaurant"
              element={
                session ? <Navigate to={home} replace /> : <LoginPage initialMode="restaurant" />
              }
            />
            <Route path="/forgot-password" element={<AuthLifecyclePage mode="forgot" />} />
            <Route path="/reset-password" element={<AuthLifecyclePage mode="reset" />} />
            <Route path="/verify-email" element={<AuthLifecyclePage mode="verify" />} />

            <Route
              path="/"
              element={
                !session ? (
                  <Navigate to="/login" replace />
                ) : role === 'customer' ? (
                  <CustomerPage />
                ) : (
                  <Navigate to={home} replace />
                )
              }
            />
            <Route
              path="/restaurants/:id"
              element={
                !session ? (
                  <Navigate to="/login" replace />
                ) : role === 'customer' ? (
                  <RestaurantMenuPage />
                ) : (
                  <Navigate to={home} replace />
                )
              }
            />
            <Route
              path="/checkout"
              element={
                !session ? (
                  <Navigate to="/login" replace />
                ) : role === 'customer' ? (
                  <CheckoutPage />
                ) : (
                  <Navigate to={home} replace />
                )
              }
            />
            <Route
              path="/orders/:id"
              element={!session ? <Navigate to="/login" replace /> : <TrackOrderPage />}
            />
            <Route
              path="/support"
              element={!session ? <Navigate to="/login" replace /> : <SupportPage />}
            />
            <Route
              path="/restaurant"
              element={
                !session ? (
                  <Navigate to="/login" replace />
                ) : role === 'restaurant' ? (
                  <RestaurantPage />
                ) : (
                  <Navigate to={home} replace />
                )
              }
            />
            <Route
              path="/rider"
              element={
                !session ? (
                  <Navigate to="/login" replace />
                ) : role === 'rider' ? (
                  <RiderPage />
                ) : (
                  <Navigate to={home} replace />
                )
              }
            />
            <Route
              path="/admin"
              element={
                !session ? (
                  <Navigate to="/login" replace />
                ) : role === 'admin' ? (
                  <AdminPage />
                ) : (
                  <Navigate to={home} replace />
                )
              }
            />
            <Route path="*" element={<Navigate to={home} replace />} />
          </Routes>
        </Suspense>
      </main>
    </>
  );
}
