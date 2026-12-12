import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'database.json');

async function ensureDirs() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    const MAX_BYTES = 50 * 1024 * 1024; // 50MB
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BYTES) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function getMimeType(ext) {
  switch (ext.toLowerCase()) {
    case '.png': return 'image/png';
    case '.jpg':
    case '.jpeg': return 'image/jpeg';
    case '.webp': return 'image/webp';
    case '.gif': return 'image/gif';
    case '.svg': return 'image/svg+xml';
    case '.pdf': return 'application/pdf';
    default: return 'application/octet-stream';
  }
}

export async function handleApiAndUploads(req, res, next) {
  const urlObj = new URL(req.url || '/', 'http://localhost');
  const pathname = decodeURIComponent(urlObj.pathname);

  try {
    if (pathname.startsWith('/uploads/') && req.method === 'GET') {
      await ensureDirs();
      const filename = path.basename(pathname.slice('/uploads/'.length));
      const filePath = path.join(UPLOADS_DIR, filename);
      if (!fsSync.existsSync(filePath)) {
        res.statusCode = 404;
        res.end('Not found');
        return true;
      }
      const ext = path.extname(filename);
      res.setHeader('Content-Type', getMimeType(ext));
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      fsSync.createReadStream(filePath).pipe(res);
      return true;
    }

    if (pathname === '/api/data' && req.method === 'GET') {
      await ensureDirs();
      if (!fsSync.existsSync(DB_PATH)) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ initialized: false, data: null }));
        return true;
      }
      const raw = await fs.readFile(DB_PATH, 'utf8');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ initialized: true, data: JSON.parse(raw) }));
      return true;
    }

    if (pathname === '/api/data' && req.method === 'POST') {
      await ensureDirs();
      const body = await readJsonBody(req);
      const tmpPath = `${DB_PATH}.tmp`;
      await fs.writeFile(tmpPath, JSON.stringify(body, null, 2), 'utf8');
      await fs.rename(tmpPath, DB_PATH);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: true, savedAt: new Date().toISOString() }));
      return true;
    }

    if (pathname === '/api/upload' && req.method === 'POST') {
      await ensureDirs();
      const body = await readJsonBody(req);
      const { filename = 'upload.jpg', dataUrl } = body;
      if (!dataUrl || typeof dataUrl !== 'string') {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Missing dataUrl' }));
        return true;
      }
      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Invalid dataUrl format' }));
        return true;
      }
      const mime = match[1];
      const buffer = Buffer.from(match[2], 'base64');
      let ext = path.extname(filename).toLowerCase();
      if (!ext) {
        if (mime.includes('png')) ext = '.png';
        else if (mime.includes('webp')) ext = '.webp';
        else if (mime.includes('pdf')) ext = '.pdf';
        else ext = '.jpg';
      }
      const safeBase = path
        .basename(filename, path.extname(filename))
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 32) || 'file';
      const storedName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeBase}${ext}`;
      await fs.writeFile(path.join(UPLOADS_DIR, storedName), buffer);

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: true, url: `/uploads/${storedName}`, filename: storedName }));
      return true;
    }
  } catch (err) {
    console.error('API Error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Internal Server Error' }));
    return true;
  }

  if (next) next();
  return false;
}
