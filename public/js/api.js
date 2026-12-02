/**
 * Structured error returned when an async API call fails.
 */
export class ApiError extends Error {
  /**
   * @param {string} message
   * @param {{ status?: number, errors?: Record<string, string>, isAborted?: boolean }} [meta]
   */
  constructor(message, { status = 0, errors = {}, isAborted = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
    this.isAborted = isAborted;
  }
}

/**
 * Normalizes records from either the local REST API or external public APIs
 * (such as JSONPlaceholder /users or MockAPI) into a unified UI schema.
 * @param {Record<string, any>} raw
 * @returns {Record<string, any>}
 */
export function normalizeRecord(raw) {
  if (!raw || typeof raw !== 'object') {
    return raw;
  }

  if (typeof raw.nama === 'string' && typeof raw.nomorInduk === 'string') {
    return raw;
  }

  // Adapter for JSONPlaceholder / standard external user APIs
  const city = raw.address?.city;
  const companyName = raw.company?.name;
  const customFields = { ...(raw.customFields ?? {}) };
  if (city && !customFields.Kota) {
    customFields.Kota = String(city);
  }
  if (raw.website && !customFields.Website) {
    customFields.Website = String(raw.website);
  }

  return {
    id: String(raw.id ?? crypto.randomUUID()),
    nama: String(raw.nama ?? raw.name ?? 'Tanpa Nama'),
    nomorInduk: String(raw.nomorInduk ?? raw.username ?? `EXT-${raw.id ?? '0'}`),
    kategori: raw.kategori === 'Mahasiswa' ? 'Mahasiswa' : 'Karyawan',
    unit: String(raw.unit ?? companyName ?? 'Mitra Eksternal'),
    peran: String(raw.peran ?? raw.company?.bs ?? 'Kontak API Eksternal'),
    email: String(raw.email ?? '-'),
    telepon: String(raw.telepon ?? raw.phone ?? ''),
    status: raw.status ?? 'Aktif',
    tahunMasuk: Number(raw.tahunMasuk ?? new Date().getFullYear()),
    catatan: String(raw.catatan ?? raw.company?.catchPhrase ?? ''),
    customFields,
    createdAt: raw.createdAt ?? new Date().toISOString(),
    updatedAt: raw.updatedAt ?? new Date().toISOString()
  };
}

/**
 * Asynchronous REST API client built with fetch(), async/await, and AbortController.
 */
export class AsyncApiClient {
  /**
   * @param {{ onLog?: (entry: object) => void, onBusyChange?: (busyCount: number) => void }} [hooks]
   */
  constructor({ onLog, onBusyChange } = {}) {
    this.mode = 'local';
    this.externalUrl = '';
    this.simulatedDelayMs = 0;
    this.simulateError = false;
    this.onLog = onLog ?? (() => {});
    this.onBusyChange = onBusyChange ?? (() => {});
    this.inFlightCount = 0;
    this.activeSearchController = null;
  }

  /**
   * Updates client configuration.
   * @param {{ mode?: 'local' | 'external', externalUrl?: string, simulatedDelayMs?: number, simulateError?: boolean }} config
   */
  configure(config) {
    if (config.mode) this.mode = config.mode;
    if (typeof config.externalUrl === 'string') this.externalUrl = config.externalUrl.trim().replace(/\/+$/, '');
    if (typeof config.simulatedDelayMs === 'number') this.simulatedDelayMs = config.simulatedDelayMs;
    if (typeof config.simulateError === 'boolean') this.simulateError = config.simulateError;
  }

  /**
   * Cancels any superseded search request via AbortController.
   * @returns {AbortSignal}
   */
  createSearchSignal() {
    if (this.activeSearchController) {
      this.activeSearchController.abort('Superseded by newer search query');
    }
    this.activeSearchController = new AbortController();
    return this.activeSearchController.signal;
  }

  /**
   * Resolves the base resource URL depending on local vs external API mode.
   * @returns {string}
   */
  getRecordsEndpoint() {
    if (this.mode === 'external' && this.externalUrl) {
      return this.externalUrl;
    }
    return '/api/records';
  }

  /**
   * Executes an asynchronous fetch request with timeout, AbortController support,
   * and live telemetry logging.
   * @param {string} url
   * @param {RequestInit & { externalSignal?: AbortSignal }} [options]
   * @returns {Promise<any>}
   */
  async request(url, { method = 'GET', body, externalSignal } = {}) {
    const requestId = crypto.randomUUID().slice(0, 8);
    const startTime = performance.now();

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort('Request timeout (12s)'), 12000);

