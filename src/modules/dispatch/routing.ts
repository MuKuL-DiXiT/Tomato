import { haversineKm, type LatLng } from '../../platform/geo.js';

export interface Stop extends LatLng {
  type: 'PICKUP' | 'DROP';
  orderId: string;
}

export interface RouteJob {
  orderId: string;
  pickup: LatLng;
  drop: LatLng;
  pickedUp: boolean;
}

export interface Route {
  stops: Stop[];
  km: number;
}

/** Up to this many orders the best sequence is found by trying them all (4 orders: 2520). */
const EXACT_LIMIT = 4;

/**
 * Orders the stops so that every pickup comes before its drop, on the shortest straight-line
 * route from `start`. Above EXACT_LIMIT orders it goes to the nearest allowed stop each time.
 */
export function planRoute(start: LatLng | null, jobs: RouteJob[]): Route {
  const stopsOf = (job: RouteJob): Stop[] => {
    const drop: Stop = { type: 'DROP', orderId: job.orderId, ...job.drop };
    return job.pickedUp ? [drop] : [{ type: 'PICKUP', orderId: job.orderId, ...job.pickup }, drop];
  };
  // Each queue is one order's remaining stops; only its head may be visited next.
  const queues = jobs.map(stopsOf);
  if (jobs.length > EXACT_LIMIT) return nearestNext(start, queues);

  let best: Route = { stops: [], km: Infinity };
  const visit = (at: LatLng | null, path: Stop[], km: number) => {
    if (km >= best.km) return;
    let done = true;
    for (const queue of queues) {
      const next = queue.shift();
      if (!next) continue;
      done = false;
      path.push(next);
      visit(next, path, km + (at ? haversineKm(at, next) : 0));
      path.pop();
      queue.unshift(next);
    }
    if (done) best = { stops: [...path], km };
  };
  visit(start, [], 0);
  return best;
}

function nearestNext(start: LatLng | null, queues: Stop[][]): Route {
  const stops: Stop[] = [];
  let km = 0;
  let at = start;
  for (;;) {
    const open = queues.filter((q) => q.length > 0);
    if (open.length === 0) return { stops, km };
    const distance = (q: Stop[]) => (at ? haversineKm(at, q[0]!) : 0);
    const queue = open.reduce((a, b) => (distance(b) < distance(a) ? b : a));
    km += distance(queue);
    at = queue.shift()!;
    stops.push(at as Stop);
  }
}
