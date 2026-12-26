import { randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { ROLES, type Actor, type Role } from '../../platform/actor.js';
import { isUniqueViolation, type Db, type Executor } from '../../platform/db.js';
import { conflict, notFound, unauthorized } from '../../platform/errors.js';
import type { LatLng } from '../../platform/geo.js';
import { AuthRepository, type UserRow } from './auth.repository.js';
import { hashPassword, verifyPassword } from './passwords.js';

const ISSUER = 'tomato';

export interface NewAccount {
  role: Role;
  name: string;
  email: string;
  password: string;
  home?: LatLng | undefined;
}

export interface Profile {
  id: string;
  role: Role;
  name: string;
  email: string | null;
  home: LatLng | null;
}

export class AuthService {
  private readonly repo: AuthRepository;
  private readonly key: Uint8Array;
  /** Verified when the email is unknown, so response time does not reveal which emails exist. */
  private readonly decoy = hashPassword(randomUUID());

  constructor(
    db: Db,
    private readonly config: { JWT_SECRET: string; JWT_TTL_SECONDS: number },
  ) {
    this.repo = new AuthRepository(db);
    this.key = new TextEncoder().encode(config.JWT_SECRET);
  }

  async issueToken(actor: Actor): Promise<string> {
    return new SignJWT({ role: actor.role })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(actor.id)
      .setIssuer(ISSUER)
      .setIssuedAt()
      .setExpirationTime(`${this.config.JWT_TTL_SECONDS}s`)
      .sign(this.key);
  }

  async verifyToken(token: string): Promise<Actor> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: ['HS256'],
        issuer: ISSUER,
        requiredClaims: ['sub', 'exp'],
      });
      const role = ROLES.find((r) => r === payload['role']);
      if (!payload.sub || !role) throw new Error('missing claims');
      return { id: payload.sub, role };
    } catch {
      throw unauthorized('Invalid or expired token', 'INVALID_TOKEN');
    }
  }

  async login(email: string, password: string): Promise<{ token: string; user: Profile }> {
    const user = await this.repo.findByEmail(email.toLowerCase());
    const ok = await verifyPassword(password, user?.passwordHash ?? (await this.decoy));
    if (!user?.passwordHash || !ok) {
      throw unauthorized('Wrong email or password', 'INVALID_CREDENTIALS');
    }
    return { token: await this.issueToken(user), user: toProfile(user) };
  }

  /** Creates a login account. Rider and restaurant rows are added by their own modules. */
  async createAccount(account: NewAccount, ex?: Executor): Promise<Profile> {
    const row = {
      id: randomUUID(),
      role: account.role,
      name: account.name,
      email: account.email.toLowerCase(),
      passwordHash: await hashPassword(account.password),
      homeLat: account.home?.lat ?? null,
      homeLng: account.home?.lng ?? null,
    };
    try {
      await this.repo.insert([row], ex);
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict('EMAIL_TAKEN', 'This email is already registered');
      throw err;
    }
    return toProfile(row);
  }

  /** Accounts that can only be used through a token issued here. Used by the eval hooks. */
  async createTokenOnlyUsers(
    list: { id: string; role: Role; name: string; home: LatLng }[],
    ex: Executor,
  ): Promise<void> {
    await this.repo.insert(
      list.map((u) => ({
        id: u.id,
        role: u.role,
        name: u.name,
        homeLat: u.home.lat,
        homeLng: u.home.lng,
      })),
      ex,
    );
  }

  async emailExists(email: string): Promise<boolean> {
    return (await this.repo.findByEmail(email.toLowerCase())) !== undefined;
  }

  async getProfile(id: string): Promise<Profile> {
    const user = await this.repo.findById(id);
    if (!user) throw notFound('User');
    return toProfile(user);
  }
}

function toProfile(
  u: Pick<UserRow, 'id' | 'role' | 'name' | 'email' | 'homeLat' | 'homeLng'>,
): Profile {
  const home = u.homeLat !== null && u.homeLng !== null ? { lat: u.homeLat, lng: u.homeLng } : null;
  return { id: u.id, role: u.role, name: u.name, email: u.email, home };
}
