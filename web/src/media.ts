/** Curated food photography for restaurant cards and banners, with deterministic fallback. */
const CUISINE_IMAGES: { match: RegExp; url: string }[] = [
  {
    match: /pizza|italian|pasta|basil/i,
    url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=800&q=80',
  },
  {
    match: /south indian|dosa|curry|biryani/i,
    url: 'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=800&q=80',
  },
  {
    match: /north indian|tandoor|kebab|mughlai|paneer/i,
    url: 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=800&q=80',
  },
  {
    match: /asian|boba|bowl|ramen|sushi/i,
    url: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80',
  },
  {
    match: /burger|grill|american/i,
    url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=800&q=80',
  },
];

const DEFAULT_FOOD_IMAGE =
  'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=800&q=80';

export function restaurantImage(cuisine: string, name: string): string {
  const hay = `${cuisine} ${name}`;
  return CUISINE_IMAGES.find((c) => c.match.test(hay))?.url ?? DEFAULT_FOOD_IMAGE;
}
