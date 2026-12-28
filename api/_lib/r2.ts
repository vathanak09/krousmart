import crypto from 'node:crypto';

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicUrl: string;
}

function getEnv(name: string): string {
  return (process.env[name] || '').trim();
}

export function getR2Config(): R2Config | null {
  const accountId = getEnv('R2_ACCOUNT_ID');
  const accessKeyId = getEnv('R2_ACCESS_KEY_ID');
  const secretAccessKey = getEnv('R2_SECRET_ACCESS_KEY');
  const bucketName = getEnv('R2_BUCKET_NAME');
  const publicUrl = getEnv('R2_PUBLIC_URL').replace(/\/+$/, '');
  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || !publicUrl) {
    return null;
  }
  return { accountId, accessKeyId, secretAccessKey, bucketName, publicUrl };
}

export function isR2Configured(): boolean {
  return Boolean(getR2Config());
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function encodeObjectPath(path: string): string {
  return path
    .replace(/^\/+/, '')
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

function deriveSigningKey(secretAccessKey: string, dateStamp: string, region = 'auto', service = 's3'): Buffer {
  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, 'aws4_request');
}

export function signR2PutHeaders(params: {
  config: R2Config;
  objectKey: string;
  body: Buffer;
  contentType: string;
  cacheControl: string;
  now?: Date;
}): { endpointUrl: string; headers: Record<string, string>; publicObjectUrl: string } {
  const { config, objectKey, body, contentType, cacheControl } = params;
  const now = params.now || new Date();
  const { amzDate, dateStamp } = formatAmzDate(now);
  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const cleanKey = objectKey.replace(/^\/+/, '');
  const canonicalUri = `/${encodeURIComponent(config.bucketName)}/${encodeObjectPath(cleanKey)}`;
  const payloadHash = sha256Hex(body);
  const region = 'auto';
  const service = 's3';

  const canonicalHeaders =
    `cache-control:${cacheControl}\n` +
    `content-type:${contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'cache-control;content-type;host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kSigning = deriveSigningKey(config.secretAccessKey, dateStamp, region, service);
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    endpointUrl: `https://${host}${canonicalUri}`,
    publicObjectUrl: `${config.publicUrl}/${encodeObjectPath(cleanKey)}`,
    headers: {
      'Cache-Control': cacheControl,
      'Content-Type': contentType,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: authorization,
    },
  };
}

/**
 * Generates a short-lived SigV4 presigned PUT URL so browsers can upload large untouched
 * original photos directly to Cloudflare R2 (bypassing Vercel's 4.5 MB request body limit).
 */
export function signR2PresignedPutUrl(params: {
  config: R2Config;
  objectKey: string;
  contentType: string;
  expiresInSeconds?: number;
  now?: Date;
}): { uploadUrl: string; publicObjectUrl: string } {
  const { config, objectKey, contentType } = params;
  const expires = Math.max(30, Math.min(900, Math.floor(params.expiresInSeconds ?? 120)));
  const now = params.now || new Date();
  const { amzDate, dateStamp } = formatAmzDate(now);
  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const cleanKey = objectKey.replace(/^\/+/, '');
  const canonicalUri = `/${encodeURIComponent(config.bucketName)}/${encodeObjectPath(cleanKey)}`;
  const region = 'auto';
  const service = 's3';
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  const queryParams: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${config.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expires)],
    ['X-Amz-SignedHeaders', 'content-type;host'],
  ];
  queryParams.sort((a, b) => a[0].localeCompare(b[0]));
  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalHeaders = `content-type:${contentType}\nhost:${host}\n`;
  const signedHeaders = 'content-type;host';
  const canonicalRequest = [
    'PUT',
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kSigning = deriveSigningKey(config.secretAccessKey, dateStamp, region, service);
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  return {
    uploadUrl: `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`,
    publicObjectUrl: `${config.publicUrl}/${encodeObjectPath(cleanKey)}`,
  };
}

