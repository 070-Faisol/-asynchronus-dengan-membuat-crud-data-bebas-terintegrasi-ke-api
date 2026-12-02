import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ApiError, AsyncApiClient, normalizeRecord } from '../public/js/api.js';
import { createRequestHandler } from '../src/router.js';
import { RecordStorage } from '../src/storage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '../public');

/**
 * Invokes the Node HTTP request handler in-process via Node streams.
 * @param {ReturnType<typeof createRequestHandler>} handler
 * @param {{ method?: string, url: string, headers?: Record<string, string>, body?: unknown }} options
 */
async function invokeHandler(handler, { method = 'GET', url, headers = {}, body } = {}) {
  const chunks = [];
  if (body !== undefined) {
    const raw = typeof body === 'string' ? body : JSON.stringify(body);
    chunks.push(Buffer.from(raw, 'utf8'));
  }

  const req = Readable.from(chunks);
  req.method = method;
  req.url = url;
  req.headers = { host: 'localhost', ...headers };

  let statusCode = 200;
  let responseHeaders = {};
  const bodyChunks = [];

  const res = {
    writeHead(code, hdrs = {}) {
      statusCode = code;
      for (const [k, v] of Object.entries(hdrs)) {
        responseHeaders[k.toLowerCase()] = v;
      }
      return this;
    },
    end(chunk) {
      if (chunk !== undefined && chunk !== null) {
        bodyChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8'));
      }
    }
  };

  await handler(req, res);

  const text = Buffer.concat(bodyChunks).toString('utf8');
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  return { status: statusCode, headers: responseHeaders, text, json };
}

describe('Asynchronous CRUD REST API Handler & Storage', () => {
  let tempDir;
  let dataFile;
  let storage;
  let handler;

  before(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'async-crud-test-'));
    dataFile = path.join(tempDir, 'records.json');
    storage = new RecordStorage(dataFile);
    handler = createRequestHandler({ storage, publicDir });
  });

  after(async () => {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it('serves static HTML/CSS/JS assets, HEAD requests, and blocks path traversal', async () => {
    const [pageRes, headRes, traversalRes, healthRes] = await Promise.all([
      invokeHandler(handler, { url: '/' }),
      invokeHandler(handler, { method: 'HEAD', url: '/' }),
      invokeHandler(handler, { url: '/%2e%2e%2fpackage.json' }),
      invokeHandler(handler, { url: '/api/health' })
    ]);

    assert.equal(pageRes.status, 200);
    assert.match(pageRes.headers['content-type'] ?? '', /text\/html/);
    assert.match(pageRes.text, /AsyncCRUD Registry/);

    assert.equal(headRes.status, 200);
    assert.equal(headRes.text, '');

    assert.equal(traversalRes.status, 403);

    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.json.success, true);
    assert.equal(healthRes.json.status, 'ok');
    assert.equal(healthRes.json.stats.total, 6);
  });

  it('lists and filters seeded Mahasiswa & Karyawan records asynchronously', async () => {
    const allRes = await invokeHandler(handler, { url: '/api/records' });
    assert.equal(allRes.status, 200);
    assert.equal(allRes.json.success, true);
    assert.equal(allRes.json.data.length, 6);

    const filteredRes = await invokeHandler(handler, {
      url: '/api/records?kategori=Mahasiswa&status=Aktif&search=Alya'
    });
    assert.equal(filteredRes.status, 200);
    assert.equal(filteredRes.json.data.length, 1);
    assert.equal(filteredRes.json.data[0].nama, 'Alya Putri Ramadhani');
  });

  it('validates input and rejects invalid or duplicate records', async () => {
    const badRes = await invokeHandler(handler, {
      method: 'POST',
      url: '/api/records',
      body: {
        nama: 'A',
        nomorInduk: '1',
        kategori: 'Umum',
        unit: '',
        email: 'bukan-email'
      }
    });
    assert.equal(badRes.status, 400);
    assert.equal(badRes.json.success, false);
    assert.ok(badRes.json.errors.nama);
    assert.ok(badRes.json.errors.email);

    const dupRes = await invokeHandler(handler, {
      method: 'POST',
      url: '/api/records',
      body: {
        nama: 'Duplikat NIM',
        nomorInduk: '2023010145',
        kategori: 'Mahasiswa',
        unit: 'Teknik Informatika',
        email: 'unik.baru@kampus.ac.id',
        status: 'Aktif'
      }
    });
    assert.equal(dupRes.status, 409);
  });

  it('performs full CRUD lifecycle (POST -> GET -> PUT -> PATCH -> DELETE)', async () => {
    const createRes = await invokeHandler(handler, {
      method: 'POST',
      url: '/api/records',
      body: {
        nama: 'Nadia Kusuma Wardani',
        nomorInduk: '2025010999',
        kategori: 'Mahasiswa',
        unit: 'Ilmu Komputer',
        peran: 'Semester 2',
        email: 'nadia.wardani@kampus.ac.id',
        telepon: '081234500999',
        status: 'Aktif',
        tahunMasuk: 2025,
        catatan: 'Pengujian CRUD async',
        customFields: { IPK: '3.95', Lab: 'AI & Data' }
      }
    });
    assert.equal(createRes.status, 201);
    const created = createRes.json.data;
    assert.ok(created.id);
    assert.equal(created.customFields.IPK, '3.95');

    const getRes = await invokeHandler(handler, { url: `/api/records/${created.id}` });
    assert.equal(getRes.status, 200);
    assert.equal(getRes.json.data.nama, 'Nadia Kusuma Wardani');

    const putRes = await invokeHandler(handler, {
      method: 'PUT',
      url: `/api/records/${created.id}`,
      body: {
        nama: 'Nadia Kusuma Updated',
        nomorInduk: '2025010999',
        kategori: 'Karyawan',
        unit: 'Data Science',
        peran: 'Junior Data Engineer',
        email: 'nadia.wardani@perusahaan.co.id',
        telepon: '081234500999',
        status: 'Aktif',
        tahunMasuk: 2025,
        catatan: 'Sudah pindah ke tim Data Science',
        customFields: { Lokasi: 'Surabaya' }
      }
    });
    assert.equal(putRes.status, 200);
    assert.equal(putRes.json.data.kategori, 'Karyawan');
    assert.equal(putRes.json.data.customFields.Lokasi, 'Surabaya');

    const patchRes = await invokeHandler(handler, {
      method: 'PATCH',
      url: `/api/records/${created.id}`,
      body: { status: 'Cuti' }
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.json.data.status, 'Cuti');
    assert.equal(patchRes.json.data.nama, 'Nadia Kusuma Updated');

    const deleteRes = await invokeHandler(handler, {
      method: 'DELETE',
      url: `/api/records/${created.id}`
    });
    assert.equal(deleteRes.status, 200);

    const afterDeleteRes = await invokeHandler(handler, { url: `/api/records/${created.id}` });
    assert.equal(afterDeleteRes.status, 404);
  });

  it('handles concurrent Promise.all POST mutations without losing data', async () => {
    const batch = Array.from({ length: 8 }, (_, idx) => ({
      nama: `Karyawan Paralel ${idx + 1}`,
      nomorInduk: `PAR-2026-${idx + 1}`,
      kategori: 'Karyawan',
      unit: 'QA Automation',
      email: `paralel${idx + 1}@perusahaan.co.id`,
      status: 'Aktif'
    }));

    const responses = await Promise.all(
      batch.map((item) =>
        invokeHandler(handler, {
          method: 'POST',
          url: '/api/records',
          body: item
        })
      )
    );

    for (const res of responses) {
      assert.equal(res.status, 201);
    }

    const listRes = await invokeHandler(handler, { url: '/api/records' });
    assert.equal(listRes.json.data.length, 6 + 8);
  });

  it('supports simulated error mode, CORS preflight, and demo reset endpoint', async () => {
    const corsRes = await invokeHandler(handler, {
      method: 'OPTIONS',
      url: '/api/records'
    });
    assert.equal(corsRes.status, 204);
    assert.equal(corsRes.headers['access-control-allow-origin'], '*');

    const simErrRes = await invokeHandler(handler, {
      url: '/api/records',
      headers: { 'x-simulate-error': 'true' }
    });
    assert.equal(simErrRes.status, 503);

    const resetRes = await invokeHandler(handler, {
      method: 'POST',
      url: '/api/records/reset'
    });
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.json.data.length, 6);
  });
});

