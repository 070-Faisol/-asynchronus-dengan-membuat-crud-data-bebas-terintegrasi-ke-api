import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { validateRecordPayload } from './storage.js';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Simulate-Delay, X-Simulate-Error'
};

class HttpError extends Error {
  /**
   * @param {number} statusCode
   * @param {string} message
   * @param {Record<string, string>} [errors]
   */
  constructor(statusCode, message, errors) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
  }
}

/**
 * Sends a JSON HTTP response with CORS headers.
 * @param {import('node:http').ServerResponse} res
 * @param {number} statusCode
 * @param {unknown} payload
 */
function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    ...CORS_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

/**
 * Reads and parses a JSON request body with a size guard.
 * @param {import('node:http').IncomingMessage} req
 * @param {number} [maxBytes]
 * @returns {Promise<unknown>}
 */
async function readJsonBody(req, maxBytes = 1024 * 1024) {
  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > maxBytes) {
      throw new HttpError(413, 'Ukuran payload JSON melebihi batas 1 MB.');
    }
    chunks.push(chunk);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    throw new HttpError(400, 'Request body JSON tidak boleh kosong.');
  }

  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Format JSON tidak valid.');
  }
}

/**
 * Serves static assets from the configured public directory.
 * @param {import('node:http').ServerResponse} res
 * @param {string} publicDir
 * @param {string} pathname
 */
async function serveStatic(res, publicDir, pathname, method = 'GET') {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const resolvedRoot = path.resolve(publicDir);
  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const targetPath = path.resolve(resolvedRoot, relativePath);

  if (targetPath !== resolvedRoot && !targetPath.startsWith(`${resolvedRoot}${path.sep}`)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  try {
    const stat = await fs.stat(targetPath);
    if (!stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
    const content = await fs.readFile(targetPath);

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': content.length
    });
    res.end(method === 'HEAD' ? undefined : content);
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    throw error;
  }
}

/**
 * Applies optional async latency or simulated failure for demonstrating async UI states.
 * @param {import('node:http').IncomingMessage} req
 * @param {URL} url
 */
async function applyAsyncSimulation(req, url) {
  const rawDelay = url.searchParams.get('delay') ?? req.headers['x-simulate-delay'] ?? '0';
  const delayMs = Number(rawDelay);
  if (Number.isFinite(delayMs) && delayMs > 0) {
    await delay(Math.min(delayMs, 5000));
  }

  const simulateError =
    url.searchParams.get('simulateError') === 'true' ||
    req.headers['x-simulate-error'] === 'true';
  if (simulateError) {
    throw new HttpError(
      503,
      'Simulasi error server API aktif (503 Service Unavailable). Coba nonaktifkan simulasi atau klik Muat Ulang.'
    );
  }
}

/**
 * Creates the main HTTP request handler for both REST API and static UI files.
 * @param {{ storage: import('./storage.js').RecordStorage, publicDir: string }} deps
 * @returns {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => Promise<void>}
 */
