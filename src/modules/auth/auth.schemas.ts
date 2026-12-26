import { z } from 'zod';
import { ROLES } from '../../platform/actor.js';
import { latLng, latLngOut } from '../../platform/schemas.js';

export const registerBody = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.email().max(200),
  password: z.string().min(8).max(200),
  home: latLng.optional(),
});

export const loginBody = z.object({
  email: z.string().min(1).max(200),
  password: z.string().min(1).max(200),
});

export const profile = z.object({
  id: z.string(),
  role: z.enum(ROLES),
  name: z.string(),
  email: z.string().nullable(),
  home: latLngOut.nullable(),
  email_verified: z.boolean().optional(),
});

export const session = z.object({
  token: z.string(),
  refresh_token: z.string().optional(),
  user: profile,
});

export const refreshBody = z.object({ refresh_token: z.string().min(16).max(500) });
export const tokenBody = z.object({ token: z.string().min(16).max(500) });
export const resetRequestBody = z.object({ email: z.email().max(200) });
export const resetConfirmBody = z.object({
  token: z.string().min(16).max(500),
  password: z.string().min(8).max(200),
});
