import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export const ALLOWED_CATEGORIES = ['Mahasiswa', 'Karyawan'];
export const ALLOWED_STATUSES = ['Aktif', 'Cuti', 'Lulus', 'Nonaktif'];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Generates initial seed records for Mahasiswa & Karyawan.
 * @returns {Array<object>}
 */
export function getSeedRecords() {
  const now = new Date().toISOString();
  return [
    {
      id: randomUUID(),
      nama: 'Alya Putri Ramadhani',
      nomorInduk: '2023010145',
      kategori: 'Mahasiswa',
      unit: 'Teknik Informatika',
      peran: 'Semester 6',
      email: 'alya.ramadhani@kampus.ac.id',
      telepon: '081234567801',
      status: 'Aktif',
      tahunMasuk: 2023,
      catatan: 'Fokus riset Rekayasa Perangkat Lunak & Web API',
      customFields: { IPK: '3.88', Beasiswa: 'Unggulan' },
      createdAt: now,
      updatedAt: now
    },
    {
      id: randomUUID(),
      nama: 'Bima Pratama Wijaya',
      nomorInduk: 'EMP-2021-018',
      kategori: 'Karyawan',
      unit: 'Engineering & Platform',
      peran: 'Backend Developer',
      email: 'bima.wijaya@perusahaan.co.id',
      telepon: '081298765402',
      status: 'Aktif',
      tahunMasuk: 2021,
      catatan: 'Penanggung jawab layanan REST API internal',
      customFields: { Lokasi: 'Jakarta Selatan', Grade: 'Senior' },
      createdAt: now,
      updatedAt: now
    },
    {
      id: randomUUID(),
      nama: 'Citra Dewi Lestari',
      nomorInduk: '2022040089',
      kategori: 'Mahasiswa',
      unit: 'Sistem Informasi',
      peran: 'Semester 8',
      email: 'citra.lestari@kampus.ac.id',
      telepon: '081345678903',
      status: 'Cuti',
      tahunMasuk: 2022,
      catatan: 'Sedang mengikuti program magang industri 1 semester',
      customFields: { IPK: '3.74', Pembimbing: 'Dr. Hendra' },
      createdAt: now,
      updatedAt: now
    },
    {
      id: randomUUID(),
      nama: 'Dimas Adi Nugroho',
      nomorInduk: 'EMP-2024-042',
      kategori: 'Karyawan',
      unit: 'Human Resources',
      peran: 'People Operations',
      email: 'dimas.nugroho@perusahaan.co.id',
      telepon: '085612345604',
      status: 'Aktif',
      tahunMasuk: 2024,
      catatan: 'Mengelola onboarding karyawan baru & administrasi',
      customFields: { Lokasi: 'Bandung', Shift: 'Hybrid' },
      createdAt: now,
      updatedAt: now
    },
    {
      id: randomUUID(),
      nama: 'Farah Nabila Kusuma',
      nomorInduk: '2020020031',
      kategori: 'Mahasiswa',
      unit: 'Manajemen Bisnis',
      peran: 'Alumni / Yudisium',
      email: 'farah.kusuma@kampus.ac.id',
      telepon: '082112233405',
      status: 'Lulus',
      tahunMasuk: 2020,
      catatan: 'Lulus dengan predikat Cum Laude',
      customFields: { IPK: '3.92', TahunLulus: '2024' },
      createdAt: now,
      updatedAt: now
    },
    {
      id: randomUUID(),
      nama: 'Raka Mahendra Putra',
      nomorInduk: 'EMP-2019-007',
      kategori: 'Karyawan',
      unit: 'Product & Design',
      peran: 'UI/UX Lead',
      email: 'raka.putra@perusahaan.co.id',
      telepon: '087855667706',
      status: 'Nonaktif',
      tahunMasuk: 2019,
      catatan: 'Kontrak proyek selesai per akhir kuartal',
      customFields: { Lokasi: 'Yogyakarta' },
      createdAt: now,
      updatedAt: now
    }
  ];
}

/**
 * Sanitizes customFields dictionary into clean string key-value pairs.
 * @param {unknown} rawCustomFields
 * @returns {Record<string, string>}
 */
