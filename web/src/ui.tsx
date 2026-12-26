import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { STATUS_LABEL } from './format';
import type { OrderStatus } from './types';

export function ErrorNote({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div className="note error" role="alert">
      <span>{error.message}</span>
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
      <p className="loading" role="status">
        Loading…
      </p>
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
