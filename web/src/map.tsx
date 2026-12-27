import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import { CITY_CENTER, CITY_ZONES } from './city';
import type { LatLng } from './types';

export interface Pin extends LatLng {
  id: string;
  kind: 'restaurant' | 'home' | 'rider' | 'idle';
  label: string;
}

export interface MapRoute {
  id: string;
  points: LatLng[];
  color?: string;
  dashed?: boolean;
}

const SYMBOL: Record<Pin['kind'], string> = { restaurant: 'R', home: 'H', rider: '●', idle: '●' };

/** The map is a picture of facts that every screen also gives as text. */
export function MapView({
  pins,
  routes = [],
  label,
  onPick,
  showZones = true,
  height,
}: {
  pins: Pin[];
  routes?: MapRoute[];
  label: string;
  onPick?: (pos: LatLng) => void;
  showZones?: boolean;
  height?: number;
}) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const polylines = useRef(new Map<string, L.Polyline>());
  const onPickRef = useRef(onPick);
  useEffect(() => {
    onPickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    const created = L.map(element.current!, { zoomSnap: 0.5 }).setView(
      [CITY_CENTER.lat, CITY_CENTER.lng],
      13,
    );
    const tileUrl =
      (import.meta.env.VITE_MAP_TILE_URL as string | undefined) ??
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
    const tileAttr =
      (import.meta.env.VITE_MAP_ATTRIBUTION as string | undefined) ??
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
    L.tileLayer(tileUrl, { maxZoom: 19, attribution: tileAttr }).addTo(created);

    if (showZones) {
      for (const z of CITY_ZONES) {
        L.circleMarker([z.location.lat, z.location.lng], {
          radius: 4,
          color: '#7c736b',
          fillColor: '#7c736b',
          fillOpacity: 0.4,
          weight: 1,
        })
          .bindTooltip(z.name, { permanent: true, direction: 'right', className: 'zone-tip' })
          .addTo(created);
      }
    }

    created.on('click', (e: L.LeafletMouseEvent) => {
      onPickRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    map.current = created;
    // Leaflet only notices window resizes, not a column that changes width.
    const resized = new ResizeObserver(() => created.invalidateSize());
    resized.observe(element.current!);
    const known = markers.current;
    const knownLines = polylines.current;
    return () => {
      resized.disconnect();
      created.remove();
      known.clear();
      knownLines.clear();
      map.current = null;
    };
  }, [showZones]);

  useEffect(() => {
    if (!map.current) return;
    const wanted = new Set(pins.map((p) => p.id));
    for (const [id, marker] of markers.current) {
      if (wanted.has(id)) continue;
      marker.remove();
      markers.current.delete(id);
    }
    for (const pin of pins) {
      const icon = L.divIcon({
        className: `pin ${pin.kind}`,
        html: SYMBOL[pin.kind],
        iconSize: [28, 28],
      });
      const marker = markers.current.get(pin.id);
      if (marker) {
        if (pin.kind === 'rider') {
          animateMarker(marker, pin);
        } else {
          marker.setLatLng(pin);
        }
        if (marker.options.title !== pin.label) {
          marker.setIcon(icon);
          marker.options.title = pin.label;
        }
      } else {
        const added = L.marker(pin, { icon, title: pin.label, alt: pin.label });
        added.bindTooltip(pin.label, { direction: 'top', offset: [0, -14] });
        added.addTo(map.current);
        markers.current.set(pin.id, added);
      }
    }
  }, [pins]);

  useEffect(() => {
    if (!map.current) return;
    const wanted = new Set(routes.map((r) => r.id));
    for (const [id, line] of polylines.current) {
      if (wanted.has(id)) continue;
      line.remove();
      polylines.current.delete(id);
    }
    for (const r of routes) {
      const latlngs = r.points.map((p): L.LatLngTuple => [p.lat, p.lng]);
      const existing = polylines.current.get(r.id);
      if (existing) {
        existing.setLatLngs(latlngs);
      } else {
        const line = L.polyline(latlngs, {
          color: r.color ?? '#e23744',
          weight: r.dashed ? 3 : 4,
          opacity: r.dashed ? 0.75 : 0.9,
          dashArray: r.dashed ? '6 8' : undefined,
        });
        line.addTo(map.current);
        polylines.current.set(r.id, line);
      }
    }
  }, [routes]);

  // Refit only when pins come or go. Doing it on every movement would fight the user's panning.
  const members = pins
    .map((p) => p.id)
    .sort()
    .join();
  const latest = useRef(pins);
  useEffect(() => {
    latest.current = pins;
  }, [pins]);
  useEffect(() => {
    if (!map.current || latest.current.length === 0) return;
    const bounds = L.latLngBounds(latest.current.map((p) => [p.lat, p.lng]));
    map.current.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
  }, [members]);

  return (
    <div
      ref={element}
      className={`map${onPick ? ' pickable' : ''}`}
      style={height ? { height } : undefined}
      role="region"
      aria-label={label}
    />
  );
}

const activeAnimations = new WeakMap<L.Marker, number>();

/** Smoothly glides the rider marker between GPS pings at 60 fps, respecting reduced motion. */
function animateMarker(marker: L.Marker, target: LatLng) {
  const prev = activeAnimations.get(marker);
  if (prev !== undefined) cancelAnimationFrame(prev);

  const reduced =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const start = marker.getLatLng();
  if (
    reduced ||
    (Math.abs(start.lat - target.lat) < 1e-6 && Math.abs(start.lng - target.lng) < 1e-6)
  ) {
    marker.setLatLng(target);
    return;
  }

  const duration = 900;
  const t0 = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - t0) / duration);
    const eased = 1 - (1 - t) * (1 - t);
    marker.setLatLng([
      start.lat + (target.lat - start.lat) * eased,
      start.lng + (target.lng - start.lng) * eased,
    ]);
    if (t < 1) activeAnimations.set(marker, requestAnimationFrame(step));
  };
  activeAnimations.set(marker, requestAnimationFrame(step));
}
