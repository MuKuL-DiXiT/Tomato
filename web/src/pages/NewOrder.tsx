import { useMutation, useQuery } from '@tanstack/react-query';
import { Clock, MapPin, Minus, Plus, Search, ShoppingBag, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { CITY_ZONES } from '../city';
import { CONSTANT_RIDER_SPEED_KMH, distanceKm, estimateDeliveryMinutes, money } from '../format';
import { LazyMap as MapView } from '../LazyMap';
import { restaurantImage } from '../media';
import { useSession } from '../session';
import type { LatLng, Order, Restaurant } from '../types';
import { Empty, ErrorNote, Loaded, VerificationBadge } from '../ui';

type SortBy = 'eta' | 'distance' | 'name';

export function NewOrder({ onPlaced }: { onPlaced: (order: Order) => void }) {
  const { session } = useSession();
  const [restaurantId, setRestaurantId] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [rawSearch, setRawSearch] = useState('');
  const [search, setSearch] = useState('');
  const [menuSearch, setMenuSearch] = useState('');
  const [cuisineFilter, setCuisineFilter] = useState('All');
  const [sortBy, setSortBy] = useState<SortBy>('eta');
  const [verifiedOnly, setVerifiedOnly] = useState(true);
  const [showMap, setShowMap] = useState(false);
  const [drop, setDrop] = useState<LatLng>(session?.user.home ?? CITY_ZONES[1]!.location);
  const [address, setAddress] = useState('Indiranagar 100ft Rd, Bengaluru');
  // One key per cart: pressing the button twice, or again after a timeout, cannot order twice.
  const attempt = useRef({ cart: '', key: '' });

  useEffect(() => {
    const t = setTimeout(() => setSearch(rawSearch.trim().toLowerCase()), 150);
    return () => clearTimeout(t);
  }, [rawSearch]);

  const restaurants = useQuery({
    queryKey: ['restaurants'],
    queryFn: () => api<{ restaurants: Restaurant[] }>('GET', '/api/restaurants'),
    staleTime: 30_000,
  });

  const place = useMutation({
    mutationFn: () => {
      const body = {
        restaurant_id: restaurantId,
        items: Object.entries(cart)
          .filter(([, quantity]) => quantity > 0)
          .map(([menu_item_id, quantity]) => ({ menu_item_id, quantity })),
        drop,
        ...(address.trim() ? { drop_address: address.trim() } : {}),
      };
      const fingerprint = JSON.stringify(body);
      if (attempt.current.cart !== fingerprint) {
        attempt.current = { cart: fingerprint, key: crypto.randomUUID() };
      }
      return api<Order>('POST', '/api/orders', body, { 'idempotency-key': attempt.current.key });
    },
    onSuccess: (order) => {
      attempt.current = { cart: '', key: '' };
      onPlaced(order);
    },
  });

  const change = (id: string, by: number) =>
    setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + by) }));

  const cuisines = useMemo(() => ['All', 'Italian', 'South Indian', 'North Indian', 'Asian'], []);

  return (
    <section aria-labelledby="new-order">
      <div className="row" style={{ marginBottom: '0.75rem' }}>
        <h2 id="new-order" style={{ margin: 0 }}>
          Discover restaurants
        </h2>
        <button
          type="button"
          className="quiet icon-btn"
          onClick={() => setShowMap((v) => !v)}
          aria-expanded={showMap}
        >
          <MapPin size={16} aria-hidden="true" />
          <span>{showMap ? 'Hide map' : 'Pick on map'}</span>
        </button>
      </div>

      <div className="card" style={{ marginBottom: '1rem' }}>
        <div className="chip-row" style={{ marginBottom: showMap ? '0.6rem' : 0 }}>
          {CITY_ZONES.map((z) => (
            <button
              key={z.id}
              type="button"
              className={`chip${address.startsWith(z.name) ? ' active' : ''}`}
              onClick={() => {
                setDrop(z.location);
                setAddress(`${z.name}, Bengaluru`);
              }}
            >
              {z.name}
            </button>
          ))}
        </div>
        {showMap && (
          <>
            <MapView
              pins={[{ ...drop, id: 'drop-pick', kind: 'home', label: 'Your delivery pin' }]}
              label="Click anywhere on the city map to set your delivery location"
              onPick={(pos) => {
                setDrop(pos);
                setAddress(`Custom pin (${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)})`);
              }}
              height={200}
            />
            <label style={{ marginTop: '0.6rem' }}>
              Delivery address
              <input
                value={address}
                maxLength={500}
                autoComplete="street-address"
                onChange={(e) => setAddress(e.target.value)}
              />
            </label>
          </>
        )}
      </div>

      <div className="toolbar">
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search
            size={16}
            aria-hidden="true"
            style={{ position: 'absolute', left: 12, top: 14, color: 'var(--soft)' }}
          />
          <input
            type="search"
            style={{ paddingLeft: '2.2rem' }}
            aria-label="Search restaurants, cuisines or dishes"
            placeholder="Search for biryani, pizza, dosa, or restaurant…"
            value={rawSearch}
            onChange={(e) => setRawSearch(e.target.value)}
          />
        </div>
        <label className="inline-icon" style={{ fontWeight: 500 }}>
          <SlidersHorizontal size={15} aria-hidden="true" />
          <select
            aria-label="Sort restaurants"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortBy)}
            style={{ width: 'auto' }}
          >
            <option value="eta">Fastest delivery</option>
            <option value="distance">Nearest</option>
            <option value="name">Name (A–Z)</option>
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

      <div className="chip-row" style={{ marginBottom: '1rem' }}>
        {cuisines.map((c) => (
          <button
            key={c}
            type="button"
            className={`chip${cuisineFilter === c ? ' active' : ''}`}
            onClick={() => setCuisineFilter(c)}
          >
            {c}
          </button>
        ))}
      </div>

      <Loaded query={restaurants}>
        {({ restaurants: all }) => {
          const enriched = all
            .filter((r) => {
              if (r.menu.length === 0) return false;
              if (verifiedOnly && r.verification_status !== 'VERIFIED') return false;
              if (
                cuisineFilter !== 'All' &&
                !r.cuisine.toLowerCase().includes(cuisineFilter.toLowerCase())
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
              const km = distanceKm(r.location, drop);
              const mins = estimateDeliveryMinutes(km, r.prep_minutes);
              return { r, km, mins };
            })
            .sort((a, b) => {
              if (sortBy === 'eta') return a.mins - b.mins;
              if (sortBy === 'distance') return a.km - b.km;
              return a.r.name.localeCompare(b.r.name);
            });

          const chosen = all.find((r) => r.id === restaurantId);
          const total = (chosen?.menu ?? []).reduce(
            (sum, item) => sum + item.price * (cart[item.id] ?? 0),
            0,
          );
          const itemCount = Object.values(cart).reduce((sum, q) => sum + q, 0);
          const chosenDist = chosen ? distanceKm(chosen.location, drop) : 0;
          const chosenEta = chosen ? estimateDeliveryMinutes(chosenDist, chosen.prep_minutes) : 0;
          const filteredMenu = (chosen?.menu ?? []).filter(
            (m) =>
              !menuSearch.trim() || m.name.toLowerCase().includes(menuSearch.trim().toLowerCase()),
          );

          if (enriched.length === 0) {
            return (
              <Empty>
                No matching restaurants. Try clearing a filter or unchecking Verified only.
              </Empty>
            );
          }

          return (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                place.mutate();
              }}
            >
              <div className="restaurant-grid" role="list">
                {enriched.map(({ r, km, mins }) => {
                  const selected = r.id === restaurantId;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      className={`rest-card${selected ? ' selected' : ''}`}
                      onClick={() => {
                        setRestaurantId(r.id);
                        setCart({});
                        setMenuSearch('');
                      }}
                    >
                      <div className="rest-cover">
                        <img src={restaurantImage(r.cuisine, r.name)} alt="" loading="lazy" />
                        <span className="rest-eta-tag">
                          <Clock size={12} aria-hidden="true" />
                          <span>{mins} mins</span>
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
                          <span>· {r.prep_minutes}m prep</span>
                          <span>· {r.menu.length} dishes</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {chosen && (
                <div className="card" style={{ marginBottom: '0.75rem' }}>
                  <div className="menu-banner">
                    <img src={restaurantImage(chosen.cuisine, chosen.name)} alt="" />
                    <div className="menu-banner-overlay">
                      <div className="row">
                        <div>
                          <h2>{chosen.name}</h2>
                          <small>
                            {chosen.cuisine}
                            {chosen.address ? ` · ${chosen.address}` : ''}
                          </small>
                        </div>
                        <VerificationBadge status={chosen.verification_status} />
                      </div>
                      <small style={{ marginTop: '0.35rem' }}>
                        {chosenDist.toFixed(2)} km away · Est. {chosenEta} mins at{' '}
                        {CONSTANT_RIDER_SPEED_KMH} km/h constant partner speed
                      </small>
                    </div>
                  </div>

                  <input
                    type="search"
                    aria-label="Search within menu"
                    placeholder={`Search ${chosen.name} menu…`}
                    value={menuSearch}
                    onChange={(e) => setMenuSearch(e.target.value)}
                    style={{ marginBottom: '0.75rem' }}
                  />

                  <ul className="list">
                    {filteredMenu.map((item) => (
                      <li key={item.id} className="row">
                        <span>
                          <strong>{item.name}</strong>
                          <small>{money(item.price)}</small>
                        </span>
                        <span className="stepper">
                          <button
                            type="button"
                            className="quiet icon-btn"
                            aria-label={`Remove one ${item.name}`}
                            disabled={!cart[item.id]}
                            onClick={() => change(item.id, -1)}
                          >
                            <Minus size={15} aria-hidden="true" />
                          </button>
                          <output aria-label={`${item.name} in cart`}>{cart[item.id] ?? 0}</output>
                          <button
                            type="button"
                            className="quiet icon-btn"
                            aria-label={`Add one ${item.name}`}
                            onClick={() => change(item.id, 1)}
                          >
                            <Plus size={15} aria-hidden="true" />
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {place.error && <ErrorNote error={place.error} />}
              <button type="submit" className="icon-btn" disabled={total === 0 || place.isPending}>
                <ShoppingBag size={18} aria-hidden="true" />
                <span>
                  {place.isPending
                    ? 'Placing order…'
                    : total === 0
                      ? 'Choose a restaurant and add dishes'
                      : `Place order (${itemCount} item${itemCount === 1 ? '' : 's'}) · ${money(total)}`}
                </span>
              </button>
            </form>
          );
        }}
      </Loaded>
    </section>
  );
}
