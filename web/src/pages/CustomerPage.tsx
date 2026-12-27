import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Clock,
  MapPin,
  Play,
  Search,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api';
import { useCart } from '../cart';
import { CITY_ZONES } from '../city';
import { useLiveDemoSimulator } from '../demo';
import { distanceKm, estimateDeliveryMinutes, isActive, money, shortId } from '../format';
import { LazyMap as MapView } from '../LazyMap';
import { HERO_PIZZA_ART, restaurantImage } from '../media';
import { useSession } from '../session';
import type { Order, Restaurant } from '../types';
import {
  Button,
  Card,
  Drawer,
  EmptyState,
  ErrorState,
  Input,
  Loaded,
  SegmentedControl,
  SkeletonGrid,
  StatusTag,
  Tabs,
  VerificationBadge,
} from '../ui';

type SortBy = 'eta' | 'distance' | 'name';
type HomeSection = 'restaurants' | 'orders';

export default function CustomerPage() {
  const { session } = useSession();
  const { cart, setLocation } = useCart();
  const navigate = useNavigate();
  const demo = useLiveDemoSimulator();

  const [demoSpeed, setDemoSpeed] = useState<'30' | '60'>('60');
  const [demoOpen, setDemoOpen] = useState(false);
  const [zoneSheetOpen, setZoneSheetOpen] = useState(false);
  const [rawSearch, setRawSearch] = useState('');
  const [search, setSearch] = useState('');
  const [cuisine, setCuisine] = useState('All');
  const [sortBy, setSortBy] = useState<SortBy>('eta');
  const [verifiedOnly, setVerifiedOnly] = useState(true);
  const [section, setSection] = useState<HomeSection>('restaurants');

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

  const activeOrders = orders.data?.orders.filter((o) => isActive(o.status)) ?? [];
  const pastOrders = orders.data?.orders.filter((o) => !isActive(o.status)) ?? [];
  const cuisines = ['All', 'Italian', 'South Indian', 'North Indian', 'Asian'];

  return (
    <div className="stack-xl">
      {/* Hero section fitting the first laptop screen */}
      <section className="customer-hero" aria-label="Discover Bengaluru kitchens">
        <div className="customer-hero-copy">
          <button
            type="button"
            className="hero-address-pill"
            onClick={() => setZoneSheetOpen(true)}
          >
            <MapPin size={15} aria-hidden="true" />
            <span>{cart.address.split(',')[0] || 'Choose delivery zone'}</span>
          </button>

          <h1 className="customer-hero-title">
            Warm kitchens, delivered <span className="hero-word-accent">live.</span>
          </h1>
          <p className="customer-hero-sub">
            Freshly prepared across Bengaluru with real-time rider tracking from stove to door.
          </p>

          <div className="hero-search-row">
            <div className="search-wrap" style={{ flex: 1 }}>
              <Search size={18} aria-hidden="true" className="search-icon" />
              <input
                type="search"
                className="ds-input"
                style={{ paddingLeft: '42px' }}
                aria-label="Search restaurants, cuisines or dishes"
                placeholder="Search restaurants, cuisines, or dishes…"
                value={rawSearch}
                onChange={(e) => {
                  setRawSearch(e.target.value);
                  if (section !== 'restaurants') setSection('restaurants');
                }}
              />
            </div>
            <Button variant="ghost" onClick={() => setDemoOpen((v) => !v)}>
              <Play size={15} aria-hidden="true" />
              <span>Live demo</span>
            </Button>
          </div>

          {demoOpen && (
            <Card compact variant="raised" className="stack-sm">
              <div className="row">
                <div>
                  <strong>Try a simulated order</strong>
                  <small style={{ display: 'block' }}>
                    Places, pays, cooks, dispatches, and rides to your pin.
                  </small>
                </div>
                <button
                  type="button"
                  className="quiet icon-btn"
                  aria-label="Close simulated order panel"
                  onClick={() => setDemoOpen(false)}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
              {demo.state.phase && (
                <p className="demo-phase" role="status">
                  {demo.state.phase}
                </p>
              )}
              {demo.state.error && <ErrorState error={new Error(demo.state.error)} />}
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
                  <Button variant="danger" size="sm" onClick={demo.stop}>
                    <Square size={14} aria-hidden="true" />
                    <span>Stop</span>
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      void demo.launchFullDemo(
                        session!.token,
                        (id) => void navigate(`/orders/${id}`),
                        Number(demoSpeed),
                      )
                    }
                  >
                    Start simulation
                  </Button>
                )}
              </div>
            </Card>
          )}
        </div>

        <div className="customer-hero-art" aria-hidden="true">
          <img src={HERO_PIZZA_ART} alt="" className="hero-pizza-spin" />
        </div>
      </section>

      {/* Slim ticker */}
      <div className="customer-ticker" aria-hidden="true">
        <div className="customer-ticker-viewport">
          <div className="customer-ticker-track">
            <span>Verified local kitchens</span>
            <span>·</span>
            <span>Live rider telemetry</span>
            <span>·</span>
            <span>Server-verified pricing</span>
            <span>·</span>
            <span>Real-time dispatch</span>
            <span>·</span>
            <span>Verified local kitchens</span>
            <span>·</span>
            <span>Live rider telemetry</span>
            <span>·</span>
            <span>Server-verified pricing</span>
            <span>·</span>
            <span>Real-time dispatch</span>
          </div>
        </div>
      </div>

      {/* Prominent active orders */}
      {activeOrders.length > 0 && (
        <section className="stack-md" aria-label="Active orders">
          {activeOrders.map((o) => (
            <Card key={o.id} variant="raised" className="active-order-banner">
              <div className="row">
                <div className="stack-xs">
                  <div className="inline-icon">
                    <span className="pulse-dot" aria-hidden="true" />
                    <strong>{o.restaurant_name}</strong>
                    <StatusTag status={o.status} />
                  </div>
                  <small>
                    Order {shortId(o.id)} · {money(o.total, o.currency)}
                  </small>
                </div>
                <Link className="ds-btn ds-btn-primary" to={`/orders/${o.id}`}>
                  <span>Track order</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </Card>
          ))}
        </section>
      )}

      {/* Section tabs: Restaurants vs Past Orders */}
      <div className="row" style={{ flexWrap: 'wrap', gap: '12px' }}>
        <Tabs
          label="Browse or view past orders"
          options={[
            { value: 'restaurants', label: 'Restaurants' },
            { value: 'orders', label: `Past orders (${pastOrders.length})` },
          ]}
          value={section}
          onChange={setSection}
        />

        {section === 'restaurants' && (
          <div className="toolbar" style={{ marginLeft: 'auto' }}>
            <label className="inline-icon sort-label">
              <SlidersHorizontal size={15} aria-hidden="true" />
              <select
                className="ds-select"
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
        )}
      </div>

      {section === 'restaurants' ? (
        <div className="stack-lg">
          <div className="cuisine-rail" role="group" aria-label="Filter by cuisine">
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

          <Loaded query={restaurants} fallback={<SkeletonGrid count={6} />}>
            {({ restaurants: all }) => {
              const list = all
                .filter((r) => {
                  if (r.menu.length === 0) return false;
                  if (verifiedOnly && r.verification_status !== 'VERIFIED') return false;
                  if (
                    cuisine !== 'All' &&
                    !r.cuisine.toLowerCase().includes(cuisine.toLowerCase())
                  ) {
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
                  <EmptyState
                    title="No restaurants match your filters"
                    description="Try clearing the search query or showing all cuisines."
                    action={
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setRawSearch('');
                          setSearch('');
                          setCuisine('All');
                          setVerifiedOnly(false);
                        }}
                      >
                        Clear filters
                      </Button>
                    }
                  />
                );
              }

              return (
                <div className="restaurant-grid" role="list">
                  {list.map(({ r, km, mins }) => (
                    <Link key={r.id} to={`/restaurants/${r.id}`} className="rest-card">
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
        </div>
      ) : (
        <Loaded query={orders}>
          {() =>
            pastOrders.length === 0 ? (
              <EmptyState
                title="No past orders yet"
                description="Once an order is delivered or cancelled, it appears here."
              />
            ) : (
              <ul className="list">
                {pastOrders.map((o) => (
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
      )}

      <Drawer
        open={zoneSheetOpen}
        title="Delivery location"
        onClose={() => setZoneSheetOpen(false)}
      >
        <div className="stack-md">
          <div className="chip-row">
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
          <Input
            label="Address note"
            value={cart.address}
            maxLength={500}
            onChange={(e) => setLocation(cart.drop, e.target.value)}
          />
        </div>
      </Drawer>
    </div>
  );
}
