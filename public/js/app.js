import { ApiError, AsyncApiClient } from './api.js';
import {
  addCustomFieldRow,
  collectCustomFields,
  renderApiLogs,
  renderDetailModalBody,
  renderRecordsTable,
  renderStats,
  renderTableSkeleton,
  showFormErrors,
  showToast
} from './ui.js';

const STORAGE_SETTINGS_KEY = 'async_crud_api_settings_v1';

const state = {
  records: [],
  logs: [],
  editingId: null,
  deletingRecord: null,
  filters: {
    search: '',
    kategori: 'Semua',
    status: 'Semua',
    sort: 'newest'
  }
};

const api = new AsyncApiClient({
  onLog: (entry) => {
    const existingIndex = state.logs.findIndex((item) => item.id === entry.id);
    if (existingIndex >= 0) {
      state.logs[existingIndex] = entry;
    } else {
      state.logs.unshift(entry);
      if (state.logs.length > 25) {
        state.logs.pop();
      }
    }
    renderApiLogs(state.logs);
  },
  onBusyChange: (busyCount) => {
    const indicator = document.getElementById('async-indicator');
    const dot = document.getElementById('connection-dot');
    if (busyCount > 0) {
      indicator.classList.remove('hidden');
      dot.classList.add('busy');
    } else {
      indicator.classList.add('hidden');
      dot.classList.remove('busy');
    }
  }
});

// DOM references
const recordModal = document.getElementById('record-modal');
const recordForm = document.getElementById('record-form');
const detailModal = document.getElementById('detail-modal');
const deleteModal = document.getElementById('delete-modal');
const settingsModal = document.getElementById('settings-modal');
const globalAlert = document.getElementById('global-alert');

/**
 * Loads saved API integration mode from localStorage.
 */
function loadSavedSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      api.configure({
        mode: parsed.mode === 'external' ? 'external' : 'local',
        externalUrl: parsed.externalUrl ?? ''
      });
    }
  } catch {
    // Ignore storage read issues
  }
  updateConnectionPill();
}

function updateConnectionPill() {
  const label = document.getElementById('connection-label');
  const resetBtn = document.getElementById('btn-reset-demo');
  if (api.mode === 'external' && api.externalUrl) {
    label.textContent = `API Eksternal: ${api.externalUrl}`;
    resetBtn.disabled = true;
  } else {
    label.textContent = 'REST API Lokal (/api/records)';
    resetBtn.disabled = false;
  }
}

function showGlobalAlert(title, message) {
  document.getElementById('global-alert-title').textContent = title;
  document.getElementById('global-alert-message').textContent = message;
  document.getElementById('connection-dot').classList.add('error');
  globalAlert.classList.remove('hidden');
}

function hideGlobalAlert() {
  document.getElementById('connection-dot').classList.remove('error');
  globalAlert.classList.add('hidden');
}

/**
 * Fetches records asynchronously with AbortController support for rapid filtering/search.
 * @param {{ useSearchSignal?: boolean, showSkeleton?: boolean }} [options]
 */
async function loadRecords({ useSearchSignal = false, showSkeleton = true } = {}) {
  const signal = useSearchSignal ? api.createSearchSignal() : undefined;
  if (showSkeleton) {
    renderTableSkeleton(5);
  }

  try {
    hideGlobalAlert();
    const { items, stats } = await api.listRecords(state.filters, { signal });
    state.records = items;
    renderStats(stats);
    renderTable();
  } catch (error) {
    if (error instanceof ApiError && error.isAborted) {
      return;
    }
    showGlobalAlert('Gagal mengambil data dari API', error.message);
    renderTable();
  }
}

/**
 * Demonstrates concurrent Promise.all() execution for health check and data fetch.
 */
async function syncParallel() {
  const btn = document.getElementById('btn-sync-all');
  btn.disabled = true;
  renderTableSkeleton(4);

  try {
    hideGlobalAlert();
    const [health, listResult] = await Promise.all([
      api.checkHealth(),
      api.listRecords(state.filters)
    ]);
    state.records = listResult.items;
    renderStats(listResult.stats);
    renderTable();
    const statusText = health.status === 'external' ? 'API Eksternal aktif' : 'REST API Lokal sehat';
    showToast(`Sinkronisasi paralel selesai (${statusText}).`, 'success');
  } catch (error) {
    showGlobalAlert('Sinkronisasi paralel gagal', error.message);
  } finally {
    btn.disabled = false;
  }
}

function renderTable() {
  renderRecordsTable(state.records, {
    onView: handleViewDetail,
    onEdit: openEditModal,
    onDelete: openDeleteModal,
    onStatusChange: handleQuickStatusPatch
  });
}

