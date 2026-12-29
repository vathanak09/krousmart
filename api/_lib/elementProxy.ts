import crypto from 'node:crypto';

export const SAFE_PROXY_KEY_RE =
  /^krousmart\/[a-zA-Z0-9_-]{1,64}\/elements\/(?:frame|corner|badge|logo|divider|other)\/[a-zA-Z0-9._-]+$/;

function getProxySecret(): string {
  return (process.env.STAFF_SESSION_SECRET || process.env.R2_SECRET_ACCESS_KEY || '').trim();
}

export function signProxyKey(key: string): string | null {
  const secret = getProxySecret();
  if (!secret) return null;
  return crypto
    .createHmac('sha256', secret)
    .update(`krousmart-element-proxy:${key}`, 'utf8')
    .digest('base64url');
}

export function buildElementProxyUrl(key: string): string | undefined {
  if (!SAFE_PROXY_KEY_RE.test(key) || key.includes('..')) return undefined;
  const sig = signProxyKey(key);
  if (!sig) return undefined;
  return `/api/staff/elements?proxy=${encodeURIComponent(key)}&sig=${encodeURIComponent(sig)}`;
}

export function verifyProxySignature(key: string, sig: string): boolean {
  if (!SAFE_PROXY_KEY_RE.test(key) || key.includes('..') || !sig) return false;
  const expected = signProxyKey(key);
  if (!expected) return false;
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
