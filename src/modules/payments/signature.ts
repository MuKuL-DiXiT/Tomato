import { createHmac, timingSafeEqual } from 'node:crypto';

export type SignatureResult = 'valid' | 'malformed' | 'stale' | 'mismatch';

function hmac(secret: string, timestamp: string, rawBody: Buffer): Buffer {
  return createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest();
}

export function sign(secret: string, timestampSeconds: number, rawBody: Buffer): string {
  const t = String(timestampSeconds);
  return `t=${t},v1=${hmac(secret, t, rawBody).toString('hex')}`;
}

/** Verifies `t=<unix seconds>,v1=<hex>` over the exact bytes received. */
export function verifySignature(
  header: string | undefined,
  rawBody: Buffer,
  secret: string,
  toleranceSeconds: number,
  nowSeconds = Date.now() / 1000,
): SignatureResult {
  const parts = (header ?? '').split(',').map((p) => p.trim());
  const timestamp = parts.find((p) => p.startsWith('t='))?.slice(2) ?? '';
  // More than one v1 is allowed so the secret can be rotated by a provider that signs with both.
  const signatures = parts.filter((p) => /^v1=[0-9a-f]{64}$/i.test(p)).map((p) => p.slice(3));
  if (!/^\d{1,12}$/.test(timestamp) || signatures.length === 0) return 'malformed';

  const expected = hmac(secret, timestamp, rawBody);
  const matches = signatures.filter((s) => timingSafeEqual(Buffer.from(s, 'hex'), expected));
  if (matches.length === 0) return 'mismatch';
  return Math.abs(nowSeconds - Number(timestamp)) > toleranceSeconds ? 'stale' : 'valid';
}