export async function putObjectToR2(params: {
  objectKey: string;
  body: Buffer;
  contentType: string;
  cacheControl?: string;
}): Promise<string> {
  const config = getR2Config();
  if (!config) {
    throw new Error('Cloudflare R2 is not configured');
  }
  const cacheControl = params.cacheControl || 'public, max-age=31536000, immutable';
  const signed = signR2PutHeaders({
    config,
    objectKey: params.objectKey,
    body: params.body,
    contentType: params.contentType,
    cacheControl,
  });

  const res = await fetch(signed.endpointUrl, {
    method: 'PUT',
    headers: signed.headers,
    body: new Uint8Array(params.body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`R2 upload failed (HTTP ${res.status}): ${text.slice(0, 180)}`);
  }
  return signed.publicObjectUrl;
}

const EMPTY_SHA256_HEX = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

export function safeR2Segment(raw: string): string {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'user';
}

export function extractR2KeyFromPublicUrl(rawUrl: string, config: R2Config): string | null {
  const clean = String(rawUrl || '').trim();
  if (!clean || clean.startsWith('data:') || clean.startsWith('blob:')) return null;
  if (/(?:^|\/)(?:\.\.|%2e%2e|%2e\.|\.%2e)(?:\/|$|\?|#)/i.test(clean)) return null;
  let target: URL;
  let base: URL;
  try {
    target = new URL(clean);
    base = new URL(config.publicUrl);
  } catch {
    return null;
  }
  if (target.origin !== base.origin) return null;
  const basePrefix = base.pathname.replace(/\/+$/, '');
  const expectedPrefix = `${basePrefix}/`;
  if (!target.pathname.startsWith(expectedPrefix)) return null;

  const encodedRel = target.pathname.slice(expectedPrefix.length);
  if (!encodedRel) return null;
  let decodedSegments: string[];
  try {
    decodedSegments = encodedRel.split('/').map((seg) => decodeURIComponent(seg));
  } catch {
    return null;
  }
  if (
    decodedSegments.some(
      (seg) => !seg || seg === '.' || seg === '..' || seg.includes('\\') || seg.includes('/') || /[\x00-\x1f]/.test(seg)
    )
  ) {
    return null;
  }
  return decodedSegments.join('/');
}

/**
 * Expands a deterministic thumbnail key (`...-thumb-<origExt>.<thumbExt>`) into both
 * the thumbnail key and its sibling full-resolution original key (`...-orig.<origExt>`).
 */
export function expandDualPhotoKeys(objectKey: string): string[] {
  const cleanKey = objectKey.replace(/^\/+/, '');
  const match = cleanKey.match(/^(.*)-thumb-(jpg|png|webp)\.(webp|jpg|png)$/i);
  if (match) {
    return [cleanKey, `${match[1]}-orig.${match[2].toLowerCase()}`];
  }
  return [cleanKey];
}

export function signR2DeleteHeaders(params: {
  config: R2Config;
  objectKey: string;
  now?: Date;
}): { endpointUrl: string; headers: Record<string, string> } {
  const { config, objectKey } = params;
  const now = params.now || new Date();
  const { amzDate, dateStamp } = formatAmzDate(now);
  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const cleanKey = objectKey.replace(/^\/+/, '');
  const canonicalUri = `/${encodeURIComponent(config.bucketName)}/${encodeObjectPath(cleanKey)}`;
  const region = 'auto';
  const service = 's3';

  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${EMPTY_SHA256_HEX}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    'DELETE',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    EMPTY_SHA256_HEX,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kSigning = deriveSigningKey(config.secretAccessKey, dateStamp, region, service);
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    endpointUrl: `https://${host}${canonicalUri}`,
    headers: {
      'x-amz-content-sha256': EMPTY_SHA256_HEX,
      'x-amz-date': amzDate,
      Authorization: authorization,
    },
  };
}

export async function deleteObjectFromR2(objectKey: string, configOverride?: R2Config): Promise<boolean> {
  const config = configOverride || getR2Config();
  if (!config) return false;
  const signed = signR2DeleteHeaders({ config, objectKey });
  const res = await fetch(signed.endpointUrl, {
    method: 'DELETE',
    headers: signed.headers,
  });
  if (res.ok || res.status === 204 || res.status === 404) {
    return true;
  }
  const text = await res.text().catch(() => '');
  throw new Error(`R2 delete failed (HTTP ${res.status}): ${text.slice(0, 180)}`);
}

/**
 * Pure SigV4 GET helper for reading small JSON/manifest objects from Cloudflare R2.
 * Returns null if the object does not exist (HTTP 404).
 */
export async function getObjectFromR2(
  objectKey: string,
  configOverride?: R2Config
): Promise<{ body: Buffer; contentType: string; etag?: string } | null> {
  const config = configOverride || getR2Config();
  if (!config) return null;
  const now = new Date();
  const { amzDate, dateStamp } = formatAmzDate(now);
  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const cleanKey = objectKey.replace(/^\/+/, '');
  const canonicalUri = `/${encodeURIComponent(config.bucketName)}/${encodeObjectPath(cleanKey)}`;
  const region = 'auto';
  const service = 's3';

  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${EMPTY_SHA256_HEX}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    'GET',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    EMPTY_SHA256_HEX,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kSigning = deriveSigningKey(config.secretAccessKey, dateStamp, region, service);
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(`https://${host}${canonicalUri}`, {
    method: 'GET',
    headers: {
      'x-amz-content-sha256': EMPTY_SHA256_HEX,
      'x-amz-date': amzDate,
      Authorization: authorization,
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`R2 get failed (HTTP ${res.status}): ${text.slice(0, 180)}`);
  }
  const ab = await res.arrayBuffer();
  return {
    body: Buffer.from(ab),
    contentType: res.headers.get('content-type') || 'application/octet-stream',
    etag: res.headers.get('etag') || undefined,
  };
}

/**
 * Deletes both `-thumb` and `-orig` R2 objects for any matching URLs strictly inside `allowedPrefix`.
 * Silently ignores non-R2 URLs, missing env config, and keys outside the caller's tenant prefix.
 */
export async function deletePhotoPairFromR2ByUrls(
  urls: Array<string | null | undefined>,
  allowedPrefix: string
): Promise<{ deletedKeys: string[]; failedKeys: string[] }> {
  const config = getR2Config();
  if (!config) return { deletedKeys: [], failedKeys: [] };

  const normalizedPrefix = allowedPrefix.replace(/^\/+/, '');
  const safePrefix = normalizedPrefix.endsWith('/') ? normalizedPrefix : `${normalizedPrefix}/`;
  const keySet = new Set<string>();

  for (const rawUrl of urls) {
    if (!rawUrl) continue;
    const baseKey = extractR2KeyFromPublicUrl(rawUrl, config);
    if (!baseKey || !baseKey.startsWith(safePrefix)) continue;
    for (const expanded of expandDualPhotoKeys(baseKey)) {
      if (expanded.startsWith(safePrefix)) {
        keySet.add(expanded);
      }
    }
  }

  const keys = Array.from(keySet);
  if (keys.length === 0) return { deletedKeys: [], failedKeys: [] };

  const results = await Promise.allSettled(keys.map((key) => deleteObjectFromR2(key, config)));
  const deletedKeys: string[] = [];
  const failedKeys: string[] = [];
  results.forEach((r, idx) => {
    if (r.status === 'fulfilled' && r.value) {
      deletedKeys.push(keys[idx]);
    } else {
      failedKeys.push(keys[idx]);
    }
  });
  return { deletedKeys, failedKeys };
}
