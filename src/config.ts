import { z } from 'zod';

const DEV_JWT_SECRET = 'dev-only-jwt-secret-change-me-please-0123456789';

const flag = (fallback: boolean) =>
  z
    .enum(['true', 'false', '1', '0', ''])
    .optional()
    .transform((v) => (v === undefined || v === '' ? fallback : v === 'true' || v === '1'));
const int = (fallback: number, min = 0) => z.coerce.number().int().min(min).default(fallback);
const num = (fallback: number, min = 0) => z.coerce.number().min(min).default(fallback);
const optional = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));

/** Every environment variable the system reads. Keep .env.example in step with this. */
const envSchema = z.object({
  // Runtime
  APP_ENV: z.enum(['local', 'production']).default('local'),
  PROCESS_ROLE: z.enum(['api', 'worker', 'all']).default('all'),
  HOST: z.string().default('0.0.0.0'),
  PORT: int(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().default('postgres://tomato:tomato@localhost:55432/tomato'),
  DATABASE_POOL_MAX: int(20, 1),
  REDIS_URL: z.string().default('redis://localhost:56379'),
  MIGRATE_ON_START: flag(true),
  /** Reverse proxies in front of the API. Their X-Forwarded-For is trusted for client IPs. */
  TRUST_PROXY_HOPS: int(0),
  WEB_DIR: z.string().default('dist-web'),
  METRICS_TOKEN: optional,
  CORS_ORIGIN: optional,

  // Auth and seed data
  JWT_SECRET: z.string().min(32).default(DEV_JWT_SECRET),
  JWT_TTL_SECONDS: int(900, 60),
  REFRESH_TTL_SECONDS: int(2_592_000, 60),
  ADMIN_EMAIL: optional,
  ADMIN_PASSWORD: optional,
  SEED_DEMO_DATA: flag(false),
  EVAL_HOOKS_ENABLED: flag(false),

  // Orders
  CURRENCY: z.string().default('INR'),
  ORDER_ALLOW_CLIENT_PRICES: flag(true),
  ORDER_DEFAULT_ITEM_PRICE: int(10_000, 1),
  DEFAULT_PREP_MINUTES: int(10),

  // Payments
  PAYMENT_PROVIDER: z.enum(['mock', 'stripe', 'none']).default('mock'),
  PAYMENT_API_KEY: optional,
  PAYMENT_WEBHOOK_SECRET: z.string().min(8).default('dev-webhook-secret'),
  PAYMENT_WEBHOOK_TOLERANCE_SECONDS: int(300, 1),
  PAYMENT_DUPLICATE_STATUS_CODE: int(200, 200),
  PAYMENT_MOCK_WEBHOOK_URL: optional,

  // Location
  RIDER_OFFLINE_AFTER_SECONDS: int(60, 1),
  CITY_LAT: num(12.9716, -85),
  CITY_LNG: num(77.5946, -180),

  // Dispatch
  OFFER_TTL_SECONDS: int(30, 1),
  DISPATCH_RADIUS_KM: num(5, 0.1),
  DISPATCH_MAX_RADIUS_KM: num(25, 0.1),
  DISPATCH_ROUND_COOLDOWN_SECONDS: num(10),
  DISPATCH_RETRY_BASE_MS: int(1_000, 10),
  DISPATCH_RETRY_MAX_MS: int(15_000, 10),
  DISPATCH_SWEEP_INTERVAL_MS: int(5_000, 100),
  DISPATCH_CONCURRENCY: int(10, 1),
  BATCH_ENABLED: flag(true),
  BATCH_MAX_PICKUP_KM: num(2),
  BATCH_MAX_DROP_KM: num(4),
  BATCH_MAX_DETOUR_KM: num(4),
  SURGE_RADIUS_MULTIPLIER: num(2, 1),

  // Tracking and ETA
  ROUTING_PROVIDER: z.enum(['haversine', 'osrm']).default('haversine'),
  OSRM_BASE_URL: optional,
  ROAD_FACTOR: num(1.3, 1),
  DEFAULT_RIDER_SPEED_KMH: num(20, 1),
  ETA_MIN_INTERVAL_MS: int(5_000),
  SSE_HEARTBEAT_MS: int(15_000, 100),
  RESTAURANT_ACCEPT_SLA_SECONDS: int(180),
  RIDER_PICKUP_SLA_SECONDS: int(900),
  DELAY_GRACE_SECONDS: int(120),

  // Rate limiting
  RATE_LIMIT_ENABLED: flag(true),
  RATE_LIMIT_MULTIPLIER: num(1, 0.001),

  // Support assistant
  LLM_PROVIDER: z.enum(['fake', 'anthropic']).default('fake'),
  LLM_API_KEY: optional,
  LLM_MODEL: z.string().default('claude-opus-5-6'),
  LLM_TIMEOUT_MS: int(20_000, 100),
});

export type Config = z.infer<typeof envSchema>;
export const ENV_KEYS = Object.keys(envSchema.shape);

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  // Compose passes unset variables through as empty strings; treat those as absent.
  const present = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ''));
  const parsed = envSchema.safeParse(present);
  if (!parsed.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(parsed.error)}`);
  }
  const config = parsed.data;
  if (config.APP_ENV === 'production') {
    if (config.JWT_SECRET === DEV_JWT_SECRET) {
      throw new Error('JWT_SECRET must be set when APP_ENV=production');
    }
    if (
      config.PAYMENT_WEBHOOK_SECRET === 'dev-webhook-secret' ||
      config.PAYMENT_WEBHOOK_SECRET === 'whsec_aiopen_r2_test'
    ) {
      throw new Error(
        'PAYMENT_WEBHOOK_SECRET must be set to a real secret when APP_ENV=production',
      );
    }
    if (config.EVAL_HOOKS_ENABLED) {
      throw new Error('EVAL_HOOKS_ENABLED must be false when APP_ENV=production');
    }
    if (config.SEED_DEMO_DATA) {
      throw new Error('SEED_DEMO_DATA must be false when APP_ENV=production');
    }
    if (config.ORDER_ALLOW_CLIENT_PRICES) {
      throw new Error('ORDER_ALLOW_CLIENT_PRICES must be false when APP_ENV=production');
    }
    if (config.PAYMENT_PROVIDER === 'mock') {
      throw new Error('PAYMENT_PROVIDER cannot be mock when APP_ENV=production');
    }
  }
  if (config.LLM_PROVIDER === 'anthropic' && !config.LLM_API_KEY) {
    throw new Error('LLM_API_KEY is required when LLM_PROVIDER=anthropic');
  }
  return config;
}