export function createRequestHandler({ storage, publicDir }) {
  return async (req, res) => {
    const method = (req.method ?? 'GET').toUpperCase();
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const pathname = url.pathname;

    if (method === 'OPTIONS') {
      res.writeHead(204, CORS_HEADERS);
      res.end();
      return;
    }

    try {
      if (!pathname.startsWith('/api/')) {
        if (method !== 'GET' && method !== 'HEAD') {
          res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Method Not Allowed');
          return;
        }
        await serveStatic(res, publicDir, pathname, method);
        return;
      }

      await applyAsyncSimulation(req, url);

      if (pathname === '/api/health' && method === 'GET') {
        const { stats } = await storage.list();
        sendJson(res, 200, {
          success: true,
          status: 'ok',
          timestamp: new Date().toISOString(),
          stats
        });
        return;
      }

      if (pathname === '/api/records/reset' && method === 'POST') {
        const records = await storage.resetSeed();
        sendJson(res, 200, {
          success: true,
          message: 'Data demo Mahasiswa & Karyawan berhasil direset ke awal.',
          data: records
        });
        return;
      }

      if (pathname === '/api/records') {
        if (method === 'GET') {
          const { items, stats } = await storage.list({
            search: url.searchParams.get('search') ?? '',
            kategori: url.searchParams.get('kategori') ?? '',
            status: url.searchParams.get('status') ?? '',
            sort: url.searchParams.get('sort') ?? 'newest'
          });
          sendJson(res, 200, {
            success: true,
            data: items,
            meta: {
              count: items.length,
              stats
            }
          });
          return;
        }

        if (method === 'POST') {
          const body = await readJsonBody(req);
          const validation = validateRecordPayload(body, { partial: false });
          if (!validation.valid) {
            sendJson(res, 400, {
              success: false,
              message: 'Validasi data gagal. Periksa kembali isian formulir.',
              errors: validation.errors
            });
            return;
          }

          const result = await storage.create(validation.data);
          if (result.conflict) {
            sendJson(res, 409, {
              success: false,
              message: result.conflict.message,
              errors: { [result.conflict.field]: result.conflict.message }
            });
            return;
          }

          sendJson(res, 201, {
            success: true,
            message: 'Data berhasil ditambahkan ke API.',
            data: result.record
          });
          return;
        }

        sendJson(res, 405, {
          success: false,
          message: `Metode ${method} tidak diizinkan pada /api/records.`
        });
        return;
      }

      const recordMatch = pathname.match(/^\/api\/records\/([^/]+)$/);
      if (recordMatch) {
        const id = decodeURIComponent(recordMatch[1]);

        if (method === 'GET') {
          const record = await storage.getById(id);
          if (!record) {
            sendJson(res, 404, {
              success: false,
              message: `Data dengan ID "${id}" tidak ditemukan.`
            });
            return;
          }
          sendJson(res, 200, { success: true, data: record });
          return;
        }

        if (method === 'PUT' || method === 'PATCH') {
          const body = await readJsonBody(req);
          const isPartial = method === 'PATCH';
          const validation = validateRecordPayload(body, { partial: isPartial });
          if (!validation.valid) {
            sendJson(res, 400, {
              success: false,
              message: 'Validasi pembaruan data gagal.',
              errors: validation.errors
            });
            return;
          }

          if (isPartial && Object.keys(validation.data).length === 0) {
            sendJson(res, 400, {
              success: false,
              message: 'Minimal satu field yang valid harus dikirim untuk PATCH.'
            });
            return;
          }

          const result = await storage.update(id, validation.data);
          if (result.notFound) {
            sendJson(res, 404, {
              success: false,
              message: `Data dengan ID "${id}" tidak ditemukan.`
            });
            return;
          }
          if (result.conflict) {
            sendJson(res, 409, {
              success: false,
              message: result.conflict.message,
              errors: { [result.conflict.field]: result.conflict.message }
            });
            return;
          }

          sendJson(res, 200, {
            success: true,
            message: 'Data berhasil diperbarui di API.',
            data: result.record
          });
          return;
        }

        if (method === 'DELETE') {
          const result = await storage.delete(id);
          if (result.notFound) {
            sendJson(res, 404, {
              success: false,
              message: `Data dengan ID "${id}" tidak ditemukan.`
            });
            return;
          }
          sendJson(res, 200, {
            success: true,
            message: 'Data berhasil dihapus dari API.',
            data: result.deleted
          });
          return;
        }

        sendJson(res, 405, {
          success: false,
          message: `Metode ${method} tidak diizinkan pada ${pathname}.`
        });
        return;
      }

      sendJson(res, 404, {
        success: false,
        message: `Endpoint API "${pathname}" tidak ditemukan.`
      });
    } catch (error) {
      if (error instanceof HttpError) {
        sendJson(res, error.statusCode, {
          success: false,
          message: error.message,
          ...(error.errors ? { errors: error.errors } : {})
        });
        return;
      }

      console.error('Unhandled server error:', error);
      sendJson(res, 500, {
        success: false,
        message: 'Terjadi kesalahan internal pada server API.'
      });
    }
  };
}