async function handleViewDetail(id) {
  detailModal.classList.remove('hidden');
  const body = document.getElementById('detail-modal-body');
  body.textContent = 'Mengambil detail data secara asynchronous...';

  try {
    const record = await api.getRecord(id);
    renderDetailModalBody(record);
  } catch (error) {
    body.textContent = `Gagal memuat detail: ${error.message}`;
    showToast(error.message, 'error');
  }
}

function updateExternalStats() {
  renderStats({
    total: state.records.length,
    mahasiswa: state.records.filter((r) => r.kategori === 'Mahasiswa').length,
    karyawan: state.records.filter((r) => r.kategori === 'Karyawan').length,
    aktif: state.records.filter((r) => r.status === 'Aktif').length
  });
}

async function handleQuickStatusPatch(id, nextStatus, selectEl) {
  const existing = state.records.find((r) => r.id === id);
  const previousStatus = existing?.status ?? 'Aktif';
  selectEl.disabled = true;

  try {
    const { message } = await api.patchRecord(id, { status: nextStatus });
    showToast(message, 'success');
    if (api.mode === 'external') {
      state.records = state.records.map((r) => (r.id === id ? { ...r, status: nextStatus } : r));
      updateExternalStats();
      renderTable();
    } else {
      await loadRecords({ showSkeleton: false });
    }
  } catch (error) {
    selectEl.value = previousStatus;
    showToast(error.message, 'error');
  } finally {
    selectEl.disabled = false;
  }
}

function updateCategoryLabels(kategori) {
  const nimLabel = document.getElementById('label-nomorInduk');
  const unitLabel = document.getElementById('label-unit');
  const peranLabel = document.getElementById('label-peran');
  const nimInput = document.getElementById('field-nomorInduk');
  const unitInput = document.getElementById('field-unit');
  const peranInput = document.getElementById('field-peran');

  if (kategori === 'Mahasiswa') {
    nimLabel.innerHTML = 'NIM <span class="req">*</span>';
    unitLabel.innerHTML = 'Jurusan / Prodi <span class="req">*</span>';
    peranLabel.textContent = 'Semester / Konsentrasi';
    nimInput.placeholder = 'Contoh: 2023010145';
    unitInput.placeholder = 'Contoh: Teknik Informatika';
    peranInput.placeholder = 'Contoh: Semester 6';
  } else {
    nimLabel.innerHTML = 'NIP / ID Karyawan <span class="req">*</span>';
    unitLabel.innerHTML = 'Divisi / Departemen <span class="req">*</span>';
    peranLabel.textContent = 'Jabatan / Posisi';
    nimInput.placeholder = 'Contoh: EMP-2024-042';
    unitInput.placeholder = 'Contoh: Engineering & Platform';
    peranInput.placeholder = 'Contoh: Backend Developer';
  }
}

function openCreateModal() {
  state.editingId = null;
  document.getElementById('record-modal-title').textContent = 'Tambah Data Mahasiswa / Karyawan';
  document.getElementById('record-modal-subtitle').textContent = 'Mengirim request POST secara asynchronous ke REST API';
  document.querySelector('#btn-submit-record .btn-label').textContent = 'Simpan (POST)';

  recordForm.reset();
  document.getElementById('field-kategori').value = 'Mahasiswa';
  document.getElementById('field-status').value = 'Aktif';
  document.getElementById('field-tahunMasuk').value = String(new Date().getFullYear());
  document.getElementById('custom-fields-list').replaceChildren();
  updateCategoryLabels('Mahasiswa');
  showFormErrors({});
  recordModal.classList.remove('hidden');
  document.getElementById('field-nama').focus();
}

function openEditModal(record) {
  state.editingId = record.id;
  document.getElementById('record-modal-title').textContent = `Edit Data: ${record.nama}`;
  document.getElementById('record-modal-subtitle').textContent = `Mengirim request PUT ke /records/${record.id}`;
  document.querySelector('#btn-submit-record .btn-label').textContent = 'Perbarui (PUT)';

  document.getElementById('field-kategori').value = record.kategori;
  document.getElementById('field-status').value = record.status;
  document.getElementById('field-nama').value = record.nama;
  document.getElementById('field-nomorInduk').value = record.nomorInduk;
  document.getElementById('field-unit').value = record.unit;
  document.getElementById('field-peran').value = record.peran ?? '';
  document.getElementById('field-email').value = record.email;
  document.getElementById('field-telepon').value = record.telepon ?? '';
  document.getElementById('field-tahunMasuk').value = record.tahunMasuk ?? new Date().getFullYear();
  document.getElementById('field-catatan').value = record.catatan ?? '';

  const customList = document.getElementById('custom-fields-list');
  customList.replaceChildren();
  for (const [key, val] of Object.entries(record.customFields ?? {})) {
    addCustomFieldRow(key, val);
  }

  updateCategoryLabels(record.kategori);
  showFormErrors({});
  recordModal.classList.remove('hidden');
  document.getElementById('field-nama').focus();
}

