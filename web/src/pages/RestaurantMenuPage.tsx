import { useQuery } from '@tanstack/react-query';
import { Clock, MapPin, Search, ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api';
import { useCart } from '../cart';
import { distanceKm, estimateDeliveryMinutes, money } from '../format';
import { restaurantImage } from '../media';
import type { Restaurant } from '../types';
import {
  Button,
  Card,
  EmptyState,
  Loaded,
  Modal,
  PageHeader,
  QuantityControl,
  VerificationBadge,
} from '../ui';

export default function RestaurantMenuPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    cart,
    total,
    itemCount,
    pendingSwitch,
    addItem,
    setQuantity,
    confirmSwitch,
    cancelSwitch,
  } = useCart();
  const [menuSearch, setMenuSearch] = useState('');

  const restaurants = useQuery({
    queryKey: ['restaurants'],
    queryFn: () => api<{ restaurants: Restaurant[] }>('GET', '/api/restaurants'),
    staleTime: 30_000,
  });

  return (
    <div className="stack-lg">
      <Loaded query={restaurants}>
        {({ restaurants: all }) => {
          const restaurant = all.find((r) => r.id === id);
          if (!restaurant) {
            return (
              <EmptyState
                title="Restaurant not found"
                description="This kitchen may have been removed or the link is invalid."
                action={
                  <Link className="ds-btn ds-btn-secondary" to="/">
                    Back to restaurants
                  </Link>
                }
              />
            );
          }

          const km = distanceKm(restaurant.location, cart.drop);
          const mins = estimateDeliveryMinutes(km, restaurant.prep_minutes);
          const q = menuSearch.trim().toLowerCase();
          const dishes = restaurant.menu.filter((m) => !q || m.name.toLowerCase().includes(q));
          const dishArt = restaurantImage(restaurant.cuisine, restaurant.name);

          const qtyOf = (itemId: string) =>
            cart.restaurantId === restaurant.id
              ? (cart.lines.find((l) => l.id === itemId)?.quantity ?? 0)
              : 0;

          return (
            <div className="menu-layout">
              <div className="stack-md">
                <PageHeader
                  backTo="/"
                  backLabel="All restaurants"
                  title={restaurant.name}
                  subtitle={`${restaurant.cuisine}${restaurant.address ? ` · ${restaurant.address}` : ''}`}
                  actions={<VerificationBadge status={restaurant.verification_status} />}
                />

                <div className="menu-hero">
                  <img src={dishArt} alt="" />
                  <div className="menu-hero-meta">
                    <span className="pill">
                      <Clock size={14} aria-hidden="true" /> {mins} min delivery
                    </span>
                    <span className="pill">
                      <MapPin size={14} aria-hidden="true" /> {km.toFixed(1)} km away
                    </span>
                    <span className="pill">{restaurant.prep_minutes} min prep</span>
                  </div>
                </div>

                <div className="sticky-search">
                  <div className="search-wrap">
                    <Search size={16} aria-hidden="true" className="search-icon" />
                    <input
                      type="search"
                      className="ds-input"
                      style={{ paddingLeft: '40px' }}
                      aria-label="Search menu"
                      placeholder={`Search ${restaurant.name} menu…`}
                      value={menuSearch}
                      onChange={(e) => setMenuSearch(e.target.value)}
                    />
                  </div>
                </div>

                {dishes.length === 0 ? (
                  <EmptyState
                    title={`No dishes match "${menuSearch}"`}
                    action={
                      <Button variant="ghost" size="sm" onClick={() => setMenuSearch('')}>
                        Clear search
                      </Button>
                    }
                  />
                ) : (
                  <ul className="list">
                    {dishes.map((dish) => {
                      const qty = qtyOf(dish.id);
                      return (
                        <li key={dish.id} className="row dish-row">
                          <div className="dish-info">
                            <img src={dishArt} alt="" className="dish-thumb" loading="lazy" />
                            <div>
                              <strong>{dish.name}</strong>
                              <small style={{ display: 'block' }}>{money(dish.price)}</small>
                            </div>
                          </div>
                          <QuantityControl
                            quantity={qty}
                            itemName={dish.name}
                            onAdd={() => addItem(restaurant, dish)}
                            onChange={(next) => setQuantity(dish.id, next)}
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <aside className="cart-aside" aria-label="Cart summary">
                <Card className="stack-md">
                  <h2 style={{ margin: 0 }}>Your cart</h2>
                  {cart.lines.length === 0 ? (
                    <EmptyState
                      icon={<ShoppingBag size={24} aria-hidden="true" />}
                      description="Add dishes from the menu to start your order."
                    />
                  ) : (
                    <>
                      <small>From {cart.restaurantName}</small>
                      <ul className="list">
                        {cart.lines.map((line) => (
                          <li key={line.id} className="row">
                            <span>
                              {line.quantity} × {line.name}
                            </span>
                            <strong>{money(line.price * line.quantity)}</strong>
                          </li>
                        ))}
                      </ul>
                      <div
                        className="row"
                        style={{ paddingTop: '12px', borderTop: '1px solid var(--border)' }}
                      >
                        <strong>Item total</strong>
                        <strong>{money(total)}</strong>
                      </div>
                      <Button
                        variant="primary"
                        style={{ width: '100%' }}
                        onClick={() => void navigate('/checkout')}
                      >
                        Continue to checkout
                      </Button>
                    </>
                  )}
                </Card>
              </aside>
            </div>
          );
        }}
      </Loaded>

      {itemCount > 0 && (
        <div className="mobile-cart-bar">
          <Link className="ds-btn ds-btn-primary mobile-cart-link" to="/checkout">
            <span className="inline-icon">
              <ShoppingBag size={16} aria-hidden="true" />
              <span>
                {itemCount} item{itemCount === 1 ? '' : 's'} · {money(total)}
              </span>
            </span>
            <span>Checkout →</span>
          </Link>
        </div>
      )}

      <Modal open={pendingSwitch !== null} title="Start a new cart?" onClose={cancelSwitch}>
        <p style={{ marginTop: 0 }}>
          Your cart already has items from <strong>{cart.restaurantName}</strong>. Start a new cart
          from <strong>{pendingSwitch?.restaurant.name}</strong>?
        </p>
        <div className="actions">
          <Button variant="ghost" onClick={cancelSwitch}>
            Keep current
          </Button>
          <Button variant="primary" onClick={confirmSwitch}>
            Start new
          </Button>
        </div>
      </Modal>
    </div>
  );
}
