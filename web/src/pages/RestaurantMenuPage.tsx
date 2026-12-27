import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Clock, MapPin, Search, ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api';
import { useCart } from '../cart';
import { distanceKm, estimateDeliveryMinutes, money } from '../format';
import { restaurantImage } from '../media';
import type { Restaurant } from '../types';
import { Button, Dialog, Empty, Loaded, QuantityControl, VerificationBadge } from '../ui';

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
      <Link className="back inline-icon" to="/">
        <ArrowLeft size={16} aria-hidden="true" />
        <span>All restaurants</span>
      </Link>

      <Loaded query={restaurants}>
        {({ restaurants: all }) => {
          const restaurant = all.find((r) => r.id === id);
          if (!restaurant) return <Empty>Restaurant not found.</Empty>;
          const km = distanceKm(restaurant.location, cart.drop);
          const mins = estimateDeliveryMinutes(km, restaurant.prep_minutes);
          const q = menuSearch.trim().toLowerCase();
          const dishes = restaurant.menu.filter((m) => !q || m.name.toLowerCase().includes(q));

          const qtyOf = (itemId: string) =>
            cart.restaurantId === restaurant.id
              ? (cart.lines.find((l) => l.id === itemId)?.quantity ?? 0)
              : 0;

          return (
            <div className="menu-layout">
              <div>
                <div className="menu-hero">
                  <img src={restaurantImage(restaurant.cuisine, restaurant.name)} alt="" />
                </div>
                <section className="card overlap-card" aria-label="Restaurant details">
                  <div className="row">
                    <div>
                      <h1 style={{ margin: 0 }}>{restaurant.name}</h1>
                      <small>
                        {restaurant.cuisine}
                        {restaurant.address ? ` · ${restaurant.address}` : ''}
                      </small>
                    </div>
                    <VerificationBadge status={restaurant.verification_status} />
                  </div>
                  <div className="telemetry" style={{ marginBottom: 0 }}>
                    <span className="pill">
                      <Clock size={14} aria-hidden="true" /> {mins} min
                    </span>
                    <span className="pill">
                      <MapPin size={14} aria-hidden="true" /> {km.toFixed(1)} km away
                    </span>
                    <span className="pill">{restaurant.prep_minutes} min prep</span>
                  </div>
                </section>

                <div className="sticky-search" style={{ marginTop: '1rem' }}>
                  <div className="search-wrap">
                    <Search size={16} aria-hidden="true" className="search-icon" />
                    <input
                      type="search"
                      aria-label="Search menu"
                      placeholder={`Search ${restaurant.name} menu…`}
                      value={menuSearch}
                      onChange={(e) => setMenuSearch(e.target.value)}
                    />
                  </div>
                </div>

                {dishes.length === 0 ? (
                  <Empty>No dishes match "{menuSearch}".</Empty>
                ) : (
                  <ul className="list" style={{ marginTop: '0.75rem' }}>
                    {dishes.map((dish) => {
                      const qty = qtyOf(dish.id);
                      return (
                        <li key={dish.id} className="row dish-row">
                          <span>
                            <strong>{dish.name}</strong>
                            <small>{money(dish.price)}</small>
                          </span>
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
                <div className="card">
                  <h2 style={{ marginTop: 0 }}>Your cart</h2>
                  {cart.lines.length === 0 ? (
                    <Empty>Add dishes from the menu to start your order.</Empty>
                  ) : (
                    <>
                      <small style={{ display: 'block', marginBottom: '0.6rem' }}>
                        From {cart.restaurantName}
                      </small>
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
                      <div className="row" style={{ marginTop: '0.75rem' }}>
                        <strong>Item total</strong>
                        <strong>{money(total)}</strong>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ width: '100%', marginTop: '0.75rem' }}
                        onClick={() => void navigate('/checkout')}
                      >
                        Continue to checkout
                      </button>
                    </>
                  )}
                </div>
              </aside>
            </div>
          );
        }}
      </Loaded>

      {itemCount > 0 && (
        <div className="mobile-cart-bar">
          <Link className="btn btn-primary mobile-cart-link" to="/checkout">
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

      <Dialog open={pendingSwitch !== null} title="Start a new cart?" onClose={cancelSwitch}>
        <p style={{ marginTop: 0 }}>
          Your cart already has items from <strong>{cart.restaurantName}</strong>. Start a new cart
          from <strong>{pendingSwitch?.restaurant.name}</strong>?
        </p>
        <div className="actions">
          <Button variant="secondary" onClick={cancelSwitch}>
            Keep current
          </Button>
          <Button variant="primary" onClick={confirmSwitch}>
            Start new
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