function closeRecordModal() {
  recordModal.classList.add('hidden');
  state.editingId = null;
}

function validateClientPayload(payload) {
  const errors = {};
  if (!payload.nama || payload.nama.length < 2) errors.nama = 'Nama minimal 2 karakter.';
  if (!payload.nomorInduk || payload.nomorInduk.length < 3) errors.nomorInduk = 'NIM / NIP minimal 3 karakter.';
  if (!payload.unit || payload.unit.length < 2) errors.unit = 'Jurusan / Divisi minimal 2 karakter.';
  if (!payload.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
    errors.email = 'Masukkan alamat email yang valid.';
  }
  return errors;
}

async function handleFormSubmit(event) {
  event.preventDefault();
  showFormErrors({});

  const submitBtn = document.getElementById('btn-submit-record');
  const labelSpan = submitBtn.querySelector('.btn-label');
  const originalLabel = labelSpan.textContent;

  const payload = {
    kategori: document.getElementById('field-kategori').value,
    status: document.getElementById('field-status').value,
    nama: document.getElementById('field-nama').value.trim(),
    nomorInduk: document.getElementById('field-nomorInduk').value.trim(),
    unit: document.getElementById('field-unit').value.trim(),
    peran: document.getElementById('field-peran').value.trim(),
    email: document.getElementById('field-email').value.trim(),
    telepon: document.getElementById('field-telepon').value.trim(),
    tahunMasuk: document.getElementById('field-tahunMasuk').value
      ? Number(document.getElementById('field-tahunMasuk').value)
      : new Date().getFullYear(),
    catatan: document.getElementById('field-catatan').value.trim(),
    customFields: collectCustomFields()
  };

  const clientErrors = validateClientPayload(payload);
  if (Object.keys(clientErrors).length > 0) {
    showFormErrors(clientErrors);
    return;
  }

  submitBtn.disabled = true;
  labelSpan.textContent = 'Mengirim ke API...';

  try {
    const result = state.editingId
      ? await api.updateRecord(state.editingId, payload)
      : await api.createRecord(payload);

    if (api.mode === 'external') {
      if (state.editingId) {
        state.records = state.records.map((item) =>
          item.id === state.editingId ? { ...item, ...result.record } : item
        );
      } else {
        state.records.unshift(result.record);
      }
      updateExternalStats();
      renderTable();
    } else {
      await loadRecords({ showSkeleton: false });
    }

    closeRecordModal();
    showToast(result.message, 'success');
  } catch (error) {
    if (error instanceof ApiError && Object.keys(error.errors).length > 0) {
      showFormErrors(error.errors);
    }
    showToast(error.message, 'error');
  } finally {
    submitBtn.disabled = false;
    labelSpan.textContent = originalLabel;
  }
}

function openDeleteModal(record) {
  state.deletingRecord = record;
  document.getElementById('delete-confirm-text').textContent =
    `Hapus data "${record.nama}" (${record.nomorInduk}) secara permanen melalui DELETE API?`;
  deleteModal.classList.remove('hidden');
}

async function confirmDelete() {
  if (!state.deletingRecord) return;
  const btn = document.getElementById('btn-confirm-delete');
  btn.disabled = true;
  btn.textContent = 'Menghapus...';

  try {
    const targetId = state.deletingRecord.id;
    const { message } = await api.deleteRecord(targetId);
    deleteModal.classList.add('hidden');
    state.deletingRecord = null;
    showToast(message, 'success');

    if (api.mode === 'external') {
      state.records = state.records.filter((r) => r.id !== targetId);
      updateExternalStats();
      renderTable();
    } else {
      await loadRecords({ showSkeleton: false });
    }
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Ya, Hapus (DELETE)';
  }
}

async function handleResetDemo() {
  const btn = document.getElementById('btn-reset-demo');
  btn.disabled = true;
  try {
    const { message } = await api.resetDemoData();
    showToast(message, 'info');
    await loadRecords();
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    btn.disabled = api.mode === 'external';
  }
}

function openSettingsModal() {
  document.getElementById('mode-local').checked = api.mode === 'local';
  document.getElementById('mode-external').checked = api.mode === 'external';
  document.getElementById('field-external-url').value = api.externalUrl;
  toggleExternalUrlVisibility();
  settingsModal.classList.remove('hidden');
}