    const onExternalAbort = () => controller.abort(externalSignal.reason ?? 'Aborted');
    if (externalSignal) {
      if (externalSignal.aborted) {
        onExternalAbort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    this.inFlightCount += 1;
    this.onBusyChange(this.inFlightCount);
    this.onLog({
      id: requestId,
      phase: 'pending',
      method,
      url,
      statusText: 'PENDING...',
      durationMs: null,
      preview: body ? JSON.stringify(body, null, 2) : 'Menunggu respons async dari server...'
    });

    try {
      const headers = { Accept: 'application/json' };
      if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }
      if (this.mode === 'local') {
        if (this.simulatedDelayMs > 0) {
          headers['X-Simulate-Delay'] = String(this.simulatedDelayMs);
        }
        if (this.simulateError) {
          headers['X-Simulate-Error'] = 'true';
        }
      }

      const response = await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal
      });

      const durationMs = Math.round(performance.now() - startTime);
      const rawText = await response.text();
      let parsed = null;
      try {
        parsed = rawText ? JSON.parse(rawText) : null;
      } catch {
        parsed = { raw: rawText };
      }

      if (!response.ok) {
        const message = parsed?.message || `HTTP Error ${response.status} ${response.statusText}`;
        this.onLog({
          id: requestId,
          phase: 'error',
          method,
          url,
          statusText: `${response.status} ERROR`,
          durationMs,
          preview: JSON.stringify(parsed, null, 2)
        });
        throw new ApiError(message, {
          status: response.status,
          errors: parsed?.errors ?? {}
        });
      }

      this.onLog({
        id: requestId,
        phase: 'success',
        method,
        url,
        statusText: `${response.status} OK`,
        durationMs,
        preview: JSON.stringify(parsed, null, 2)
      });

