import type { ReactNode } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import { LOGIN_HERO_ART } from '../media';

export function AuthLayout({ eyebrow, children }: { eyebrow?: string; children: ReactNode }) {
  return (
    <div className="login-split">
      <aside className="login-hero" aria-hidden="true">
        <img src={LOGIN_HERO_ART} alt="" />
        <div className="login-hero-copy">
          <span className="brand-wordmark">
            <UtensilsCrossed size={24} aria-hidden="true" />
            <span>tomato</span>
          </span>
          <p>Warm kitchens across Bengaluru, tracked live to your table.</p>
        </div>
      </aside>

      <section className="login-panel">
        <div className="auth-panel-inner">
          {eyebrow && <p className="auth-eyebrow">{eyebrow}</p>}
          {children}
        </div>
      </section>
    </div>
  );
}
