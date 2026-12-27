import { useQuery } from '@tanstack/react-query';
import { Clock, MapPin, Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api';
import { useCart } from '../cart';
import { CITY_ZONES } from '../city';
import { useLiveDemoSimulator } from '../demo';
import { distanceKm, estimateDeliveryMinutes, isActive, money, shortId } from '../format';
import { LazyMap as MapView } from '../LazyMap';
import { restaurantImage } from '../media';
import { useSession } from '../session';
import type { Order, Restaurant } from '../types';
import {
  Empty,
  ErrorNote,
  Loaded,
  SegmentedControl,
  Sheet,
  SkeletonGrid,
  StatusTag,
  VerificationBadge,
} from '../ui';

type SortBy = 'eta' | 'distance' | 'name';

export default function CustomerPage() {
  const { session } = useSession();
  const { cart, setLocation } = useCart();
  const navigate = useNavigate();
  const demo = useLiveDemoSimulator();

  const [demoSpeed, setDemoSpeed] = useState<'30' | '60'>('60');
  const [showDemo, setShowDemo] = useState(true);
  const [zoneSheetOpen, setZoneSheetOpen] = useState(false);
  const [rawSearch, setRawSearch] = useState('');
  const [search, setSearch] = useState('');
  const [cuisine, setCuisine] = useState('All');
  const [sortBy, setSortBy] = useState<SortBy>('eta');
  const [verifiedOnly, setVerifiedOnly] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setSearch(rawSearch.trim().toLowerCase()), 150);
    return () => clearTimeout(t);
  }, [rawSearch]);

  const restaurants = useQuery({
    queryKey: ['restaurants'],
    queryFn: () => api<{ restaurants: Restaurant[] }>('GET', '/api/restaurants'),
    staleTime: 30_000,
  });

  const orders = useQuery({
    queryKey: ['orders'],
    queryFn: () => api<{ orders: Order[] }>('GET', '/api/orders?limit=10'),
  });

  const activeOrder = orders.data?.orders.find((o) => isActive(o.status));
  const cuisines = ['All', 'Italian', 'South Indian', 'North Indian', 'Asian'];

  return (
    <div className="stack-lg">
      {showDemo && (
        <section className="demo-card" aria-label="Try a simulated order">
          <div className="row">
            <div>
              <strong>Try a simulated order</strong>
              <small>Places, pays, cooks, dispatches, and rides to your pin.</small>
            </div>
            <button
              type="button"
              className="quiet icon-btn"
              aria-label="Dismiss simulated order card"
              onClick={() => setShowDemo(false)}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          {demo.state.phase && (
            <p className="demo-phase" role="status">
              {demo.state.phase}
            </p>
          )}
          {demo.state.error && <ErrorNote error={new Error(demo.state.error)} />}
          <div className="demo-actions">
            <SegmentedControl
              label="Simulation speed"
              options={[
                { value: '30', label: '30 km/h' },
                { value: '60', label: '60 km/h' },
              ]}
              value={demoSpeed}
              onChange={setDemoSpeed}
            />
            {demo.state.running ? (
              <button type="button" className="quiet" onClick={demo.stop}>
                Stop
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  void demo.launchFullDemo(
                    session!.token,
                    (id) => void navigate(`/orders/${id}`),
                    Number(demoSpeed),
                  )
                }
              >
                Start simulation
              </button>
            )}
          </div>
        </section>
      )}

      <div className="sticky-search">
        <div className="row" style={{ marginBottom: '0.5rem' }}>
          <button
            type="button"
            className="quiet icon-btn nowrap"
            onClick={() => setZoneSheetOpen(true)}
          >
            <MapPin size={16} aria-hidden="true" />
            <span>{cart.address.split(',')[0] || 'Choose delivery zone'}</span>
          </button>
          <Link className="quiet-link" to="/support">
            Support
          </Link>
        </div>

        <div className="toolbar">
          <div className="search-wrap">
            <Search size={16} aria-hidden="true" className="search-icon" />
            <input
              type="search"
              aria-label="Search restaurants, cuisines or dishes"
              placeholder="Search restaurants, cuisines, or dishes…"
              value={rawSearch}
              onChange={(e) => setRawSearch(e.target.value)}
            />
          </div>
          <label className="inline-icon sort-label">
            <SlidersHorizontal size={15} aria-hidden="true" />
            <select
              aria-label="Sort restaurants"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
            >
              <option value="eta">Fastest</option>
              <option value="distance">Nearest</option>
              <option value="name">Name</option>
            </select>
          </label>
          <label className="check-inline">
            <input
              type="checkbox"
              checked={verifiedOnly}
              onChange={(e) => setVerifiedOnly(e.target.checked)}
            />
            Verified only
          </label>
        </div>

        <div className="cuisine-rail">
          {cuisines.map((c) => (
            <button
              key={c}
              type="button"
              className={`chip nowrap${cuisine === c ? ' active' : ''}`}
              onClick={() => setCuisine(c)}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <Loaded query={restaurants} fallback={<SkeletonGrid count={6} />}>
        {({ restaurants: all }) => {
          const list = all
            .filter((r) => {
              if (r.menu.length === 0) return false;
              if (verifiedOnly && r.verification_status !== 'VERIFIED') return false;
              if (cuisine !== 'All' && !r.cuisine.toLowerCase().includes(cuisine.toLowerCase())) {
                return false;
              }
              if (!search) return true;
              return (
                r.name.toLowerCase().includes(search) ||
                r.cuisine.toLowerCase().includes(search) ||
                r.menu.some((m) => m.name.toLowerCase().includes(search))
              );
            })
            .map((r) => {
              const km = distanceKm(r.location, cart.drop);
              const mins = estimateDeliveryMinutes(km, r.prep_minutes);
              return { r, km, mins };
            })
            .sort((a, b) => {
              if (sortBy === 'eta') return a.mins - b.mins;
              if (sortBy === 'distance') return a.km - b.km;
              return a.r.name.localeCompare(b.r.name);
            });

          if (list.length === 0) {
            return (
              <div className="empty-box">
                <Empty>No restaurants match your current filters.</Empty>
                <button
                  type="button"
                  className="quiet"
                  onClick={() => {
                    setRawSearch('');
                    setSearch('');
                    setCuisine('All');
                    setVerifiedOnly(false);
                  }}
                >
                  Clear filters
                </button>
              </div>
            );
          }

          return (
            <div className="restaurant-grid" role="list">
              {list.map(({ r, km, mins }, index) => (
                <Link
                  key={r.id}
                  to={`/restaurants/${r.id}`}
                  className={`rest-card${index < 6 ? ' stagger' : ''}`}
                  style={index < 6 ? { animationDelay: `${index * 40}ms` } : undefined}
                >
                  <div className="rest-cover">
                    <img src={restaurantImage(r.cuisine, r.name)} alt="" loading="lazy" />
                    <span className="rest-eta-tag">
                      <Clock size={12} aria-hidden="true" />
                      <span>{mins} min</span>
                    </span>
                  </div>
                  <div className="rest-body">
                    <div className="rest-head">
                      <strong>{r.name}</strong>
                      <VerificationBadge status={r.verification_status} />
                    </div>
                    <small>{r.cuisine}</small>
                    <div className="rest-meta">
                      <span>{km.toFixed(1)} km</span>
                      <span>· {r.prep_minutes} min prep</span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          );
        }}
      </Loaded>

      <section aria-labelledby="recent-orders">
        <h2 id="recent-orders">Recent orders</h2>
        <Loaded query={orders}>
          {(data) =>
            data.orders.length === 0 ? (
              <Empty>No orders yet.</Empty>
            ) : (
              <ul className="list">
                {data.orders.map((o) => (
                  <li key={o.id}>
                    <Link className="row" to={`/orders/${o.id}`}>
                      <span>
                        <strong>{o.restaurant_name}</strong>
                        <small>
                          {shortId(o.id)} · {money(o.total, o.currency)}
                        </small>
                      </span>
                      <StatusTag status={o.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </section>

      {activeOrder && (
        <Link className="active-order-pill" to={`/orders/${activeOrder.id}`}>
          <span className="pulse-dot" aria-hidden="true" />
          <span>
            <strong>{activeOrder.restaurant_name}</strong> ·{' '}
            <StatusTag status={activeOrder.status} />
          </span>
        </Link>
      )}

      <Sheet open={zoneSheetOpen} title="Delivery location" onClose={() => setZoneSheetOpen(false)}>
        <div className="chip-row" style={{ marginBottom: '0.75rem' }}>
          {CITY_ZONES.map((z) => (
            <button
              key={z.id}
              type="button"
              className={`chip${cart.address.startsWith(z.name) ? ' active' : ''}`}
              onClick={() => {
                setLocation(z.location, `${z.name}, Bengaluru`);
                setZoneSheetOpen(false);
              }}
            >
              {z.name}
            </button>
          ))}
        </div>
        <MapView
          pins={[{ ...cart.drop, id: 'drop-pick', kind: 'home', label: 'Delivery pin' }]}
          label="Click on the map to set your delivery pin"
          onPick={(pos) =>
            setLocation(pos, `Custom pin (${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)})`)
          }
          height={240}
        />
        <label style={{ marginTop: '0.75rem' }}>
          Address note
          <input
            value={cart.address}
            maxLength={500}
            onChange={(e) => setLocation(cart.drop, e.target.value)}
          />
        </label>
      </Sheet>
    </div>
  );
}