      return parsed;
    } catch (error) {
      const durationMs = Math.round(performance.now() - startTime);
      if (error instanceof ApiError) {
        throw error;
      }

      const isAborted = error?.name === 'AbortError' || controller.signal.aborted;
      this.onLog({
        id: requestId,
        phase: isAborted ? 'aborted' : 'error',
        method,
        url,
        statusText: isAborted ? 'ABORTED' : 'NETWORK ERR',
        durationMs,
        preview: String(controller.signal.reason || error?.message || 'Koneksi jaringan gagal')
      });

      throw new ApiError(
        isAborted
          ? 'Permintaan sebelumnya dibatalkan otomatis (AbortController).'
          : `Gagal terhubung ke API (${error?.message || 'Network Error'}).`,
        { isAborted }
      );
    } finally {
      clearTimeout(timeoutId);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
      this.inFlightCount = Math.max(0, this.inFlightCount - 1);
      this.onBusyChange(this.inFlightCount);
    }
  }

  /**
   * Checks health of local API or verifies reachability in external mode.
   * @returns {Promise<object>}
   */
  async checkHealth() {
    if (this.mode === 'external') {
      return {
        success: true,
        status: 'external',
        endpoint: this.getRecordsEndpoint()
      };
    }
    return this.request('/api/health', { method: 'GET' });
  }

  /**
   * Fetches records asynchronously with optional query filters.
   * @param {{ search?: string, kategori?: string, status?: string, sort?: string }} [filters]
   * @param {{ signal?: AbortSignal }} [options]
   * @returns {Promise<{ items: Array<object>, stats: object }>}
   */
  async listRecords(filters = {}, { signal } = {}) {
    if (this.mode === 'local') {
      const params = new URLSearchParams();
      if (filters.search) params.set('search', filters.search);
      if (filters.kategori && filters.kategori !== 'Semua') params.set('kategori', filters.kategori);
      if (filters.status && filters.status !== 'Semua') params.set('status', filters.status);
      if (filters.sort) params.set('sort', filters.sort);

      const qs = params.toString();
      const url = qs ? `/api/records?${qs}` : '/api/records';
      const payload = await this.request(url, { method: 'GET', externalSignal: signal });
      return {
        items: (payload?.data ?? []).map(normalizeRecord),
        stats: payload?.meta?.stats ?? computeStats(payload?.data ?? [])
      };
    }

    const payload = await this.request(this.getRecordsEndpoint(), {
      method: 'GET',
      externalSignal: signal
    });
    const rawList = Array.isArray(payload) ? payload : Array.isArray(payload?.data) ? payload.data : [];
    const normalized = rawList.map(normalizeRecord);
    const filtered = applyClientFilter(normalized, filters);
    return {
      items: filtered,
      stats: computeStats(normalized)
    };
  }

  /**
   * Fetches a single record by ID.
   * @param {string} id
   * @returns {Promise<object>}
   */
  async getRecord(id) {
    const url = `${this.getRecordsEndpoint()}/${encodeURIComponent(id)}`;
    const payload = await this.request(url, { method: 'GET' });
    const raw = payload?.data ?? payload;
    return normalizeRecord(raw);
  }

  /**
   * Creates a new record via POST.
   * @param {Record<string, unknown>} data
   * @returns {Promise<{ record: object, message: string }>}
   */
  async createRecord(data) {
    const payload = await this.request(this.getRecordsEndpoint(), {
      method: 'POST',
      body: data
    });
    return {
      record: normalizeRecord(payload?.data ?? { ...data, id: payload?.id ?? crypto.randomUUID() }),
      message: payload?.message || 'Data berhasil dibuat melalui API.'
    };
  }

  /**
   * Updates an entire record via PUT.
   * @param {string} id
   * @param {Record<string, unknown>} data
   * @returns {Promise<{ record: object, message: string }>}
   */
  async updateRecord(id, data) {
    const url = `${this.getRecordsEndpoint()}/${encodeURIComponent(id)}`;
    const payload = await this.request(url, {
      method: 'PUT',
      body: data
    });
    return {
      record: normalizeRecord(payload?.data ?? { ...data, id }),
      message: payload?.message || 'Data berhasil diperbarui di API.'
    };
  }

  /**
   * Partially updates a record via PATCH.
   * @param {string} id
   * @param {Record<string, unknown>} partialData
   * @returns {Promise<{ record: object, message: string }>}
   */
  async patchRecord(id, partialData) {
    const url = `${this.getRecordsEndpoint()}/${encodeURIComponent(id)}`;
    const payload = await this.request(url, {
      method: 'PATCH',
      body: partialData
    });
    return {
      record: normalizeRecord(payload?.data ?? { ...partialData, id }),
      message: payload?.message || 'Status data diperbarui via PATCH.'
    };
  }

  /**
   * Deletes a record via DELETE.
   * @param {string} id
   * @returns {Promise<{ message: string }>}
   */
  async deleteRecord(id) {
    const url = `${this.getRecordsEndpoint()}/${encodeURIComponent(id)}`;
    const payload = await this.request(url, { method: 'DELETE' });
    return {
      message: payload?.message || 'Data berhasil dihapus dari API.'
    };
  }

  /**
   * Resets local API data back to initial seed dataset.
   * @returns {Promise<{ message: string }>}
   */
  async resetDemoData() {
    if (this.mode !== 'local') {
      throw new ApiError('Reset Demo hanya tersedia pada mode REST API Lokal.');
    }
    const payload = await this.request('/api/records/reset', { method: 'POST' });
    return { message: payload?.message || 'Data demo berhasil direset.' };
  }
}

function computeStats(records) {
  return {
    total: records.length,
    mahasiswa: records.filter((r) => r.kategori === 'Mahasiswa').length,
    karyawan: records.filter((r) => r.kategori === 'Karyawan').length,
    aktif: records.filter((r) => r.status === 'Aktif').length
  };
}

function applyClientFilter(records, filters) {
  const search = (filters.search ?? '').trim().toLowerCase();
  const kategori = filters.kategori ?? 'Semua';
  const status = filters.status ?? 'Semua';
  const sort = filters.sort ?? 'newest';

  let list = records.filter((item) => {
    if (kategori !== 'Semua' && item.kategori !== kategori) return false;
    if (status !== 'Semua' && item.status !== status) return false;
    if (search) {
      const text = [
        item.nama,
        item.nomorInduk,
        item.kategori,
        item.unit,
        item.peran,
        item.email,
        item.telepon,
        item.catatan,
        ...Object.entries(item.customFields ?? {}).flat()
      ]
        .join(' ')
        .toLowerCase();
      if (!text.includes(search)) return false;
    }
    return true;
  });

  if (sort === 'name_asc') {
    list = [...list].sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  } else if (sort === 'name_desc') {
    list = [...list].sort((a, b) => b.nama.localeCompare(a.nama, 'id'));
  }
  return list;
}
