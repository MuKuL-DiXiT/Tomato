import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api';
import { CITY_CENTER, CITY_ZONES } from '../city';
import { LazyMap as MapView } from '../LazyMap';
import { useSession } from '../session';
import type { LatLng, Session } from '../types';
import { ErrorNote } from '../ui';

type Mode = 'login' | 'customer' | 'restaurant';

const DEMO_ACCOUNTS = [
  { label: 'Customer', email: 'customer@demo.test' },
  { label: 'Restaurant', email: 'restaurant1@demo.test' },
  { label: 'Rider', email: 'rider1@demo.test' },
  { label: 'Admin', email: 'admin@demo.test' },
];

export function LoginPage() {
  const { signIn } = useSession();
  const [mode, setMode] = useState<Mode>('login');
  const [location, setLocation] = useState<LatLng>(CITY_CENTER);
  const [address, setAddress] = useState('MG Road, Bengaluru');
  const [dishes, setDishes] = useState<{ name: string; priceRupees: string }[]>([
    { name: 'Signature Platter', priceRupees: '249' },
    { name: 'Masala Chai', priceRupees: '49' },
  ]);

  const submit = useMutation({
    mutationFn: (body: Record<string, unknown>) => {
      if (mode === 'restaurant') {
        return api<Session>('POST', '/api/restaurants/register', body);
      }
      return api<Session>(
        'POST',
        mode === 'customer' ? '/api/auth/register' : '/api/auth/login',
        body,
      );
    },
    onSuccess: signIn,
  });

  const demoLogin = (email: string) => {
    submit.reset();
    setMode('login');
    submit.mutate({ email, password: 'demo-pass-1234' });
  };

  return (
    <main className={mode === 'restaurant' ? 'login wide' : 'login'}>
      <h1 className="brand">Tomato</h1>
      <p style={{ margin: '0.25rem 0 1rem', color: 'var(--soft)' }}>
        Real-time city food delivery &amp; dispatch
      </p>

      <div className="tabs" role="tablist" aria-label="Account mode">
        {(
          [
            ['login', 'Sign in'],
            ['customer', 'Sign up'],
            ['restaurant', 'Partner Restaurant'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={mode === key}
            onClick={() => {
              submit.reset();
              setMode(key);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = Object.fromEntries(new FormData(e.currentTarget));
          if (mode === 'restaurant') {
            const menu = dishes
              .filter((d) => d.name.trim() && Number(d.priceRupees) > 0)
              .map((d) => ({
                name: d.name.trim(),
                price: Math.round(Number(d.priceRupees) * 100),
              }));
            submit.mutate({
              name: form.name,
              email: form.email,
              password: form.password,
              cuisine: form.cuisine,
              fssai_license: form.fssai_license,
              prep_minutes: Number(form.prep_minutes || 12),
              address: address.trim() || undefined,
              location,
              menu,
            });
          } else {
            submit.mutate(form);
          }
        }}
      >
        {mode !== 'login' && (
          <label>
            {mode === 'restaurant' ? 'Restaurant name' : 'Your name'}
            <input name="name" autoComplete="name" required maxLength={100} />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            minLength={mode === 'login' ? 1 : 8}
            required
          />
          {mode !== 'login' && <small>At least 8 characters</small>}
        </label>

        {mode === 'restaurant' && (
          <>
            <div className="columns" style={{ gap: '0.75rem' }}>
              <label>
                Cuisine
                <input name="cuisine" defaultValue="North Indian & Grill" required maxLength={80} />
              </label>
              <label>
                Prep time (mins)
                <input
                  name="prep_minutes"
                  type="number"
                  min={1}
                  max={120}
                  defaultValue={12}
                  required
                />
              </label>
            </div>
            <label>
              FSSAI / Business License No.
              <input
                name="fssai_license"
                placeholder="FSSAI-11223344556677"
                required
                minLength={5}
                maxLength={40}
              />
            </label>
            <div>
              <span style={{ fontWeight: 600, display: 'block', marginBottom: '0.35rem' }}>
                Pick restaurant location on city map
              </span>
              <div className="chip-row" style={{ marginBottom: '0.5rem' }}>
                {CITY_ZONES.map((z) => (
                  <button
                    key={z.id}
                    type="button"
                    className="chip"
                    onClick={() => {
                      setLocation(z.location);
                      setAddress(`${z.name}, Bengaluru`);
                    }}
                  >
                    {z.name}
                  </button>
                ))}
              </div>
              <MapView
                pins={[
                  { ...location, id: 'new-rest', kind: 'restaurant', label: 'Restaurant pin' },
                ]}
                label="Click on the map to set restaurant location"
                onPick={(pos) => setLocation(pos)}
                height={210}
              />
              <small>
                Selected: {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
              </small>
            </div>
            <label>
              Street address
              <input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} />
            </label>
            <div className="menu-builder">
              <span style={{ fontWeight: 600 }}>Initial menu (prices in ₹)</span>
              {dishes.map((d, idx) => (
                <div key={idx} className="menu-draft-row">
                  <input
                    aria-label={`Dish ${idx + 1} name`}
                    placeholder="Dish name"
                    value={d.name}
                    required
                    onChange={(e) =>
                      setDishes((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, name: e.target.value } : item,
                        ),
                      )
                    }
                  />
                  <input
                    aria-label={`Dish ${idx + 1} price in INR`}
                    type="number"
                    min={1}
                    placeholder="₹"
                    value={d.priceRupees}
                    required
                    onChange={(e) =>
                      setDishes((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, priceRupees: e.target.value } : item,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="quiet"
                    disabled={dishes.length <= 1}
                    onClick={() => setDishes((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="quiet"
                onClick={() => setDishes((prev) => [...prev, { name: '', priceRupees: '150' }])}
              >
                + Add dish
              </button>
            </div>
          </>
        )}

        {submit.error && <ErrorNote error={submit.error} />}
        <button type="submit" disabled={submit.isPending}>
          {submit.isPending
            ? 'One moment…'
            : mode === 'login'
              ? 'Sign in'
              : mode === 'customer'
                ? 'Create customer account'
                : 'Submit restaurant for verification'}
        </button>
      </form>

      <div className="demo-quick">
        <p>Quick Demo Sign-In (password: demo-pass-1234)</p>
        <div className="chip-row">
          {DEMO_ACCOUNTS.map((acc) => (
            <button
              key={acc.email}
              type="button"
              className="chip"
              disabled={submit.isPending}
              onClick={() => demoLogin(acc.email)}
            >
              {acc.label}
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}
