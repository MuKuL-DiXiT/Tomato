import { useMutation } from '@tanstack/react-query';
import { Check, Eye, EyeOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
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

const DRAFT_KEY = 'tomato.restaurant.draft';

interface RestaurantDraft {
  name: string;
  email: string;
  cuisine: string;
  fssai: string;
  prepMinutes: number;
  address: string;
  location: LatLng;
  dishes: { name: string; priceRupees: string }[];
}

function readDraft(): RestaurantDraft {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (raw) return JSON.parse(raw) as RestaurantDraft;
  } catch {
    // ignore
  }
  return {
    name: '',
    email: '',
    cuisine: 'North Indian & Grill',
    fssai: '',
    prepMinutes: 12,
    address: 'MG Road, Bengaluru',
    location: CITY_CENTER,
    dishes: [
      { name: 'Signature Platter', priceRupees: '249' },
      { name: 'Masala Chai', priceRupees: '49' },
    ],
  };
}

export function LoginPage({ initialMode = 'login' }: { initialMode?: Mode }) {
  const { signIn } = useSession();
  const navigate = useNavigate();
  const mode = initialMode;
  const [showPw, setShowPw] = useState(false);
  const [pwValue, setPwValue] = useState('');
  const [shake, setShake] = useState(false);
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState<RestaurantDraft>(readDraft);

  useEffect(() => {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [draft]);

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
    onSuccess: (sess) => {
      sessionStorage.removeItem(DRAFT_KEY);
      signIn(sess);
    },
    onError: () => {
      setShake(true);
      window.setTimeout(() => setShake(false), 320);
    },
  });

  const demoLogin = (email: string) => {
    submit.reset();
    submit.mutate({ email, password: 'demo-pass-1234' });
  };

  const switchMode = (next: Mode) => {
    submit.reset();
    const path =
      next === 'login'
        ? '/login'
        : next === 'customer'
          ? '/register/customer'
          : '/register/restaurant';
    void navigate(path, { replace: true });
  };

  return (
    <main className="login-split">
      <aside className="login-hero" aria-hidden="true">
        <img
          src="https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1200&q=80"
          alt=""
        />
        <div className="login-hero-copy">
          <span className="brand-wordmark">tomato</span>
          <p>Fresh food from Bengaluru kitchens, tracked live to your door.</p>
        </div>
      </aside>

      <section className="login-panel">
        <h1 className="brand" style={{ marginBottom: '0.25rem' }}>
          Tomato
        </h1>
        <p style={{ margin: '0 0 1rem', color: 'var(--ink-muted)' }}>
          Real-time city food delivery &amp; dispatch
        </p>

        <div className="tabs" role="tablist" aria-label="Account mode">
          {(
            [
              ['login', 'Sign in'],
              ['customer', 'Sign up'],
              ['restaurant', 'Partner'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              onClick={() => switchMode(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <form
          className={shake ? 'shake' : undefined}
          onSubmit={(e) => {
            e.preventDefault();
            const form = Object.fromEntries(new FormData(e.currentTarget));
            if (mode === 'restaurant') {
              const menu = draft.dishes
                .filter((d) => d.name.trim() && Number(d.priceRupees) > 0)
                .map((d) => ({
                  name: d.name.trim(),
                  price: Math.round(Number(d.priceRupees) * 100),
                }));
              submit.mutate({
                name: draft.name,
                email: draft.email,
                password: pwValue,
                cuisine: draft.cuisine,
                fssai_license: draft.fssai,
                prep_minutes: Number(draft.prepMinutes || 12),
                address: draft.address.trim() || undefined,
                location: draft.location,
                menu,
              });
            } else {
              submit.mutate(form);
            }
          }}
        >
          {mode !== 'restaurant' ? (
            <>
              {mode === 'customer' && (
                <label>
                  Your name
                  <input name="name" autoComplete="name" required maxLength={100} />
                </label>
              )}
              <label>
                Email
                <input name="email" type="email" autoComplete="email" required />
              </label>
              <label>
                Password
                <div className="pw-wrap">
                  <input
                    name="password"
                    type={showPw ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    minLength={mode === 'login' ? 1 : 8}
                    value={pwValue}
                    onChange={(e) => setPwValue(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="quiet icon-btn pw-toggle"
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPw((v) => !v)}
                  >
                    {showPw ? (
                      <EyeOff size={16} aria-hidden="true" />
                    ) : (
                      <Eye size={16} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </label>
              {mode === 'customer' && (
                <ul className="pw-rules">
                  <li className={pwValue.length >= 8 ? 'met' : ''}>
                    <Check size={13} aria-hidden="true" /> At least 8 characters
                  </li>
                </ul>
              )}
              {mode === 'login' && (
                <div style={{ textAlign: 'right', marginTop: '-0.4rem' }}>
                  <Link className="quiet-link" to="/forgot-password">
                    Forgot password?
                  </Link>
                </div>
              )}
              {submit.error && <ErrorNote error={submit.error} />}
              <button type="submit" className="btn btn-primary" disabled={submit.isPending}>
                {submit.isPending
                  ? 'One moment…'
                  : mode === 'login'
                    ? 'Sign in'
                    : 'Create customer account'}
              </button>
            </>
          ) : (
            <div className="stack-md">
              <div className="wizard-progress" aria-label={`Step ${step} of 4`}>
                <div className="wizard-fill" style={{ width: `${(step / 4) * 100}%` }} />
              </div>
              <small>Step {step} of 4</small>

              {step === 1 && (
                <>
                  <label>
                    Owner / Restaurant Email
                    <input
                      type="email"
                      value={draft.email}
                      onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
                      required
                    />
                  </label>
                  <label>
                    Password (at least 8 characters)
                    <input
                      type="password"
                      minLength={8}
                      value={pwValue}
                      onChange={(e) => setPwValue(e.target.value)}
                      required
                    />
                  </label>
                </>
              )}

              {step === 2 && (
                <>
                  <label>
                    Restaurant name
                    <input
                      value={draft.name}
                      onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                      required
                      maxLength={120}
                    />
                  </label>
                  <div className="columns" style={{ gap: '0.75rem' }}>
                    <label>
                      Cuisine
                      <input
                        value={draft.cuisine}
                        onChange={(e) => setDraft((d) => ({ ...d, cuisine: e.target.value }))}
                        required
                      />
                    </label>
                    <label>
                      Prep time (mins)
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={draft.prepMinutes}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, prepMinutes: Number(e.target.value) }))
                        }
                        required
                      />
                    </label>
                  </div>
                  <label>
                    FSSAI / Business License No.
                    <input
                      value={draft.fssai}
                      placeholder="FSSAI-11223344556677"
                      onChange={(e) => setDraft((d) => ({ ...d, fssai: e.target.value }))}
                      required
                    />
                  </label>
                </>
              )}

              {step === 3 && (
                <>
                  <div className="chip-row">
                    {CITY_ZONES.map((z) => (
                      <button
                        key={z.id}
                        type="button"
                        className="chip"
                        onClick={() =>
                          setDraft((d) => ({
                            ...d,
                            location: z.location,
                            address: `${z.name}, Bengaluru`,
                          }))
                        }
                      >
                        {z.name}
                      </button>
                    ))}
                  </div>
                  <MapView
                    pins={[
                      {
                        ...draft.location,
                        id: 'new-rest',
                        kind: 'restaurant',
                        label: 'Restaurant pin',
                      },
                    ]}
                    label="Click on the map to set restaurant location"
                    onPick={(pos) => setDraft((d) => ({ ...d, location: pos }))}
                    height={200}
                  />
                  <label>
                    Street address
                    <input
                      value={draft.address}
                      onChange={(e) => setDraft((d) => ({ ...d, address: e.target.value }))}
                      maxLength={300}
                    />
                  </label>
                </>
              )}

              {step === 4 && (
                <div className="menu-builder">
                  <span style={{ fontWeight: 600 }}>Initial menu (prices in ₹)</span>
                  {draft.dishes.map((d, idx) => (
                    <div key={idx} className="menu-draft-row">
                      <input
                        aria-label={`Dish ${idx + 1} name`}
                        placeholder="Dish name"
                        value={d.name}
                        required
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            dishes: prev.dishes.map((item, i) =>
                              i === idx ? { ...item, name: e.target.value } : item,
                            ),
                          }))
                        }
                      />
                      <input
                        aria-label={`Dish ${idx + 1} price in INR`}
                        type="number"
                        min={1}
                        value={d.priceRupees}
                        required
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            dishes: prev.dishes.map((item, i) =>
                              i === idx ? { ...item, priceRupees: e.target.value } : item,
                            ),
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="quiet"
                        disabled={draft.dishes.length <= 1}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            dishes: prev.dishes.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="quiet"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        dishes: [...prev.dishes, { name: '', priceRupees: '150' }],
                      }))
                    }
                  >
                    + Add dish
                  </button>
                </div>
              )}

              {submit.error && <ErrorNote error={submit.error} />}
              <div className="actions">
                {step > 1 && (
                  <button type="button" className="quiet" onClick={() => setStep((s) => s - 1)}>
                    Back
                  </button>
                )}
                {step < 4 ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setStep((s) => s + 1)}
                  >
                    Next
                  </button>
                ) : (
                  <button type="submit" className="btn btn-primary" disabled={submit.isPending}>
                    {submit.isPending ? 'Submitting…' : 'Submit for verification'}
                  </button>
                )}
              </div>
            </div>
          )}
        </form>

        <div className="demo-quick">
          <p>Explore the demo (password: demo-pass-1234)</p>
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
      </section>
    </main>
  );
}
