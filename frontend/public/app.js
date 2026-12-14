'use strict';

const state = {
  rooms: [],
  statusFilter: 'all',
  searchQuery: '',
  pendingCancel: null
};

const els = {
  healthStatus: document.getElementById('health-status'),
  healthText: document.getElementById('health-text'),
  form: document.getElementById('reservation-form'),
  checkIn: document.getElementById('check-in'),
  checkOut: document.getElementById('check-out'),
  roomId: document.getElementById('room-id'),
  roomHint: document.getElementById('room-hint'),
  guests: document.getElementById('guests'),
  guestName: document.getElementById('guest-name'),
  guestEmail: document.getElementById('guest-email'),
  guestPhone: document.getElementById('guest-phone'),
  notes: document.getElementById('notes'),
  summaryNights: document.getElementById('summary-nights'),
  summaryTotal: document.getElementById('summary-total'),
  formFeedback: document.getElementById('form-feedback'),
  submitBtn: document.getElementById('submit-btn'),
  refreshBtn: document.getElementById('refresh-btn'),
  filterBtns: Array.from(document.querySelectorAll('.filter-btn')),
  searchInput: document.getElementById('search-input'),
  listState: document.getElementById('list-state'),
  listStateMessage: document.getElementById('list-state-message'),
  listStateAction: document.getElementById('list-state-action'),
  tableWrapper: document.getElementById('table-wrapper'),
  tbody: document.getElementById('reservation-tbody'),
  cancelDialog: document.getElementById('cancel-dialog'),
  dialogMessage: document.getElementById('dialog-message'),
  dialogCloseBtn: document.getElementById('dialog-close-btn'),
  dialogConfirmBtn: document.getElementById('dialog-confirm-btn')
};

const currencyFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0
});

function formatIsoDateLocal(dateObj) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(baseDate, days) {
  const copy = new Date(baseDate.getTime());
  copy.setDate(copy.getDate() + days);
  return copy;
}

