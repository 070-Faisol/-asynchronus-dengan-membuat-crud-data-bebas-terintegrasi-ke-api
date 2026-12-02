const ALLOWED_STATUSES = ['Aktif', 'Cuti', 'Lulus', 'Nonaktif'];

/**
 * Helper to create DOM elements safely without unsafe HTML interpolation.
 * @param {string} tag
 * @param {{ className?: string, text?: string, attrs?: Record<string, string> }} [options]
 * @param {Array<Node | string>} [children]
 * @returns {HTMLElement}
 */
function el(tag, { className, text, attrs } = {}, children = []) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, v);
    }
  }
  for (const child of children) {
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

/**
 * Updates KPI stat cards.
 * @param {{ total?: number, mahasiswa?: number, karyawan?: number, aktif?: number }} stats
 */
export function renderStats(stats) {
  document.getElementById('stat-total').textContent = String(stats?.total ?? 0);
  document.getElementById('stat-mahasiswa').textContent = String(stats?.mahasiswa ?? 0);
  document.getElementById('stat-karyawan').textContent = String(stats?.karyawan ?? 0);
  document.getElementById('stat-aktif').textContent = String(stats?.aktif ?? 0);
}

/**
 * Shows skeleton rows in the data table while an async GET request is in flight.
 * @param {number} [rowCount]
 */
export function renderTableSkeleton(rowCount = 5) {
  const tbody = document.getElementById('records-tbody');
  const emptyState = document.getElementById('empty-state');
  emptyState.classList.add('hidden');
  tbody.replaceChildren();

  for (let i = 0; i < rowCount; i += 1) {
    const tr = document.createElement('tr');
    for (let c = 0; c < 6; c += 1) {
      const td = el('td', {}, [
        el('div', { className: 'skeleton-line' }),
        el('div', { className: 'skeleton-line skeleton-sm' })
      ]);
      tr.append(td);
    }
    tbody.append(tr);
  }
}

/**
 * Renders the Mahasiswa & Karyawan records table safely.
 * @param {Array<object>} records
 * @param {{ onView: (id: string) => void, onEdit: (record: object) => void, onDelete: (record: object) => void, onStatusChange: (id: string, status: string, selectEl: HTMLSelectElement) => void }} handlers
 */
export function renderRecordsTable(records, handlers) {
  const tbody = document.getElementById('records-tbody');
  const emptyState = document.getElementById('empty-state');
  const countLabel = document.getElementById('table-count-label');

  tbody.replaceChildren();
  countLabel.textContent = `Menampilkan ${records.length} data`;

  if (records.length === 0) {
    emptyState.classList.remove('hidden');
    return;
  }
  emptyState.classList.add('hidden');

  for (const record of records) {
    const tr = document.createElement('tr');

    // 1. Identitas
    const tdIdentity = el('td', {}, [
      el('div', { className: 'cell-title', text: record.nama }),
      el('span', { className: 'mono-id', text: record.nomorInduk }),
      record.tahunMasuk
        ? el('div', { className: 'cell-sub', text: `Angkatan / Masuk: ${record.tahunMasuk}` })
        : ''
    ]);

    // 2. Kategori & Unit
    const badgeClass = record.kategori === 'Mahasiswa' ? 'badge badge-mahasiswa' : 'badge badge-karyawan';
    const tdCategory = el('td', {}, [
      el('span', { className: badgeClass, text: record.kategori }),
      el('div', { className: 'cell-title', text: record.unit }),
      record.peran ? el('div', { className: 'cell-sub', text: record.peran }) : ''
    ]);

    // 3. Kontak
    const tdContact = el('td', {}, [
      el('div', { text: record.email }),
      el('div', { className: 'cell-sub', text: record.telepon || 'Tidak ada telepon' })
    ]);

    // 4. Status (quick PATCH select)
    const statusSelect = el('select', {
      className: `status-select-inline status-${record.status}`,
      attrs: { 'aria-label': `Ubah status untuk ${record.nama}` }
    });
    for (const statusOption of ALLOWED_STATUSES) {
      const opt = el('option', {
        text: statusOption,
        attrs: { value: statusOption }
      });
      if (statusOption === record.status) {
        opt.selected = true;
      }
      statusSelect.append(opt);
    }
    statusSelect.addEventListener('change', () => {
      handlers.onStatusChange(record.id, statusSelect.value, statusSelect);
    });
    const tdStatus = el('td', {}, [statusSelect]);

    // 5. Atribut Bebas
    const customEntries = Object.entries(record.customFields ?? {});
    const tagsWrap = el('div', { className: 'custom-tags' });
    if (customEntries.length === 0) {
      tagsWrap.append(el('span', { className: 'cell-sub', text: '-' }));
    } else {
      for (const [k, v] of customEntries) {
        tagsWrap.append(
          el('span', { className: 'custom-tag' }, [
            el('strong', { text: `${k}:` }),
            ` ${v}`
          ])
        );
      }
    }
    const tdCustom = el('td', {}, [tagsWrap]);

    // 6. Aksi
    const btnDetail = el('button', {
      className: 'btn btn-sm btn-ghost',
      text: 'Detail',
      attrs: { type: 'button' }
    });
    btnDetail.addEventListener('click', () => handlers.onView(record.id));

    const btnEdit = el('button', {
      className: 'btn btn-sm btn-secondary',
      text: 'Edit',
      attrs: { type: 'button' }
    });
    btnEdit.addEventListener('click', () => handlers.onEdit(record));

    const btnDelete = el('button', {
      className: 'btn btn-sm btn-danger',
      text: 'Hapus',
      attrs: { type: 'button' }
    });
    btnDelete.addEventListener('click', () => handlers.onDelete(record));

    const tdActions = el('td', { className: 'col-actions' }, [
      el('div', { className: 'row-actions' }, [btnDetail, btnEdit, btnDelete])
    ]);

    tr.append(tdIdentity, tdCategory, tdContact, tdStatus, tdCustom, tdActions);
    tbody.append(tr);
  }
}

/**
 * Adds or updates a live entry inside the Async API Monitor panel.
 * @param {Array<object>} logs
 */
export function renderApiLogs(logs) {
  const container = document.getElementById('api-log-list');
  container.replaceChildren();

  if (logs.length === 0) {
    container.append(el('div', { className: 'api-log-empty', text: 'Belum ada aktivitas API.' }));
    return;
  }

  for (const log of logs) {
    const statusClass =
      log.phase === 'success'
        ? 'ok'
        : log.phase === 'aborted'
          ? 'aborted'
          : log.phase === 'error'
            ? 'err'
            : 'pending';

    const durationLabel = log.durationMs !== null ? ` (${log.durationMs} ms)` : '';
    const item = el('div', { className: 'api-log-item' }, [
      el('div', { className: 'api-log-top' }, [
        el('span', { className: `http-badge http-${log.method}`, text: log.method }),
        el('span', { className: `log-status ${statusClass}`, text: `${log.statusText}${durationLabel}` })
      ]),
      el('div', { className: 'api-log-url', text: log.url }),
      el('pre', { className: 'api-log-preview', text: log.preview })
    ]);
    container.append(item);
  }
}

/**
 * Renders a record's details inside the Detail modal.
 * @param {object} record
 */
export function renderDetailModalBody(record) {
  const container = document.getElementById('detail-modal-body');
  container.replaceChildren();

  const rows = [
    ['ID API', record.id],
    ['Nama Lengkap', record.nama],
    ['NIM / NIP', record.nomorInduk],
    ['Kategori', record.kategori],
    ['Jurusan / Divisi', record.unit],
    ['Semester / Jabatan', record.peran || '-'],
    ['Email', record.email],
    ['No. Telepon', record.telepon || '-'],
    ['Status', record.status],
    ['Tahun Masuk', String(record.tahunMasuk ?? '-')],
    ['Catatan', record.catatan || '-'],
    ['Dibuat', record.createdAt ? new Date(record.createdAt).toLocaleString('id-ID') : '-'],
    ['Diperbarui', record.updatedAt ? new Date(record.updatedAt).toLocaleString('id-ID') : '-']
  ];

  const customEntries = Object.entries(record.customFields ?? {});
  if (customEntries.length > 0) {
    rows.push([
      'Atribut Bebas',
      customEntries.map(([k, v]) => `${k}: ${v}`).join(' | ')
    ]);
  }

  const grid = el('div', { className: 'detail-grid' });
  for (const [key, val] of rows) {
    grid.append(
      el('div', { className: 'detail-key', text: key }),
      el('div', { className: 'detail-val', text: String(val) })
    );
  }
  container.append(grid);
}

/**
 * Displays validation error messages beside matching form inputs.
 * @param {Record<string, string>} [errors]
 */
export function showFormErrors(errors = {}) {
  const form = document.getElementById('record-form');
  form.querySelectorAll('.form-field').forEach((field) => field.classList.remove('has-error'));
  form.querySelectorAll('.field-error').forEach((msg) => {
    msg.textContent = '';
  });

  for (const [fieldName, message] of Object.entries(errors)) {
    const errEl = form.querySelector(`[data-error-for="${fieldName}"]`);
    if (errEl) {
      errEl.textContent = message;
      errEl.closest('.form-field')?.classList.add('has-error');
    }
  }
}

/**
 * Creates a single custom key-value row in the form builder.
 * @param {string} [key]
 * @param {string} [value]
 */
export function addCustomFieldRow(key = '', value = '') {
  const list = document.getElementById('custom-fields-list');
  if (list.children.length >= 10) {
    showToast('Maksimal 10 atribut tambahan per data.', 'info');
    return;
  }

  const keyInput = el('input', {
    attrs: {
      type: 'text',
      placeholder: 'Nama atribut (misal: IPK / Lokasi)',
      maxlength: '40',
      'data-custom-key': 'true'
    }
  });
  keyInput.value = key;

  const valInput = el('input', {
    attrs: {
      type: 'text',
      placeholder: 'Nilai (misal: 3.90 / Jakarta)',
      maxlength: '120',
      'data-custom-value': 'true'
    }
  });
  valInput.value = value;

  const removeBtn = el('button', {
    className: 'btn btn-sm btn-ghost',
    text: 'Hapus',
    attrs: { type: 'button' }
  });

  const row = el('div', { className: 'custom-field-row' }, [keyInput, valInput, removeBtn]);
  removeBtn.addEventListener('click', () => row.remove());
  list.append(row);
}

/**
 * Reads all non-empty custom field pairs from the form modal.
 * @returns {Record<string, string>}
 */
export function collectCustomFields() {
  const result = {};
  document.querySelectorAll('#custom-fields-list .custom-field-row').forEach((row) => {
    const key = row.querySelector('[data-custom-key]')?.value.trim() ?? '';
    const val = row.querySelector('[data-custom-value]')?.value.trim() ?? '';
    if (key && val) {
      result[key] = val;
    }
  });
  return result;
}

/**
 * Displays a temporary toast notification.
 * @param {string} message
 * @param {'success' | 'error' | 'info'} [type]
 */
export function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = el('div', { className: `toast toast-${type}`, text: message });
  container.append(toast);
  setTimeout(() => {
    toast.remove();
  }, 3600);
}
