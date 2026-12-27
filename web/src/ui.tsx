import type { UseQueryResult } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { Link } from 'react-router';
import { STATUS_LABEL } from './format';
import type { OrderStatus, VerificationStatus } from './types';

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  disabled,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'md' | 'sm';
  loading?: boolean;
}) {
  return (
    <button
      type="button"
      className={`ds-btn ds-btn-${variant}${size === 'sm' ? ' ds-btn-sm' : ''} ${className}`.trim()}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Input({
  label,
  error,
  hint,
  rightAdornment,
  className = '',
  id,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
  rightAdornment?: ReactNode;
}) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const errId = `${inputId}-err`;
  const hintId = `${inputId}-hint`;
  const describedBy = [error ? errId : null, hint ? hintId : null].filter(Boolean).join(' ');

  return (
    <div className={`ds-field ${className}`.trim()}>
      <label className="ds-field-label" htmlFor={inputId}>
        {label}
      </label>
      <div className="ds-input-wrap">
        <input
          id={inputId}
          className={`ds-input${rightAdornment ? ' has-right' : ''}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          {...rest}
        />
        {rightAdornment && <div className="ds-input-right">{rightAdornment}</div>}
      </div>
      {hint && (
        <span id={hintId} className="ds-field-hint">
          {hint}
        </span>
      )}
      {error && (
        <span id={errId} className="ds-field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function Select({
  label,
  error,
  hint,
  className = '',
  id,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <div className={`ds-field ${className}`.trim()}>
      <label className="ds-field-label" htmlFor={selectId}>
        {label}
      </label>
      <select id={selectId} className="ds-select" aria-invalid={error ? true : undefined} {...rest}>
        {children}
      </select>
      {hint && <span className="ds-field-hint">{hint}</span>}
      {error && (
        <span className="ds-field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function Card({
  variant = 'surface',
  compact = false,
  className = '',
  children,
}: {
  variant?: 'surface' | 'raised';
  compact?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`ds-card${variant === 'raised' ? ' raised' : ''}${compact ? ' compact' : ''} ${className}`.trim()}
    >
      {children}
    </div>
  );
}

export type BadgeTone = 'neutral' | 'accent' | 'cream' | 'success' | 'warning' | 'danger';

export function Badge({
  tone = 'neutral',
  icon,
  children,
  className = '',
}: {
  tone?: BadgeTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`ds-badge ${tone} ${className}`.trim()}>
      {icon}
      <span>{children}</span>
    </span>
  );
}

export function QuantityControl({
  quantity,
  itemName,
  onAdd,
  onChange,
  disabled = false,
}: {
  quantity: number;
  itemName: string;
  onAdd: () => void;
  onChange: (next: number) => void;
  disabled?: boolean;
}) {
  if (quantity <= 0) {
    return (
      <Button
        variant="secondary"
        size="sm"
        className="qty-add"
        aria-label={`Add ${itemName}`}
        disabled={disabled}
        onClick={onAdd}
      >
        <Plus size={15} aria-hidden="true" />
        <span>Add</span>
      </Button>
    );
  }
  return (
    <span className="stepper" role="group" aria-label={`${itemName} quantity`}>
      <button
        type="button"
        className="quiet icon-btn"
        aria-label={`Remove one ${itemName}`}
        disabled={disabled}
        onClick={() => onChange(quantity - 1)}
      >
        <Minus size={15} aria-hidden="true" />
      </button>
      <output aria-label={`${itemName} in cart`}>{quantity}</output>
      <button
        type="button"
        className="quiet icon-btn"
        aria-label={`Add one ${itemName}`}
        disabled={disabled}
        onClick={() => onChange(quantity + 1)}
      >
        <Plus size={15} aria-hidden="true" />
      </button>
    </span>
  );
}

export function Tabs<T extends string>({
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
    <div className="ds-tabs" role="tablist" aria-label={label}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={value === opt.value}
          className="ds-tab"
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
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
    <div className="ds-tabs" role="radiogroup" aria-label={label}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="radio"
          aria-checked={value === opt.value}
          className="ds-tab"
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({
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
  const titleId = useId();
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
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-card">
        <div className="row" style={{ marginBottom: '0.75rem' }}>
          <h2 id={titleId} style={{ margin: 0 }}>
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

export const Dialog = Modal;

export function Drawer({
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

export const Sheet = Drawer;

export function Table({
  headers,
  children,
  caption,
}: {
  headers: ReactNode[];
  children: ReactNode;
  caption?: string;
}) {
  return (
    <div className="ds-table-wrap">
      <table className="ds-table">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={i} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  backTo,
  backLabel = 'Back',
  actions,
}: {
  title: string;
  subtitle?: string;
  backTo?: string;
  backLabel?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="ds-page-header">
      <div>
        {backTo && (
          <Link className="back" to={backTo}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span>{backLabel}</span>
          </Link>
        )}
        <h1>{title}</h1>
        {subtitle && <p className="ds-page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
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

export function ErrorState({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div className="ds-error" role="alert">
      <span className="inline-icon">
        <AlertCircle size={18} aria-hidden="true" />
        <span>{error.message}</span>
      </span>
      {onRetry && (
        <Button variant="ghost" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export const ErrorNote = ErrorState;

export function Skeleton({ width = '100%', height = '18px' }: { width?: string; height?: string }) {
  return <div className="ds-skeleton" style={{ width, height }} aria-hidden="true" />;
}

export function SkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="restaurant-grid" aria-label="Loading restaurants" role="status">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="rest-card skeleton-card">
          <div className="rest-cover ds-skeleton" />
          <div className="rest-body">
            <Skeleton width="70%" height="20px" />
            <Skeleton width="45%" height="14px" />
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
      return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
    }
    return (
      fallback ?? (
        <div className="skeleton-stack" role="status" aria-label="Loading">
          <Skeleton width="60%" height="20px" />
          <Skeleton width="90%" height="16px" />
        </div>
      )
    );
  }
  return (
    <>
      {query.error && <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
      {children(query.data)}
    </>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  children,
}: {
  icon?: ReactNode;
  title?: string;
  description?: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="ds-empty">
      {icon}
      {title && <strong>{title}</strong>}
      {description && <p style={{ margin: 0 }}>{description}</p>}
      {children}
      {action}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <EmptyState>{children}</EmptyState>;
}

const ORDER_STATUS_META: Record<OrderStatus, { tone: BadgeTone; icon: ReactNode }> = {
  PLACED: { tone: 'neutral', icon: <Clock size={13} aria-hidden="true" /> },
  ACCEPTED: { tone: 'accent', icon: <Clock size={13} aria-hidden="true" /> },
  READY: { tone: 'warning', icon: <Package size={13} aria-hidden="true" /> },
  PICKED_UP: { tone: 'cream', icon: <Truck size={13} aria-hidden="true" /> },
  DELIVERED: { tone: 'success', icon: <CheckCircle2 size={13} aria-hidden="true" /> },
  CANCELLED: { tone: 'danger', icon: <XCircle size={13} aria-hidden="true" /> },
};

export function StatusTag({ status }: { status: OrderStatus }) {
  const meta = ORDER_STATUS_META[status];
  return (
    <Badge tone={meta.tone} icon={meta.icon}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

const VERIFY_META: Record<VerificationStatus, { label: string; tone: BadgeTone; icon: ReactNode }> =
  {
    VERIFIED: {
      label: 'Verified',
      tone: 'success',
      icon: <ShieldCheck size={13} aria-hidden="true" />,
    },
    PENDING: {
      label: 'Pending',
      tone: 'warning',
      icon: <Clock size={13} aria-hidden="true" />,
    },
    REJECTED: {
      label: 'Rejected',
      tone: 'danger',
      icon: <XCircle size={13} aria-hidden="true" />,
    },
  };

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  const { label, tone, icon } = VERIFY_META[status];
  return (
    <Badge tone={tone} icon={icon}>
      {label}
    </Badge>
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
