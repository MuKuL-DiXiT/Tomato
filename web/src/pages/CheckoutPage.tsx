import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, ShieldAlert, ShoppingBag } from 'lucide-react';
import { useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api';
import { useCart } from '../cart';
import { money } from '../format';
import { LazyMap as MapView } from '../LazyMap';
import type { Order } from '../types';
import { Button, Card, EmptyState, ErrorState, Input, PageHeader, QuantityControl } from '../ui';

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
        <PageHeader backTo="/" backLabel="Browse restaurants" title="Checkout" />
        <EmptyState
          icon={<ShoppingBag size={28} aria-hidden="true" />}
          title="Your cart is empty"
          description="Add dishes from a restaurant menu before checking out."
          action={
            <Link className="ds-btn ds-btn-primary" to="/">
              Browse restaurants
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <PageHeader
        backTo={`/restaurants/${cart.restaurantId}`}
        backLabel={`Back to ${cart.restaurantName}`}
        title="Checkout"
        subtitle={`Order from ${cart.restaurantName}`}
      />

      {undoLine && (
        <div className="note" role="status">
          <span>Removed {undoLine.name}</span>
          <Button variant="ghost" size="sm" onClick={undoRemove}>
            Undo
          </Button>
        </div>
      )}

      <div className="checkout-grid">
        <div className="stack-lg">
          <Card className="stack-md">
            <h2 style={{ margin: 0 }}>Delivery location</h2>
            <MapView
              pins={[{ ...cart.drop, id: 'checkout-drop', kind: 'home', label: 'Delivery pin' }]}
              label="Delivery location map"
              height={180}
            />
            <Input
              label="Address note"
              value={cart.address}
              maxLength={500}
              onChange={(e) => setLocation(cart.drop, e.target.value)}
            />
          </Card>

          <Card className="stack-md">
            <h2 style={{ margin: 0 }}>Payment</h2>
            <div className="note" role="note">
              <span className="inline-icon">
                <ShieldAlert size={16} aria-hidden="true" />
                <span>
                  Demo payment: payment is confirmed on the next screen using the mock webhook.
                </span>
              </span>
            </div>
          </Card>
        </div>

        <aside className="cart-aside" aria-label="Order summary">
          <Card className="stack-md">
            <h2 style={{ margin: 0 }}>Order summary</h2>
            <ul className="list">
              {cart.lines.map((line) => (
                <li key={line.id} className="row">
                  <span>
                    <strong>{line.name}</strong>
                    <small style={{ display: 'block' }}>{money(line.price * line.quantity)}</small>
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
              className="stack-xs"
              style={{ paddingTop: '12px', borderTop: '1px solid var(--border)' }}
            >
              <div className="row">
                <small>Item subtotal</small>
                <span>{money(total)}</span>
              </div>
              <div className="row">
                <strong>Order total (server verified)</strong>
                <strong>{money(total)}</strong>
              </div>
            </div>

            {place.error && <ErrorState error={place.error} onRetry={() => place.mutate()} />}

            <Button
              variant="primary"
              loading={place.isPending}
              disabled={place.isPending || place.isSuccess}
              style={{ width: '100%' }}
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
            </Button>
          </Card>
        </aside>
      </div>
    </div>
  );
}
