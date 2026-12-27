import heroPizzaUrl from './assets/hero-pizza.jpg';

const svgUri = (svg: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}`;

const PIZZA_ART = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
  <rect width="800" height="500" fill="#f7ebe1"/>
  <circle cx="400" cy="250" r="190" fill="#d98a4e"/>
  <circle cx="400" cy="250" r="165" fill="#f4b860"/>
  <circle cx="400" cy="250" r="145" fill="#e04f3e"/>
  <circle cx="340" cy="200" r="32" fill="#fff7e8"/>
  <circle cx="455" cy="195" r="28" fill="#fff7e8"/>
  <circle cx="360" cy="305" r="30" fill="#fff7e8"/>
  <circle cx="465" cy="295" r="26" fill="#fff7e8"/>
  <ellipse cx="405" cy="250" rx="18" ry="10" transform="rotate(-25 405 250)" fill="#2e7d47"/>
  <ellipse cx="330" cy="255" rx="16" ry="9" transform="rotate(20 330 255)" fill="#2e7d47"/>
  <ellipse cx="450" cy="245" rx="15" ry="9" transform="rotate(-15 450 245)" fill="#2e7d47"/>
  <line x1="235" y1="250" x2="565" y2="250" stroke="#b96d35" stroke-width="2" opacity="0.35"/>
  <line x1="400" y1="85" x2="400" y2="415" stroke="#b96d35" stroke-width="2" opacity="0.35"/>
</svg>`);

const SOUTH_INDIAN_ART = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
  <rect width="800" height="500" fill="#e9f2ea"/>
  <circle cx="400" cy="250" r="195" fill="#ffffff" stroke="#d4dfd6" stroke-width="6"/>
  <path d="M250 285 Q400 115 550 285 Q400 325 250 285 Z" fill="#d89b48"/>
  <path d="M265 280 Q400 140 535 280" fill="none" stroke="#b47829" stroke-width="4" opacity="0.45"/>
  <circle cx="315" cy="340" r="42" fill="#f7f7f7" stroke="#cfd8d1" stroke-width="3"/>
  <circle cx="315" cy="340" r="32" fill="#d94f30"/>
  <circle cx="410" cy="345" r="42" fill="#f7f7f7" stroke="#cfd8d1" stroke-width="3"/>
  <circle cx="410" cy="345" r="32" fill="#f5efe2"/>
  <circle cx="500" cy="335" r="38" fill="#f7f7f7" stroke="#cfd8d1" stroke-width="3"/>
  <circle cx="500" cy="335" r="28" fill="#639a4b"/>
</svg>`);

const NORTH_INDIAN_ART = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
  <rect width="800" height="500" fill="#f6eae5"/>
  <circle cx="330" cy="250" r="145" fill="#3a2c26"/>
  <circle cx="330" cy="250" r="126" fill="#d95c2b"/>
  <circle cx="300" cy="225" r="22" fill="#f4a261"/>
  <circle cx="365" cy="235" r="24" fill="#e76f51"/>
  <circle cx="325" cy="285" r="20" fill="#f4a261"/>
  <path d="M310 250 Q335 230 360 255" fill="none" stroke="#fff5e6" stroke-width="7" stroke-linecap="round"/>
  <ellipse cx="545" cy="260" rx="115" ry="75" transform="rotate(-12 545 260)" fill="#f2d399" stroke="#d1a662" stroke-width="4"/>
  <circle cx="520" cy="245" r="7" fill="#4f3728"/>
  <circle cx="565" cy="270" r="6" fill="#4f3728"/>
  <circle cx="545" cy="230" r="5" fill="#2e7d47"/>
</svg>`);

const ASIAN_BOWL_ART = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
  <rect width="800" height="500" fill="#eef3f0"/>
  <circle cx="400" cy="250" r="175" fill="#1e2f26"/>
  <circle cx="400" cy="250" r="152" fill="#f6ead7"/>
  <path d="M275 245 A125 125 0 0 1 525 245 Z" fill="#84b86a"/>
  <circle cx="345" cy="285" r="40" fill="#e97451"/>
  <circle cx="455" cy="285" r="42" fill="#fff"/>
  <circle cx="455" cy="285" r="22" fill="#f5b041"/>
  <line x1="470" y1="95" x2="620" y2="210" stroke="#7a4e2d" stroke-width="8" stroke-linecap="round"/>
  <line x1="490" y1="80" x2="635" y2="195" stroke="#7a4e2d" stroke-width="8" stroke-linecap="round"/>
</svg>`);

const DEFAULT_FOOD_ART = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
  <rect width="800" height="500" fill="#f3efe9"/>
  <circle cx="400" cy="250" r="175" fill="#ffffff" stroke="#e0d9ce" stroke-width="6"/>
  <circle cx="400" cy="250" r="135" fill="#e23744" opacity="0.12"/>
  <circle cx="355" cy="235" r="46" fill="#e23744"/>
  <circle cx="445" cy="265" r="42" fill="#16794c"/>
  <circle cx="425" cy="205" r="28" fill="#f0b54a"/>
</svg>`);

export const HERO_PIZZA_ART = heroPizzaUrl;

export const LOGIN_HERO_ART = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 1100">
  <rect width="900" height="1100" fill="#13241b"/>
  <circle cx="450" cy="430" r="290" fill="#1c3327"/>
  <circle cx="450" cy="430" r="220" fill="#f7efe4"/>
  <circle cx="450" cy="430" r="185" fill="#e23744"/>
  <circle cx="385" cy="375" r="38" fill="#fff7e8"/>
  <circle cx="515" cy="370" r="34" fill="#fff7e8"/>
  <circle cx="405" cy="495" r="36" fill="#fff7e8"/>
  <circle cx="520" cy="485" r="32" fill="#fff7e8"/>
  <ellipse cx="455" cy="430" rx="22" ry="12" transform="rotate(-25 455 430)" fill="#1b6b3a"/>
  <ellipse cx="370" cy="435" rx="18" ry="10" transform="rotate(20 370 435)" fill="#1b6b3a"/>
</svg>`);

const CUISINE_IMAGES: { match: RegExp; url: string }[] = [
  { match: /pizza|italian|pasta|basil/i, url: PIZZA_ART },
  { match: /south indian|dosa|curry|biryani/i, url: SOUTH_INDIAN_ART },
  { match: /north indian|tandoor|kebab|mughlai|paneer/i, url: NORTH_INDIAN_ART },
  { match: /asian|boba|bowl|ramen|sushi/i, url: ASIAN_BOWL_ART },
];

export function restaurantImage(cuisine: string, name: string): string {
  const hay = `${cuisine} ${name}`;
  return CUISINE_IMAGES.find((c) => c.match.test(hay))?.url ?? DEFAULT_FOOD_ART;
}
