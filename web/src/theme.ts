/**
 * Reads CSS custom property tokens at runtime for canvas/map libraries
 * so page components never hardcode hex colors.
 */
export function cssToken(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}
