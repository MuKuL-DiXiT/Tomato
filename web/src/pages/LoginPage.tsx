import { useMutation } from '@tanstack/react-query';
import { Check, ChefHat, Eye, EyeOff, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api';
import { CITY_CENTER, CITY_ZONES } from '../city';
import { LazyMap as MapView } from '../LazyMap';
import { useSession } from '../session';
import type { LatLng, Session } from '../types';
import { Badge, Button, Card, ErrorState, Input, Tabs } from '../ui';
import { AuthLayout } from './AuthLayout';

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

  const [nameValue, setNameValue] = useState('');
  const [emailValue, setEmailValue] = useState('');
  const [pwValue, setPwValue] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [touched, setTouched] = useState<{ email?: boolean; pw?: boolean; name?: boolean }>({});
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
    setTouched({});
    const path =
      next === 'login'
        ? '/login'
        : next === 'customer'
          ? '/register/customer'
          : '/register/restaurant';
    void navigate(path, { replace: true });
  };

  const emailError =
    touched.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue.trim())
      ? 'Enter a valid email address.'
      : undefined;
  const pwError =
    touched.pw && (mode === 'customer' ? pwValue.length < 8 : pwValue.length === 0)
      ? mode === 'customer'
        ? 'Use at least 8 characters.'
        : 'Enter your password.'
      : undefined;
  const nameError =
    mode === 'customer' && touched.name && !nameValue.trim() ? 'Enter your name.' : undefined;

  const partnerEmailError =
    touched.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())
      ? 'Enter a valid owner email.'
      : undefined;
  const partnerPwError =
    touched.pw && pwValue.length < 8 ? 'Use at least 8 characters.' : undefined;

  const title =
    mode === 'login'
      ? 'Welcome back'
      : mode === 'customer'
        ? 'Create your account'
        : 'Partner with Tomato';
  const subtitle =
    mode === 'login'
      ? 'Sign in to order food, manage your kitchen, or deliver.'
      : mode === 'customer'
        ? 'Order from Bengaluru kitchens with live rider tracking.'
        : 'Onboard your kitchen in four quick steps and go live after verification.';

  const passwordToggle = (
    <button
      type="button"
      className="quiet icon-btn pw-toggle"
      aria-label={showPw ? 'Hide password' : 'Show password'}
      onClick={() => setShowPw((v) => !v)}
    >
      {showPw ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
    </button>
  );

  return (
    <AuthLayout eyebrow="Bengaluru delivery">
      <div className="stack-md">
        <div>
          <h1 style={{ margin: 0 }}>{title}</h1>
          <p style={{ margin: '6px 0 0', color: 'var(--text-muted)' }}>{subtitle}</p>
        </div>

        <Tabs
          label="Account mode"
          options={[
            { value: 'login', label: 'Sign in' },
            { value: 'customer', label: 'Customer' },
            { value: 'restaurant', label: 'Partner kitchen' },
          ]}
          value={mode}
          onChange={switchMode}
        />

        {mode === 'customer' && (
          <Badge tone="accent" icon={<ShoppingBag size={13} aria-hidden="true" />}>
            Customer account — order &amp; track live
          </Badge>
        )}
        {mode === 'restaurant' && (
          <Badge tone="cream" icon={<ChefHat size={13} aria-hidden="true" />}>
            Restaurant partner — kitchen dashboard &amp; menu onboarding
          </Badge>
        )}

        <form
          className={`stack-md${shake ? ' shake' : ''}`}
          onSubmit={(e) => {
            e.preventDefault();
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
              submit.mutate({
                ...(mode === 'customer' ? { name: nameValue.trim() } : {}),
                email: emailValue.trim(),
                password: pwValue,
              });
            }
          }}
        >
          {mode !== 'restaurant' ? (
            <>
              {mode === 'customer' && (
                <Input
                  label="Your name"
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={100}
                  value={nameValue}
                  error={nameError}
                  onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                  onChange={(e) => setNameValue(e.target.value)}
                />
              )}
              <Input
                label="Email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={emailValue}
                error={emailError}
                onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                onChange={(e) => setEmailValue(e.target.value)}
              />
              <Input
                label="Password"
                name="password"
                type={showPw ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                minLength={mode === 'login' ? 1 : 8}
                required
                value={pwValue}
                error={pwError}
                rightAdornment={passwordToggle}
                onBlur={() => setTouched((t) => ({ ...t, pw: true }))}
                onChange={(e) => setPwValue(e.target.value)}
              />
              {mode === 'customer' && (
                <ul className="pw-rules">
                  <li className={pwValue.length >= 8 ? 'met' : ''}>
                    <Check size={13} aria-hidden="true" /> At least 8 characters
                  </li>
                </ul>
              )}
              {mode === 'login' && (
                <div style={{ textAlign: 'right', marginTop: '-4px' }}>
                  <Link className="quiet-link" to="/forgot-password">
                    Forgot password?
                  </Link>
                </div>
              )}
              {submit.error && <ErrorState error={submit.error} />}
              <Button type="submit" loading={submit.isPending}>
                {submit.isPending
                  ? 'One moment…'
                  : mode === 'login'
                    ? 'Sign in'
                    : 'Create customer account'}
              </Button>
            </>
          ) : (
            <Card compact className="stack-md">
              <div className="wizard-progress" aria-label={`Step ${step} of 4`}>
                <div className="wizard-fill" style={{ width: `${(step / 4) * 100}%` }} />
              </div>
              <small>
                Step {step} of 4 —{' '}
                {step === 1
                  ? 'Owner credentials'
                  : step === 2
                    ? 'Kitchen & license'
                    : step === 3
                      ? 'Pickup location'
                      : 'Starter menu'}
              </small>

              {step === 1 && (
                <>
                  <Input
                    label="Owner / Restaurant Email"
                    type="email"
                    value={draft.email}
                    error={partnerEmailError}
                    onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                    onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
                    required
                  />
                  <Input
                    label="Password (at least 8 characters)"
                    type={showPw ? 'text' : 'password'}
                    minLength={8}
                    value={pwValue}
                    error={partnerPwError}
                    rightAdornment={passwordToggle}
                    onBlur={() => setTouched((t) => ({ ...t, pw: true }))}
                    onChange={(e) => setPwValue(e.target.value)}
                    required
                  />
                </>
              )}

              {step === 2 && (
                <>
                  <Input
                    label="Restaurant name"
                    value={draft.name}
                    onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                    required
                    maxLength={120}
                  />
                  <div className="columns" style={{ gap: '12px' }}>
                    <Input
                      label="Cuisine"
                      value={draft.cuisine}
                      onChange={(e) => setDraft((d) => ({ ...d, cuisine: e.target.value }))}
                      required
                    />
                    <Input
                      label="Prep time (mins)"
                      type="number"
                      min={1}
                      max={120}
                      value={draft.prepMinutes}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, prepMinutes: Number(e.target.value) }))
                      }
                      required
                    />
                  </div>
                  <Input
                    label="FSSAI / Business License No."
                    value={draft.fssai}
                    placeholder="FSSAI-11223344556677"
                    onChange={(e) => setDraft((d) => ({ ...d, fssai: e.target.value }))}
                    required
                  />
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
                  <Input
                    label="Street address"
                    value={draft.address}
                    onChange={(e) => setDraft((d) => ({ ...d, address: e.target.value }))}
                    maxLength={300}
                  />
                </>
              )}

              {step === 4 && (
                <div className="menu-builder">
                  <span style={{ fontWeight: 500 }}>Initial menu (prices in ₹)</span>
                  {draft.dishes.map((d, idx) => (
                    <div key={idx} className="menu-draft-row">
                      <input
                        className="ds-input"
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
                        className="ds-input"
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
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove dish ${idx + 1}`}
                        disabled={draft.dishes.length <= 1}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            dishes: prev.dishes.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </Button>
                    </div>
                  ))}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        dishes: [...prev.dishes, { name: '', priceRupees: '150' }],
                      }))
                    }
                  >
                    <Plus size={15} aria-hidden="true" />
                    <span>Add dish</span>
                  </Button>
                </div>
              )}

              {submit.error && <ErrorState error={submit.error} />}
              <div className="actions">
                {step > 1 && (
                  <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>
                    Back
                  </Button>
                )}
                {step < 4 ? (
                  <Button variant="primary" onClick={() => setStep((s) => s + 1)}>
                    Next
                  </Button>
                ) : (
                  <Button type="submit" loading={submit.isPending}>
                    {submit.isPending ? 'Submitting…' : 'Submit for verification'}
                  </Button>
                )}
              </div>
            </Card>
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
      </div>
    </AuthLayout>
  );
}
