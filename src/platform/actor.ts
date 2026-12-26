export const ROLES = ['customer', 'restaurant', 'rider', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** Who is making a request. `id` is the users.id, which is also the rider or restaurant id. */
export interface Actor {
  id: string;
  role: Role;
}
