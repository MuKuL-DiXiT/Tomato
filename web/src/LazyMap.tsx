import { lazy, Suspense } from 'react';
import type { MapRoute, Pin } from './map';
import type { LatLng } from './types';

const MapView = lazy(() => import('./map').then((m) => ({ default: m.MapView })));

export function LazyMap(props: {
  pins: Pin[];
  routes?: MapRoute[];
  label: string;
  onPick?: (pos: LatLng) => void;
  showZones?: boolean;
  height?: number;
}) {
  return (
    <Suspense
      fallback={
        <div
          className="map skeleton-line wide"
          style={props.height ? { height: props.height } : undefined}
          role="status"
          aria-label="Loading map"
        />
      }
    >
      <MapView {...props} />
    </Suspense>
  );
}
