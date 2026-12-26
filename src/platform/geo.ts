export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_KM = 6371.0088;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in kilometres. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** A point `km` away from `origin` on the given bearing. Good enough for city distances. */
export function offsetKm(origin: LatLng, km: number, bearingDeg: number): LatLng {
  const lat = origin.lat + (km / 111.32) * Math.cos(rad(bearingDeg));
  const lng = origin.lng + ((km / 111.32) * Math.sin(rad(bearingDeg))) / Math.cos(rad(origin.lat));
  return { lat, lng };
}
