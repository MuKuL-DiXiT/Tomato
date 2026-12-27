import type { UseQueryResult } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Minus,
  Plus,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { STATUS_LABEL } from './format';
import type { OrderStatus, VerificationStatus } from './types';

export function Button({
  variant = 'primary',
  loading = false,
  className = '',
  disabled,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
}) {
  return (
    <button
      type="button"
      className={`btn btn-${variant} ${className}`.trim()}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {children}
    </button>
  );
}

export function QuantityControl({
  quantity,
  itemName,
  onAdd,
  onChange,
}: {
  quantity: number;
  itemName: string;
  onAdd: () => void;
  onChange: (next: number) => void;
}) {
  if (quantity <= 0) {
    return (
      <button
        type="button"
        className="btn btn-secondary qty-add"
        aria-label={`Add ${itemName}`}
        onClick={onAdd}
      >
        <Plus size={15} aria-hidden="true" />
        <span>Add</span>
      </button>
    );
  }
  return (
    <span className="stepper" role="group" aria-label={`${itemName} quantity`}>
      <button
        type="button"
        className="quiet icon-btn"
        aria-label={`Remove one ${itemName}`}
        onClick={() => onChange(quantity - 1)}
      >
        <Minus size={15} aria-hidden="true" />
      </button>
      <output aria-label={`${itemName} in cart`}>{quantity}</output>
      <button
        type="button"
        className="quiet icon-btn"
        aria-label={`Add one ${itemName}`}
        onClick={() => onChange(quantity + 1)}
      >
        <Plus size={15} aria-hidden="true" />
      </button>
    </span>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="radio"
          aria-checked={value === opt.value}
          className={`seg-btn${value === opt.value ? ' active' : ''}`}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function Dialog({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);

  if (!open) return null;
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-card">
        <div className="row" style={{ marginBottom: '0.75rem' }}>
          <h2 id="dialog-title" style={{ margin: 0 }}>
            {title}
          </h2>
          <button type="button" className="quiet icon-btn" aria-label="Close" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, open]);

  if (!open) return null;
  return (
    <div
      className="sheet-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="sheet-modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-handle" aria-hidden="true" />
        <div className="row" style={{ marginBottom: '0.75rem' }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button type="button" className="quiet icon-btn" aria-label="Close" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

interface ToastItem {
  id: string;
  message: string;
  tone?: 'neutral' | 'success' | 'danger';
}

const ToastContext = createContext<{
  showToast: (msg: string, tone?: ToastItem['tone']) => void;
} | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const showToast = useCallback((message: string, tone: ToastItem['tone'] = 'neutral') => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev, { id, message, tone }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3_500);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone ?? 'neutral'}`}>
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be inside ToastProvider');
  return ctx;
}

export function ErrorNote({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div className="note error" role="alert">
      <span className="inline-icon">
        <AlertCircle size={18} aria-hidden="true" />
        <span>{error.message}</span>
      </span>
      {onRetry && (
        <button type="button" className="quiet" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function SkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="restaurant-grid" aria-label="Loading restaurants" role="status">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="rest-card skeleton-card">
          <div className="rest-cover skeleton-shimmer" />
          <div className="rest-body">
            <div className="skeleton-line wide" />
            <div className="skeleton-line" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Loading and error states for a query, so no screen forgets one. */
export function Loaded<T>({
  query,
  fallback,
  children,
}: {
  query: UseQueryResult<T, Error>;
  fallback?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (query.data === undefined) {
    if (query.error) {
      return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />;
    }
    return (
      fallback ?? (
        <div className="skeleton-stack" role="status" aria-label="Loading">
          <div className="skeleton-line wide" />
          <div className="skeleton-line" />
        </div>
      )
    );
  }
  return (
    <>
      {query.error && <ErrorNote error={query.error} onRetry={() => void query.refetch()} />}
      {children(query.data)}
    </>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function StatusTag({ status }: { status: OrderStatus }) {
  return <span className={`tag ${status.toLowerCase()}`}>{STATUS_LABEL[status]}</span>;
}

const VERIFY_META: Record<VerificationStatus, { label: string; icon: ReactNode }> = {
  VERIFIED: { label: 'Verified', icon: <ShieldCheck size={13} aria-hidden="true" /> },
  PENDING: { label: 'Pending', icon: <Clock size={13} aria-hidden="true" /> },
  REJECTED: { label: 'Rejected', icon: <XCircle size={13} aria-hidden="true" /> },
};

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  const { label, icon } = VERIFY_META[status];
  return (
    <span className={`badge ${status.toLowerCase()}`}>
      {icon}
      <span>{label}</span>
    </span>
  );
}

export function SuccessToast({ message }: { message: string }) {
  return (
    <div className="note success" role="status">
      <span className="inline-icon">
        <CheckCircle2 size={18} aria-hidden="true" />
        <span>{message}</span>
      </span>
    </div>
  );
}

export function Items({ items }: { items: { name: string; quantity: number }[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="items">
      {items.map((item, i) => (
        <li key={i}>
          {item.quantity} × {item.name}
        </li>
      ))}
    </ul>
  );
}