function computeNights(checkInStr, checkOutStr) {
  if (!checkInStr || !checkOutStr) return 0;
  const start = new Date(`${checkInStr}T00:00:00Z`);
  const end = new Date(`${checkOutStr}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  const diff = Math.round((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
  return diff > 0 ? diff : 0;
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, options);
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message = payload && payload.error ? payload.error : `Permintaan gagal (${response.status}).`;
    throw new Error(message);
  }

  return payload;
}

function setFormFeedback(type, message) {
  els.formFeedback.hidden = false;
  els.formFeedback.className = `feedback ${type === 'success' ? 'is-success' : 'is-error'}`;
  els.formFeedback.textContent = message;
}

function clearFormFeedback() {
  els.formFeedback.hidden = true;
  els.formFeedback.textContent = '';
}

function showListState(message, actionLabel, actionHandler) {
  els.tableWrapper.hidden = true;
  els.listState.hidden = false;
  els.listStateMessage.textContent = message;

  if (actionLabel && actionHandler) {
    els.listStateAction.hidden = false;
    els.listStateAction.textContent = actionLabel;
    els.listStateAction.onclick = actionHandler;
  } else {
    els.listStateAction.hidden = true;
    els.listStateAction.onclick = null;
  }
}

function updatePriceSummary() {
  const nights = computeNights(els.checkIn.value, els.checkOut.value);
  const selectedId = Number(els.roomId.value);
  const room = state.rooms.find((r) => r.id === selectedId);

  els.summaryNights.textContent = nights > 0 ? `${nights} malam` : 'Tanggal belum valid';

  if (room && nights > 0) {
    els.summaryTotal.textContent = currencyFormatter.format(nights * room.pricePerNight);
    els.guests.max = String(room.maxGuests);
    if (Number(els.guests.value) > room.maxGuests) {
      els.guests.value = String(room.maxGuests);
    }
  } else {
    els.summaryTotal.textContent = '-';
  }
}

function renderRoomOptions() {
  const previousValue = els.roomId.value;
  els.roomId.textContent = '';

  if (state.rooms.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Tidak ada kamar tersedia';
    els.roomId.appendChild(opt);
    els.roomId.disabled = true;
    els.roomHint.textContent = 'Data kamar belum tersedia dari server.';
    return;
  }

  let availableCount = 0;
  for (const room of state.rooms) {
    const opt = document.createElement('option');
    opt.value = String(room.id);
    const isAvailable = room.available !== false;
    if (isAvailable) availableCount += 1;

    const statusLabel = room.available === undefined
      ? ''
      : isAvailable
        ? ' [Tersedia]'
        : ' [Terisi]';

    opt.textContent = `Kamar ${room.roomNumber} (${room.roomType}, maks ${room.maxGuests} tamu) - ${currencyFormatter.format(room.pricePerNight)}/malam${statusLabel}`;
    opt.disabled = room.available === false;
    els.roomId.appendChild(opt);
  }

  els.roomId.disabled = false;
  const stillSelectable = state.rooms.some(
    (r) => String(r.id) === previousValue && r.available !== false
  );
  if (stillSelectable) {
    els.roomId.value = previousValue;
  } else {
    const firstAvailable = state.rooms.find((r) => r.available !== false);
    if (firstAvailable) {
      els.roomId.value = String(firstAvailable.id);
    }
  }

  if (availableCount === 0) {
    els.roomHint.textContent = 'Semua kamar penuh untuk rentang tanggal ini. Pilih tanggal lain.';
  } else {
    els.roomHint.textContent = `${availableCount} dari ${state.rooms.length} kamar tersedia pada tanggal yang dipilih.`;
  }

  updatePriceSummary();
}

async function checkHealth() {
  try {
    const response = await fetch('/api/health', { cache: 'no-store' });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (response.ok && payload && payload.status === 'ok') {
      els.healthStatus.className = 'status-indicator is-ok';
      els.healthText.textContent = 'System status: Healthy';
      return;
    }

    els.healthStatus.className = 'status-indicator is-error';
    if (response.status === 503 && payload && payload.database === 'disconnected') {
      els.healthText.textContent = 'System status: Database down';
      return;
    }

    els.healthText.textContent = 'System status: Backend API down';
    return;
  } catch {
    els.healthStatus.className = 'status-indicator is-error';
    els.healthText.textContent = 'System status: Web server down';
  }
}

async function loadRooms() {
  const checkIn = els.checkIn.value;
  const checkOut = els.checkOut.value;
  const nights = computeNights(checkIn, checkOut);

  let url = '/api/rooms';
  if (nights > 0) {
    const params = new URLSearchParams({ checkIn, checkOut });
    url = `/api/rooms?${params.toString()}`;
  }

  try {
    const data = await fetchJson(url);
    state.rooms = Array.isArray(data.rooms) ? data.rooms : [];
    renderRoomOptions();
  } catch (err) {
    state.rooms = [];
    renderRoomOptions();
    els.roomHint.textContent = err.message;
  }
}

function createCell(label, primaryText, secondaryText) {
  const td = document.createElement('td');
  td.setAttribute('data-label', label);

  const primary = document.createElement('span');
  primary.className = 'cell-primary';
  primary.textContent = primaryText;
  td.appendChild(primary);

  if (secondaryText) {
    const secondary = document.createElement('span');
    secondary.className = 'cell-secondary';
    secondary.textContent = secondaryText;
    td.appendChild(secondary);
  }

  return td;
}

function renderReservations(reservations) {
  els.tbody.textContent = '';

  if (reservations.length === 0) {
    const isFiltered = state.statusFilter !== 'all' || state.searchQuery.trim() !== '';
    if (isFiltered) {
      showListState(
        'Tidak ada reservasi yang cocok dengan filter atau pencarian saat ini.',
        'Reset Filter',
        () => {
          state.statusFilter = 'all';
          state.searchQuery = '';
          els.searchInput.value = '';
          updateFilterButtons();
          loadReservations();
        }
      );
    } else {
      showListState(
        'Belum ada data reservasi. Gunakan formulir di samping untuk membuat reservasi pertama.'
      );
    }
    return;
  }

  for (const item of reservations) {
    const tr = document.createElement('tr');

    tr.appendChild(
      createCell('Kode & Tamu', item.guestName, `${item.bookingCode} | ${item.guestPhoneMasked}`)
    );
    tr.appendChild(
      createCell('Kamar', `Kamar ${item.roomNumber}`, `${item.roomType} (${item.guests} tamu)`)
    );
    tr.appendChild(
      createCell('Tanggal', `${item.checkIn} s.d. ${item.checkOut}`, item.notes ? `Catatan: ${item.notes}` : '')
    );
    tr.appendChild(
      createCell('Total', currencyFormatter.format(item.totalPrice), '')
    );

    const statusTd = document.createElement('td');
    statusTd.setAttribute('data-label', 'Status');
    const statusBadge = document.createElement('span');
    statusBadge.className = `status-tag ${item.status === 'confirmed' ? 'is-confirmed' : 'is-cancelled'}`;
    statusBadge.textContent = item.status === 'confirmed' ? 'Terkonfirmasi' : 'Dibatalkan';
    statusTd.appendChild(statusBadge);
    tr.appendChild(statusTd);

    const actionTd = document.createElement('td');
    actionTd.className = 'cell-actions';
    if (item.status === 'confirmed') {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-danger btn-sm';
      cancelBtn.textContent = 'Batalkan';
      cancelBtn.setAttribute('aria-label', `Batalkan reservasi ${item.bookingCode} atas nama ${item.guestName}`);
      cancelBtn.addEventListener('click', () => openCancelDialog(item));
      actionTd.appendChild(cancelBtn);
    } else {
      const doneText = document.createElement('span');
      doneText.className = 'cell-secondary';
      doneText.textContent = 'Selesai';
      actionTd.appendChild(doneText);
    }
    tr.appendChild(actionTd);

    els.tbody.appendChild(tr);
  }

  els.listState.hidden = true;
  els.tableWrapper.hidden = false;
}

async function loadReservations() {
  showListState('Memuat daftar reservasi...');

  const params = new URLSearchParams();
  if (state.statusFilter !== 'all') {
    params.set('status', state.statusFilter);
  }
  if (state.searchQuery.trim()) {
    params.set('q', state.searchQuery.trim());
  }

  const query = params.toString();
  const url = query ? `/api/reservations?${query}` : '/api/reservations';

  try {
    const data = await fetchJson(url);
    renderReservations(Array.isArray(data.reservations) ? data.reservations : []);
  } catch (err) {
    showListState(`Gagal memuat reservasi: ${err.message}`, 'Coba Lagi', loadReservations);
  }
}

function updateFilterButtons() {
  for (const btn of els.filterBtns) {
    const active = btn.dataset.status === state.statusFilter;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

function openCancelDialog(item) {
  state.pendingCancel = item;
  els.dialogMessage.textContent = `Reservasi ${item.bookingCode} untuk ${item.guestName} (Kamar ${item.roomNumber}, ${item.checkIn} s.d. ${item.checkOut}) akan diubah menjadi dibatalkan.`;
  els.cancelDialog.showModal();
  els.dialogCloseBtn.focus();
}

async function confirmCancellation() {
  if (!state.pendingCancel) return;
  const target = state.pendingCancel;
  els.dialogConfirmBtn.disabled = true;

  try {
    await fetchJson(`/api/reservations/${target.id}/cancel`, { method: 'PATCH' });
    els.cancelDialog.close();
    state.pendingCancel = null;
    await Promise.all([loadReservations(), loadRooms()]);
  } catch (err) {
    setFormFeedback('error', err.message);
    els.cancelDialog.close();
  } finally {
    els.dialogConfirmBtn.disabled = false;
  }
}

async function handleFormSubmit(event) {
  event.preventDefault();
  clearFormFeedback();

  if (computeNights(els.checkIn.value, els.checkOut.value) < 1) {
    setFormFeedback('error', 'Tanggal check-out harus setelah tanggal check-in.');
    els.checkOut.focus();
    return;
  }

  const payload = {
    roomId: Number(els.roomId.value),
    guestName: els.guestName.value.trim(),
    guestEmail: els.guestEmail.value.trim(),
    guestPhone: els.guestPhone.value.trim(),
    guests: Number(els.guests.value),
    checkIn: els.checkIn.value,
    checkOut: els.checkOut.value,
    notes: els.notes.value.trim()
  };

  els.submitBtn.disabled = true;
  els.submitBtn.textContent = 'Menyimpan...';

  try {
    const data = await fetchJson('/api/reservations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const created = data.reservation;
    setFormFeedback(
      'success',
      `Reservasi tersimpan dengan kode ${created.bookingCode} untuk Kamar ${created.roomNumber} (${currencyFormatter.format(created.totalPrice)}).`
    );

    els.guestName.value = '';
    els.guestEmail.value = '';
    els.guestPhone.value = '';
    els.notes.value = '';

    await Promise.all([loadReservations(), loadRooms()]);
  } catch (err) {
    setFormFeedback('error', err.message);
  } finally {
    els.submitBtn.disabled = false;
    els.submitBtn.textContent = 'Simpan Reservasi';
  }
}

function initDates() {
  const today = new Date();
  const tomorrow = addDays(today, 1);
  const todayIso = formatIsoDateLocal(today);
  const tomorrowIso = formatIsoDateLocal(tomorrow);

  els.checkIn.min = todayIso;
  els.checkIn.value = todayIso;
  els.checkOut.min = tomorrowIso;
  els.checkOut.value = tomorrowIso;
}

function bindEvents() {
  els.checkIn.addEventListener('change', () => {
    if (els.checkIn.value) {
      const nextDay = formatIsoDateLocal(addDays(new Date(`${els.checkIn.value}T00:00:00`), 1));
      els.checkOut.min = nextDay;
      if (!els.checkOut.value || els.checkOut.value <= els.checkIn.value) {
        els.checkOut.value = nextDay;
      }
    }
    loadRooms();
  });

  els.checkOut.addEventListener('change', () => {
    loadRooms();
  });

  els.roomId.addEventListener('change', updatePriceSummary);
  els.form.addEventListener('submit', handleFormSubmit);
  els.refreshBtn.addEventListener('click', () => {
    checkHealth();
    loadRooms();
    loadReservations();
  });

  for (const btn of els.filterBtns) {
    btn.addEventListener('click', () => {
      state.statusFilter = btn.dataset.status || 'all';
      updateFilterButtons();
      loadReservations();
    });
  }

  let searchTimer = null;
  els.searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.searchQuery = els.searchInput.value;
      loadReservations();
    }, 220);
  });

  els.dialogCloseBtn.addEventListener('click', () => {
    els.cancelDialog.close();
    state.pendingCancel = null;
  });

  els.dialogConfirmBtn.addEventListener('click', confirmCancellation);
}

async function init() {
  initDates();
  bindEvents();
  await Promise.all([checkHealth(), loadRooms(), loadReservations()]);
}

init();