function sanitizeCustomFields(rawCustomFields) {
  if (!rawCustomFields || typeof rawCustomFields !== 'object' || Array.isArray(rawCustomFields)) {
    return {};
  }

  const sanitized = {};
  const entries = Object.entries(rawCustomFields).slice(0, 10);
  for (const [rawKey, rawVal] of entries) {
    const key = String(rawKey ?? '').trim().slice(0, 40);
    const value = String(rawVal ?? '').trim().slice(0, 120);
    if (key && value) {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

/**
 * Validates and normalizes record input for create or update operations.
 * @param {Record<string, unknown>} payload
 * @param {{ partial?: boolean }} [options]
 * @returns {{ valid: boolean, errors: Record<string, string>, data: Record<string, unknown> }}
 */
export function validateRecordPayload(payload, { partial = false } = {}) {
  const errors = {};
  const data = {};

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: { body: 'Payload JSON harus berupa objek' }, data };
  }

  const has = (field) => Object.prototype.hasOwnProperty.call(payload, field);

  if (!partial || has('nama')) {
    const nama = typeof payload.nama === 'string' ? payload.nama.trim() : '';
    if (!nama || nama.length < 2) {
      errors.nama = 'Nama wajib diisi minimal 2 karakter.';
    } else if (nama.length > 100) {
      errors.nama = 'Nama maksimal 100 karakter.';
    } else {
      data.nama = nama;
    }
  }

  if (!partial || has('nomorInduk')) {
    const nomorInduk = typeof payload.nomorInduk === 'string' ? payload.nomorInduk.trim() : '';
    if (!nomorInduk || nomorInduk.length < 3) {
      errors.nomorInduk = 'NIM / NIP wajib diisi minimal 3 karakter.';
    } else if (nomorInduk.length > 32) {
      errors.nomorInduk = 'NIM / NIP maksimal 32 karakter.';
    } else {
      data.nomorInduk = nomorInduk;
    }
  }

  if (!partial || has('kategori')) {
    const kategori = typeof payload.kategori === 'string' ? payload.kategori.trim() : '';
    if (!ALLOWED_CATEGORIES.includes(kategori)) {
      errors.kategori = `Kategori harus salah satu dari: ${ALLOWED_CATEGORIES.join(', ')}.`;
    } else {
      data.kategori = kategori;
    }
  }

  if (!partial || has('unit')) {
    const unit = typeof payload.unit === 'string' ? payload.unit.trim() : '';
    if (!unit || unit.length < 2) {
      errors.unit = 'Jurusan / Divisi wajib diisi minimal 2 karakter.';
    } else if (unit.length > 80) {
      errors.unit = 'Jurusan / Divisi maksimal 80 karakter.';
    } else {
      data.unit = unit;
    }
  }

  if (!partial || has('peran')) {
    const peran = typeof payload.peran === 'string' ? payload.peran.trim() : '';
    if (peran.length > 80) {
      errors.peran = 'Semester / Jabatan maksimal 80 karakter.';
    } else {
      data.peran = peran;
    }
  }

  if (!partial || has('email')) {
    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    if (!email || !EMAIL_REGEX.test(email)) {
      errors.email = 'Format email tidak valid.';
    } else if (email.length > 120) {
      errors.email = 'Email maksimal 120 karakter.';
    } else {
      data.email = email;
    }
  }

  if (!partial || has('telepon')) {
    const telepon = typeof payload.telepon === 'string' ? payload.telepon.trim() : '';
    if (telepon && !/^[0-9+\-\s()]{6,20}$/.test(telepon)) {
      errors.telepon = 'Nomor telepon harus berupa 6-20 karakter angka/simbol telepon.';
    } else {
      data.telepon = telepon;
    }
  }

  if (!partial || has('status')) {
    const status = typeof payload.status === 'string' ? payload.status.trim() : 'Aktif';
    if (!ALLOWED_STATUSES.includes(status)) {
      errors.status = `Status harus salah satu dari: ${ALLOWED_STATUSES.join(', ')}.`;
    } else {
      data.status = status;
    }
  }

  if (!partial || has('tahunMasuk')) {
    if (payload.tahunMasuk === undefined || payload.tahunMasuk === null || payload.tahunMasuk === '') {
      data.tahunMasuk = new Date().getFullYear();
    } else {
      const parsedYear = Number(payload.tahunMasuk);
      if (!Number.isInteger(parsedYear) || parsedYear < 1980 || parsedYear > 2100) {
        errors.tahunMasuk = 'Tahun masuk harus berupa angka bulat antara 1980 dan 2100.';
      } else {
        data.tahunMasuk = parsedYear;
      }
    }
  }

  if (!partial || has('catatan')) {
    const catatan = typeof payload.catatan === 'string' ? payload.catatan.trim() : '';
    if (catatan.length > 300) {
      errors.catatan = 'Catatan maksimal 300 karakter.';
    } else {
      data.catatan = catatan;
    }
  }

  if (!partial || has('customFields')) {
    data.customFields = sanitizeCustomFields(payload.customFields);
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    data
  };
}

/**
 * Asynchronous file-backed repository with serialized write queue
 * to keep concurrent REST mutations consistent.
 */
export class RecordStorage {
  /**
   * @param {string} filePath
   */
  constructor(filePath) {
    this.filePath = filePath;
    this.writeQueue = Promise.resolve();
  }

  /**
   * Ensures the JSON storage file exists and returns parsed records.
   * @returns {Promise<Array<object>>}
   */
  async #readAllUnlocked() {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });

    try {
      const content = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(content);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      if (error && error.code === 'ENOENT') {
        const seed = getSeedRecords();
        await this.#writeAllUnlocked(seed);
        return seed;
      }
      throw error;
    }
  }

  /**
   * Atomically writes records to disk via a temp file rename.
   * @param {Array<object>} records
   * @returns {Promise<void>}
   */
  async #writeAllUnlocked(records) {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const tempPath = `${this.filePath}.${randomUUID()}.tmp`;
    await fs.writeFile(tempPath, JSON.stringify(records, null, 2), 'utf8');
    await fs.rename(tempPath, this.filePath);
  }

  /**
   * Serializes mutating operations so concurrent async requests never race.
   * @template T
   * @param {() => Promise<T>} task
   * @returns {Promise<T>}
   */
  #enqueue(task) {
    const run = this.writeQueue.then(task, task);
    this.writeQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  /**
   * Lists records with optional filtering and sorting.
   * @param {{ search?: string, kategori?: string, status?: string, sort?: string }} [query]
   * @returns {Promise<{ items: Array<object>, stats: object }>}
   */
  async list(query = {}) {
    await this.writeQueue;
    const records = await this.#readAllUnlocked();

    const stats = {
      total: records.length,
      mahasiswa: records.filter((r) => r.kategori === 'Mahasiswa').length,
      karyawan: records.filter((r) => r.kategori === 'Karyawan').length,
      aktif: records.filter((r) => r.status === 'Aktif').length
    };

    const search = (query.search ?? '').trim().toLowerCase();
    const kategori = (query.kategori ?? '').trim();
    const status = (query.status ?? '').trim();
    const sort = (query.sort ?? 'newest').trim();

    let filtered = records.filter((item) => {
      if (kategori && kategori !== 'Semua' && item.kategori !== kategori) {
        return false;
      }
      if (status && status !== 'Semua' && item.status !== status) {
        return false;
      }
      if (search) {
        const customValues = item.customFields
          ? Object.entries(item.customFields)
              .map(([k, v]) => `${k} ${v}`)
              .join(' ')
          : '';
        const haystack = [
          item.nama,
          item.nomorInduk,
          item.kategori,
          item.unit,
          item.peran,
          item.email,
          item.telepon,
          item.status,
          item.catatan,
          customValues
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(search)) {
          return false;
        }
      }
      return true;
    });

    if (sort === 'name_asc') {
      filtered = [...filtered].sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    } else if (sort === 'name_desc') {
      filtered = [...filtered].sort((a, b) => b.nama.localeCompare(a.nama, 'id'));
    } else if (sort === 'oldest') {
      filtered = [...filtered].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    } else {
      filtered = [...filtered].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    return { items: filtered, stats };
  }

  /**
   * Finds a single record by ID.
   * @param {string} id
   * @returns {Promise<object | null>}
   */
  async getById(id) {
    await this.writeQueue;
    const records = await this.#readAllUnlocked();
    return records.find((r) => r.id === id) ?? null;
  }

  /**
   * Creates a new record after checking uniqueness of nomorInduk and email.
   * @param {Record<string, unknown>} data
   * @returns {Promise<{ record?: object, conflict?: { field: string, message: string } }>}
   */
  async create(data) {
    return this.#enqueue(async () => {
      const records = await this.#readAllUnlocked();
      const duplicateNim = records.find(
        (r) => r.nomorInduk.toLowerCase() === String(data.nomorInduk).toLowerCase()
      );
      if (duplicateNim) {
        return {
          conflict: {
            field: 'nomorInduk',
            message: `NIM / NIP "${data.nomorInduk}" sudah terdaftar.`
          }
        };
      }

      const duplicateEmail = records.find(
        (r) => r.email.toLowerCase() === String(data.email).toLowerCase()
      );
      if (duplicateEmail) {
        return {
          conflict: {
            field: 'email',
            message: `Email "${data.email}" sudah terdaftar.`
          }
        };
      }

      const now = new Date().toISOString();
      const record = {
        id: randomUUID(),
        nama: data.nama,
        nomorInduk: data.nomorInduk,
        kategori: data.kategori,
        unit: data.unit,
        peran: data.peran ?? '',
        email: data.email,
        telepon: data.telepon ?? '',
        status: data.status ?? 'Aktif',
        tahunMasuk: data.tahunMasuk ?? new Date().getFullYear(),
        catatan: data.catatan ?? '',
        customFields: data.customFields ?? {},
        createdAt: now,
        updatedAt: now
      };

      records.unshift(record);
      await this.#writeAllUnlocked(records);
      return { record };
    });
  }

  /**
   * Updates an existing record completely or partially.
   * @param {string} id
   * @param {Record<string, unknown>} data
   * @returns {Promise<{ record?: object, notFound?: boolean, conflict?: { field: string, message: string } }>}
   */
  async update(id, data) {
    return this.#enqueue(async () => {
      const records = await this.#readAllUnlocked();
      const index = records.findIndex((r) => r.id === id);
      if (index === -1) {
        return { notFound: true };
      }

      if (data.nomorInduk) {
        const duplicateNim = records.find(
          (r) => r.id !== id && r.nomorInduk.toLowerCase() === String(data.nomorInduk).toLowerCase()
        );
        if (duplicateNim) {
          return {
            conflict: {
              field: 'nomorInduk',
              message: `NIM / NIP "${data.nomorInduk}" sudah digunakan data lain.`
            }
          };
        }
      }

      if (data.email) {
        const duplicateEmail = records.find(
          (r) => r.id !== id && r.email.toLowerCase() === String(data.email).toLowerCase()
        );
        if (duplicateEmail) {
          return {
            conflict: {
              field: 'email',
              message: `Email "${data.email}" sudah digunakan data lain.`
            }
          };
        }
      }

      const updated = {
        ...records[index],
        ...data,
        id: records[index].id,
        createdAt: records[index].createdAt,
        updatedAt: new Date().toISOString()
      };

      records[index] = updated;
      await this.#writeAllUnlocked(records);
      return { record: updated };
    });
  }

  /**
   * Deletes a record by ID.
   * @param {string} id
   * @returns {Promise<{ deleted?: object, notFound?: boolean }>}
   */
  async delete(id) {
    return this.#enqueue(async () => {
      const records = await this.#readAllUnlocked();
      const index = records.findIndex((r) => r.id === id);
      if (index === -1) {
        return { notFound: true };
      }
      const [deleted] = records.splice(index, 1);
      await this.#writeAllUnlocked(records);
      return { deleted };
    });
  }

  /**
   * Resets all records back to the initial seed dataset.
   * @returns {Promise<Array<object>>}
   */
  async resetSeed() {
    return this.#enqueue(async () => {
      const seed = getSeedRecords();
      await this.#writeAllUnlocked(seed);
      return seed;
    });
  }
}
