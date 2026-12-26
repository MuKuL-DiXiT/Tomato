import { z } from 'zod';

export const uuid = z.uuid();
export const idParams = z.object({ id: uuid });
export const bearer = [{ bearerAuth: [] as string[] }];

/** Moves the first alias that is present onto its canonical key, for lenient request bodies. */
export function withAliases<T extends z.ZodType>(aliases: Record<string, string[]>, schema: T) {
  return z.preprocess((input) => {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) return input;
    const out: Record<string, unknown> = { ...input };
    for (const [key, names] of Object.entries(aliases)) {
      if (out[key] !== undefined) continue;
      const name = names.find((n) => out[n] !== undefined);
      if (name) {
        out[key] = out[name];
        delete out[name];
      }
    }
    return out;
  }, schema);
}

/**
 * Coordinates accepted by the API. Latitude stops at ±85.05112878 because Redis GEO
 * (web mercator) cannot index anything beyond it.
 */
export const latLng = withAliases(
  { lat: ['latitude'], lng: ['lon', 'long', 'longitude'] },
  z.object({
    lat: z.number().min(-85.05112878).max(85.05112878),
    lng: z.number().min(-180).max(180),
  }),
);

export const latLngOut = z.object({ lat: z.number(), lng: z.number() });
export const isoDate = z.string().meta({ format: 'date-time' });
