import type { LatLng } from './types';

export interface CityZone {
  id: string;
  name: string;
  subtitle: string;
  location: LatLng;
}

export const CITY_CENTER: LatLng = { lat: 12.9716, lng: 77.5946 };

/** Named districts in our demo city map (Bengaluru Central). */
export const CITY_ZONES: CityZone[] = [
  {
    id: 'mg-road',
    name: 'MG Road',
    subtitle: 'Central Business District',
    location: { lat: 12.9756, lng: 77.6066 },
  },
  {
    id: 'indiranagar',
    name: 'Indiranagar 100ft Rd',
    subtitle: 'Cafes & Dining Hub',
    location: { lat: 12.9719, lng: 77.6412 },
  },
  {
    id: 'koramangala',
    name: 'Koramangala 4th Block',
    subtitle: 'Tech & Foodie Quarter',
    location: { lat: 12.9352, lng: 77.6245 },
  },
  {
    id: 'cubbon',
    name: 'Cubbon Park',
    subtitle: 'City Center',
    location: { lat: 12.9763, lng: 77.5929 },
  },
  {
    id: 'ulsoor',
    name: 'Ulsoor Lake',
    subtitle: 'Lakeside Promenade',
    location: { lat: 12.9817, lng: 77.6285 },
  },
  {
    id: 'jayanagar',
    name: 'Jayanagar 4th Block',
    subtitle: 'South Heritage',
    location: { lat: 12.9299, lng: 77.5838 },
  },
];
