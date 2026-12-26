import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import type { LatLng } from './types';

export interface Pin extends LatLng {
  id: string;
  kind: 'restaurant' | 'home' | 'rider' | 'idle';
  label: string;
}

const SYMBOL: Record<Pin['kind'], string> = { restaurant: 'R', home: 'H', rider: '●', idle: '●' };

/** The map is a picture of facts that every screen also gives as text. */
export function MapView({ pins, label }: { pins: Pin[]; label: string }) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, L.Marker>());

  useEffect(() => {
    const created = L.map(element.current!, { zoomSnap: 0.5 }).setView([12.9716, 77.5946], 13);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(created);
    map.current = created;
    // Leaflet only notices window resizes, not a column that changes width.
    const resized = new ResizeObserver(() => created.invalidateSize());
    resized.observe(element.current!);
    const known = markers.current;
    return () => {
      resized.disconnect();
      created.remove();
      known.clear();
      map.current = null;
    };
  }, []);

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
        marker.setLatLng(pin);
        if (marker.options.title !== pin.label) marker.setIcon(icon);
      } else {
        const added = L.marker(pin, { icon, title: pin.label, alt: pin.label });
        added.addTo(map.current);
        markers.current.set(pin.id, added);
      }
    }
  }, [pins]);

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

  return <div ref={element} className="map" role="region" aria-label={label} />;
}
