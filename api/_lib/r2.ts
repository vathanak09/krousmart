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

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso, // e.g. 20261215T063500Z
    dateStamp: iso.slice(0, 8), // e.g. 20261215
  };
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

  const kDate = hmac(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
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
