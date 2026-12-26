import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from '@prometheus-io/client';

export type Metrics = ReturnType<typeof createMetrics>;

export function createMetrics() {
  const registry = new Registry();
  collectDefaultMetrics({ register: registry });
  const registers = [registry];
  return {
    registry,
    httpDuration: new Histogram({
      name: 'http_request_duration_seconds',
      help: 'HTTP request duration by route',
      labelNames: ['method', 'route', 'status'],
      buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
      registers,
    }),
    offers: new Counter({
      name: 'dispatch_offers_total',
      help: 'Offers by outcome',
      labelNames: ['outcome'],
      registers,
    }),
    dispatchAttempts: new Counter({
      name: 'dispatch_attempts_total',
      help: 'Dispatch attempts by outcome',
      labelNames: ['outcome'],
      registers,
    }),
    timeToAssign: new Histogram({
      name: 'dispatch_time_to_assign_seconds',
      help: 'Seconds from READY to an accepted offer',
      buckets: [0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300],
      registers,
    }),
    ordersWaiting: new Gauge({
      name: 'dispatch_orders_waiting',
      help: 'READY orders without a rider at the last sweep',
      registers,
    }),
    freeSlots: new Gauge({
      name: 'dispatch_free_slots',
      help: 'Free capacity over online riders at the last sweep',
      registers,
    }),
    surge: new Gauge({
      name: 'dispatch_surge_active',
      help: '1 while surge mode is on',
      registers,
    }),
    sseConnections: new Gauge({
      name: 'sse_connections',
      help: 'Open tracking streams on this process',
      registers,
    }),
    supportAnswers: new Counter({
      name: 'support_answers_total',
      help: 'Support answers by source',
      labelNames: ['source'],
      registers,
    }),
    rateLimited: new Counter({
      name: 'rate_limited_requests_total',
      help: 'Requests rejected by the rate limiter',
      labelNames: ['route'],
      registers,
    }),
  };
}
