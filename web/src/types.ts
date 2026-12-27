/** Response shapes the UI uses. The server's Zod schemas are the authority; see /docs. */
export type Role = 'customer' | 'restaurant' | 'rider' | 'admin';
export type OrderStatus = 'PLACED' | 'ACCEPTED' | 'READY' | 'PICKED_UP' | 'DELIVERED' | 'CANCELLED';
export type DelayReason =
  'AWAITING_PAYMENT' | 'RESTAURANT_SLOW' | 'NO_RIDER_AVAILABLE' | 'RIDER_DELAYED' | 'NOT_DELAYED';

export interface LatLng {
  lat: number;
  lng: number;
}
export interface User {
  id: string;
  role: Role;
  name: string;
  email: string | null;
  home: LatLng | null;
  email_verified?: boolean;
}
export interface Session {
  token: string;
  refresh_token?: string;
  user: User;
}
export interface Order {
  id: string;
  status: OrderStatus;
  total: number;
  currency: string;
  payment_status: 'UNPAID' | 'PAID' | 'REFUND_PENDING' | 'REFUNDED';
  restaurant_id: string;
  restaurant_name: string;
  rider_id: string | null;
  items: { name: string; quantity: number; unit_price: number }[];
  pickup: LatLng;
  drop: LatLng;
  drop_address: string | null;
  created_at: string;
  ready_at: string | null;
}
export type VerificationStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';

export interface Restaurant {
  id: string;
  name: string;
  location: LatLng;
  prep_minutes: number;
  verification_status: VerificationStatus;
  cuisine: string;
  address: string | null;
  fssai_license: string | null;
  verified_at: string | null;
  rejection_reason: string | null;
  menu: { id: string; name: string; price: number }[];
}
export interface Eta {
  eta_seconds: number | null;
  eta_at: string | null;
  distance_km?: number | null;
  speed_kmh?: number | null;
}
export interface RiderLocation extends LatLng {
  rider_id: string;
  recorded_at: string;
  online: boolean;
}
export interface Snapshot extends Eta {
  order: Order;
  rider_location: RiderLocation | null;
  delay_reason: DelayReason;
}
export interface Offer {
  offer_id: string;
  order_id: string;
  restaurant_name: string;
  pickup: LatLng;
  drop: LatLng;
  distance_m: number;
  seconds_left: number;
}
export interface Stop extends LatLng {
  type: 'PICKUP' | 'DROP';
  order_id: string;
}
export interface Board {
  online: boolean;
  position: LatLng | null;
  capacity: number;
  load: number;
  offers: Offer[];
  orders: Order[];
  stops: Stop[];
}
export interface AdminDispatch {
  surge: { active: boolean; waiting: number; free_slots: number };
  stats: {
    window_minutes: number;
    orders_by_status: Record<string, number>;
    assigned: number;
    time_to_assign_p50_seconds: number | null;
    time_to_assign_p95_seconds: number | null;
  };
  riders: {
    id: string;
    capacity: number;
    load: number;
    online: boolean;
    position: LatLng | null;
    last_seen: string | null;
  }[];
}
export interface Answer {
  answer: string;
  source: 'model' | 'template';
}
