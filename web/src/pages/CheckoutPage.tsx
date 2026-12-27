import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, ShieldAlert } from 'lucide-react';
import { useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api';
import { useCart } from '../cart';
import { money } from '../format';
import { LazyMap as MapView } from '../LazyMap';
import type { Order } from '../types';
import { Empty, ErrorNote, QuantityControl } from '../ui';

export default function CheckoutPage() {
  const navigate = useNavigate();
  const { cart, total, undoLine, setQuantity, undoRemove, clearCart, setLocation } = useCart();
  const attempt = useRef({ fingerprint: '', key: '' });

  const place = useMutation({
    mutationFn: () => {
      const body = {
        restaurant_id: cart.restaurantId,
        items: cart.lines.map((l) => ({ menu_item_id: l.id, quantity: l.quantity })),
        drop: cart.drop,
        ...(cart.address.trim() ? { drop_address: cart.address.trim() } : {}),
      };
      const fingerprint = JSON.stringify(body);
      if (attempt.current.fingerprint !== fingerprint) {
        attempt.current = { fingerprint, key: crypto.randomUUID() };
      }
      return api<Order>('POST', '/api/orders', body, {
        'idempotency-key': attempt.current.key,
      });
    },
    onSuccess: (order) => {
      attempt.current = { fingerprint: '', key: '' };
      clearCart();
      window.setTimeout(() => void navigate(`/orders/${order.id}`), 450);
    },
  });

  if (cart.lines.length === 0) {
    return (
      <div className="stack-lg">
        <Link className="back inline-icon" to="/">
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Browse restaurants</span>
        </Link>
        <Empty>Your cart is empty.</Empty>
      </div>
    );
  }

  return (
    <div className="stack-lg" style={{ maxWidth: 680 }}>
      <Link className="back inline-icon" to={`/restaurants/${cart.restaurantId}`}>
        <ArrowLeft size={16} aria-hidden="true" />
        <span>Back to {cart.restaurantName}</span>
      </Link>

      <h1 style={{ margin: 0 }}>Checkout</h1>

      {undoLine && (
        <div className="note" role="status">
          <span>Removed {undoLine.name}</span>
          <button type="button" className="quiet" onClick={undoRemove}>
            Undo
          </button>
        </div>
      )}

      <section className="card" aria-label="Delivery address">
        <h2 style={{ marginTop: 0 }}>Delivery location</h2>
        <MapView
          pins={[{ ...cart.drop, id: 'checkout-drop', kind: 'home', label: 'Delivery pin' }]}
          label="Delivery location map"
          height={160}
        />
        <label style={{ marginTop: '0.6rem' }}>
          Address note
          <input
            value={cart.address}
            maxLength={500}
            onChange={(e) => setLocation(cart.drop, e.target.value)}
          />
        </label>
      </section>

      <section className="card" aria-label="Order items">
        <h2 style={{ marginTop: 0 }}>{cart.restaurantName}</h2>
        <ul className="list">
          {cart.lines.map((line) => (
            <li key={line.id} className="row">
              <span>
                <strong>{line.name}</strong>
                <small>{money(line.price * line.quantity)}</small>
              </span>
              <QuantityControl
                quantity={line.quantity}
                itemName={line.name}
                onAdd={() => setQuantity(line.id, line.quantity + 1)}
                onChange={(next) => setQuantity(line.id, next)}
              />
            </li>
          ))}
        </ul>
        <div
          className="row"
          style={{
            marginTop: '0.75rem',
            paddingTop: '0.75rem',
            borderTop: '1px solid var(--line)',
          }}
        >
          <strong>Order total (server verified)</strong>
          <strong>{money(total)}</strong>
        </div>
      </section>

      <div className="note" role="note">
        <span className="inline-icon">
          <ShieldAlert size={16} aria-hidden="true" />
          <span>Demo payment: payment happens on the next screen using the mock webhook.</span>
        </span>
      </div>

      {place.error && <ErrorNote error={place.error} />}

      <button
        type="button"
        className="btn btn-primary"
        disabled={place.isPending || place.isSuccess}
        onClick={() => place.mutate()}
      >
        {place.isSuccess ? (
          <span className="inline-icon">
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>Order placed</span>
          </span>
        ) : place.isPending ? (
          'Placing order…'
        ) : (
          `Place order · ${money(total)}`
        )}
      </button>
    </div>
  );
}