function toggleExternalUrlVisibility() {
  const isExternal = document.getElementById('mode-external').checked;
  document.getElementById('external-url-group').classList.toggle('hidden', !isExternal);
}

function bindEvents() {
  // Search with debounce + AbortController
  let searchTimer = null;
  document.getElementById('search-input').addEventListener('input', (e) => {
    state.filters.search = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      loadRecords({ useSearchSignal: true, showSkeleton: true });
    }, 240);
  });

  document.getElementById('filter-kategori').addEventListener('change', (e) => {
    state.filters.kategori = e.target.value;
    loadRecords();
  });

  document.getElementById('filter-status').addEventListener('change', (e) => {
    state.filters.status = e.target.value;
    loadRecords();
  });

  document.getElementById('sort-select').addEventListener('change', (e) => {
    state.filters.sort = e.target.value;
    loadRecords();
  });

  document.getElementById('delay-select').addEventListener('change', (e) => {
    api.configure({ simulatedDelayMs: Number(e.target.value) });
    showToast(`Simulasi latensi API diatur ke ${e.target.value} ms.`, 'info');
  });

  document.getElementById('simulate-error-toggle').addEventListener('change', (e) => {
    api.configure({ simulateError: e.target.checked });
    showToast(
      e.target.checked ? 'Simulasi Error API (503) diaktifkan.' : 'Simulasi Error API dimatikan.',
      e.target.checked ? 'error' : 'info'
    );
  });

  document.getElementById('btn-sync-all').addEventListener('click', syncParallel);
  document.getElementById('btn-reset-demo').addEventListener('click', handleResetDemo);
  document.getElementById('btn-add-record').addEventListener('click', openCreateModal);
  document.getElementById('btn-empty-add').addEventListener('click', openCreateModal);
  document.getElementById('btn-retry-fetch').addEventListener('click', () => loadRecords());
  document.getElementById('btn-dismiss-alert').addEventListener('click', hideGlobalAlert);

  document.getElementById('btn-clear-logs').addEventListener('click', () => {
    state.logs = [];
    renderApiLogs(state.logs);
  });

  // Form modal events
  document.getElementById('field-kategori').addEventListener('change', (e) => {
    updateCategoryLabels(e.target.value);
  });
  document.getElementById('btn-add-custom-field').addEventListener('click', () => addCustomFieldRow());
  document.getElementById('btn-close-record-modal').addEventListener('click', closeRecordModal);
  document.getElementById('btn-cancel-record-modal').addEventListener('click', closeRecordModal);
  recordForm.addEventListener('submit', handleFormSubmit);

  // Detail modal events
  document.getElementById('btn-close-detail-modal').addEventListener('click', () => detailModal.classList.add('hidden'));
  document.getElementById('btn-close-detail-footer').addEventListener('click', () => detailModal.classList.add('hidden'));

  // Delete modal events
  document.getElementById('btn-close-delete-modal').addEventListener('click', () => deleteModal.classList.add('hidden'));
  document.getElementById('btn-cancel-delete').addEventListener('click', () => deleteModal.classList.add('hidden'));
  document.getElementById('btn-confirm-delete').addEventListener('click', confirmDelete);

  // Settings modal events
  document.getElementById('btn-api-settings').addEventListener('click', openSettingsModal);
  document.getElementById('btn-close-settings-modal').addEventListener('click', () => settingsModal.classList.add('hidden'));
  document.getElementById('btn-cancel-settings').addEventListener('click', () => settingsModal.classList.add('hidden'));
  document.getElementById('mode-local').addEventListener('change', toggleExternalUrlVisibility);
  document.getElementById('mode-external').addEventListener('change', toggleExternalUrlVisibility);

  document.querySelectorAll('[data-preset-url]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('field-external-url').value = btn.getAttribute('data-preset-url');
    });
  });

  document.getElementById('settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const mode = document.getElementById('mode-external').checked ? 'external' : 'local';
    const externalUrl = document.getElementById('field-external-url').value.trim();
    if (mode === 'external' && !externalUrl) {
      showToast('Masukkan URL endpoint API eksternal yang valid.', 'error');
      return;
    }

    api.configure({ mode, externalUrl });
    localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify({ mode, externalUrl }));
    updateConnectionPill();
    settingsModal.classList.add('hidden');
    showToast(
      mode === 'external' ? `Terhubung ke API eksternal: ${externalUrl}` : 'Beralih ke REST API Lokal.',
      'info'
    );
    await loadRecords();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeRecordModal();
      detailModal.classList.add('hidden');
      deleteModal.classList.add('hidden');
      settingsModal.classList.add('hidden');
    }
  });
}

async function init() {
  loadSavedSettings();
  bindEvents();
  await syncParallel();
}

init();