describe('Frontend AsyncApiClient & External API Normalization', () => {
  it('normalizes JSONPlaceholder user objects into Mahasiswa/Karyawan schema', () => {
    const normalized = normalizeRecord({
      id: 7,
      name: 'Leanne Graham',
      username: 'Bret',
      email: 'Sincere@april.biz',
      phone: '1-770-736-8031',
      website: 'hildegard.org',
      company: { name: 'Romaguera-Crona', bs: 'harness real-time e-markets' },
      address: { city: 'Gwenborough' }
    });

    assert.equal(normalized.nama, 'Leanne Graham');
    assert.equal(normalized.nomorInduk, 'Bret');
    assert.equal(normalized.unit, 'Romaguera-Crona');
    assert.equal(normalized.customFields.Kota, 'Gwenborough');
    assert.equal(normalized.customFields.Website, 'hildegard.org');
  });

  it('aborts superseded search requests via AbortController and propagates ApiError', async () => {
    const originalFetch = globalThis.fetch;
    const logs = [];
    const client = new AsyncApiClient({ onLog: (entry) => logs.push(entry) });

    globalThis.fetch = (_url, { signal }) =>
      new Promise((resolve, reject) => {
        signal.addEventListener(
          'abort',
          () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          },
          { once: true }
        );
      });

    try {
      const sig1 = client.createSearchSignal();
      const firstPromise = client.listRecords({ search: 'al' }, { signal: sig1 });
      const sig2 = client.createSearchSignal();
      assert.equal(sig1.aborted, true);
      assert.equal(sig2.aborted, false);

      await assert.rejects(
        firstPromise,
        (err) => err instanceof ApiError && err.isAborted === true
      );
      assert.ok(logs.some((entry) => entry.phase === 'aborted'));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('verifies all DOM element IDs and error placeholders exist in index.html', async () => {
    const [html, appJs, uiJs] = await Promise.all([
      fs.readFile(path.join(publicDir, 'index.html'), 'utf8'),
      fs.readFile(path.join(publicDir, 'js', 'app.js'), 'utf8'),
      fs.readFile(path.join(publicDir, 'js', 'ui.js'), 'utf8')
    ]);

    const htmlIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
    const jsCombined = `${appJs}\n${uiJs}`;
    const referencedIds = [...jsCombined.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]);
    const missingIds = referencedIds.filter((id) => !htmlIds.has(id));
    assert.deepEqual(missingIds, []);
  });
});
