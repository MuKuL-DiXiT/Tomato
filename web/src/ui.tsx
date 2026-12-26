import type { UseQueryResult } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Clock, ShieldCheck, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { STATUS_LABEL } from './format';
import type { OrderStatus, VerificationStatus } from './types';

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

/** Loading and error states for a query, so no screen forgets one. */
export function Loaded<T>({
  query,
  children,
}: {
  query: UseQueryResult<T, Error>;
  children: (data: T) => ReactNode;
}) {
  if (query.data === undefined) {
    if (query.error) {
      return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />;
    }
    return (
      <div className="skeleton-stack" role="status" aria-label="Loading">
        <div className="skeleton-line wide" />
        <div className="skeleton-line" />
      </div>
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
