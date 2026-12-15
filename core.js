// core.js — konfigurasi, state, helper, sinkron/antrean, versi, navigasi tab

// ============================================
// 🔧 KONFIGURASI AUTO-CONNECT
// ============================================
const DEFAULT_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwDYeLaxlS0rp-_U7CuGFxCOpkzUC5vRsTTTQbHB5l90Pp5of_dpVFFTneo9bxT7_3v/exec';

// ============================================
// STATE
// ============================================

let db;
const dbName = 'BeeFormDB';
const storeName = 'formQueue';

let localHistory = {
  kunjungan: [],
  qc: [],
  akhir: [],
  cek: [],
  flowering: []
};

let currentEditId = null;
let editExtra = {}; 
let currentEditType = null;
let editOriginalKey = null; 

function normalizeSuhu(val) {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(val)) {
    const d = new Date(val);
    if (!isNaN(d)) {
      const wib = new Date(d.getTime() + 7 * 3600 * 1000);
      return parseFloat(wib.getUTCDate() + '.' + (wib.getUTCMonth() + 1));
    }
    return '';
  }
  const n = parseFloat(String(val).replace(',', '.'));
  return isNaN(n) ? '' : n;
}

const WAKTU_SHIFT_LEGACY_MIN = 7 * 60 + 7;
let serverWaktuShiftMin = WAKTU_SHIFT_LEGACY_MIN;

function pad2(n) { return String(n).padStart(2, '0'); }
function nowHHMM() { const d = new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }

function fixSheetWaktu(val) {
  if (val === undefined || val === null || val === '') return '';
  const str = String(val).trim();

  if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
    const d = new Date(str);
    if (isNaN(d)) return '';
    const yr = d.getUTCFullYear();
    const shiftMs = yr < 1901
      ? (7 * 3600 + 7 * 60 + 12) * 1000 
      : 7 * 3600 * 1000;                  
    const w = new Date(d.getTime() + shiftMs);
    return pad2(w.getUTCHours()) + ':' + pad2(w.getUTCMinutes());
  }

  const m = str.match(/^(\d{1,2}):(\d{2})/);
  if (m) {
    return pad2(parseInt(m[1], 10)) + ':' + m[2];
  }
  
  return str;
}

function mapSheetRow(d) {
  const rawWaktu = d.waktu;
  return {
    ...d,
    waktu: fixSheetWaktu(rawWaktu),
    _waktuRaw: rawWaktu,
    _localId: 'sheet_' + (d._sheetRow || ((d.tanggal || '') + '_' + (rawWaktu || '') + '_' + (d.gh || ''))),
    _syncedToSheet: true
  };
}

let scriptUrl = DEFAULT_SCRIPT_URL;
localStorage.setItem('bee_script_url', DEFAULT_SCRIPT_URL);
let isAuthenticated = (localStorage.getItem('bee_auth') === 'false') ? false : true;

const AUTO_SYNC_INTERVAL_MS = 3 * 60 * 1000; 
let autoSyncTimer = null;
let isSyncing = false;

const APP_VERSION_KEY = 'pwa_app_version_v1';
let currentRemoteVersion = null;

function getLocalDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
}

const today = getLocalDate();

function showToast(title, message, type = 'success', duration = 3500) {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;

  let icon = '✓';
  if (type === 'error') icon = '✕';
  if (type === 'info') icon = 'ℹ';
  if (type === 'loading') icon = '⏳';
  if (type === 'update') icon = '🆕';

  toast.innerHTML = `
    <div class="toast-icon">${icon}</div>
    <div class="toast-body">
      <div class="toast-title">${title}</div>
      ${message ? `<div class="toast-message">${message}</div>` : ''}
    </div>
  `;

  container.appendChild(toast);

  if (duration > 0) {
    setTimeout(() => toast.remove(), duration);
  }

  return toast;
}

// Banner melayang di atas halaman (update tersedia, pasang aplikasi) — selalu ada tombol tutup (✕).
// opts: { id, icon, title, message, action, onAction, onClose }
function showBanner(opts) {
  let stack = document.getElementById('bannerStack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'bannerStack';
    stack.className = 'banner-stack';
    document.body.appendChild(stack);
  }
  hideBanner(opts.id);

  const el = document.createElement('div');
  el.className = 'banner';
  el.id = 'banner-' + opts.id;
  el.setAttribute('role', 'status');

  const ico = document.createElement('div');
  ico.className = 'banner-icon';
  ico.textContent = opts.icon || '🔔';

  const body = document.createElement('div');
  body.className = 'banner-body';
  const t = document.createElement('div');
  t.className = 'banner-title';
  t.textContent = opts.title || '';
  body.appendChild(t);
  if (opts.message) {
    const m = document.createElement('div');
    m.className = 'banner-msg';
    m.textContent = opts.message;
    body.appendChild(m);
  }

  el.appendChild(ico);
  el.appendChild(body);

  if (opts.action) {
    const a = document.createElement('button');
    a.type = 'button';
    a.className = 'banner-action';
    a.textContent = opts.action;
    a.addEventListener('click', () => { if (opts.onAction) opts.onAction(); });
    el.appendChild(a);
  }

  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'banner-close';
  x.setAttribute('aria-label', 'Tutup');
  x.textContent = '✕';
  x.addEventListener('click', () => { hideBanner(opts.id); if (opts.onClose) opts.onClose(); });
  el.appendChild(x);

  stack.appendChild(el);
}

function hideBanner(id) {
  const el = document.getElementById('banner-' + id);
  if (el) el.remove();
}

function showLoadingOverlay(text = 'Memproses...') {
  document.getElementById('loadingText').textContent = text;
  document.getElementById('loadingOverlay').classList.add('show');
}

function hideLoadingOverlay() {
  document.getElementById('loadingOverlay').classList.remove('show');
}

async function checkVersion(silent) {
  try {
    const res = await fetch('./version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) return 'error';
    const remote = await res.json();
    currentRemoteVersion = remote;
    const localVer = localStorage.getItem(APP_VERSION_KEY);

    const labelEl = document.getElementById('app-version-label');
    if (labelEl) {
      labelEl.textContent = 'v' + (localVer || remote.version || '?') + ' · ' + (remote.released || '');
    }

    if (!localVer) {
      localStorage.setItem(APP_VERSION_KEY, remote.version);
      return 'first';
    }

    if (localVer === remote.version) {
      return 'latest';
    }

    const btn = document.getElementById('updateBtn');
    if (btn) {
      btn.classList.add('available');
      btn.textContent = '🆕 v' + remote.version;
      btn.title = remote.notes || 'Versi baru tersedia';
    }

    if (!silent) {
      showToast('Update Tersedia! 🆕',
        'Versi ' + remote.version + ' siap dipasang. Klik tombol kuning di atas.',
        'update', 6000);
    }

    return remote.version;
  } catch (err) {
    console.warn('[VERSION] Gagal cek version:', err);
    return 'error';
  }
}

// Unduh versi baru dulu; file lama baru diganti kalau unduhan lengkap,
// jadi aplikasi tetap bisa dibuka walau sinyal putus di tengah update.
async function performHardReset(newVersion) {
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      await reg.update();
      const sw = reg.installing || reg.waiting || reg.active;
      const ok = await new Promise(resolve => {
        const ch = new MessageChannel();
        const timer = setTimeout(() => resolve(false), 45000);
        ch.port1.onmessage = e => { clearTimeout(timer); resolve(e.data === true); };
        sw.postMessage({ type: 'REFRESH' }, [ch.port2]);
      });
      if (!ok) throw new Error('unduhan tidak lengkap');
    }
    if (newVersion) localStorage.setItem(APP_VERSION_KEY, newVersion);
    window.location.replace(window.location.pathname);
  } catch (e) {
    showToast('Update belum berhasil', 'Coba lagi saat sinyal stabil. Versi lama tetap bisa dipakai.', 'error', 5000);
    const btn = document.getElementById('updateBtn');
    if (btn) { btn.disabled = false; btn.textContent = '🔄 Update'; }
  }
}

async function manualUpdate() {
  const btn = document.getElementById('updateBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Cek...';
  }

  showToast('🔄 Memeriksa update...', '', 'loading', 2000);

  try {
    const res = await fetch('./version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('version.json tidak ditemukan');
    const remote = await res.json();
    const localVer = localStorage.getItem(APP_VERSION_KEY);

    if (!localVer) {
      localStorage.setItem(APP_VERSION_KEY, remote.version);
      showToast('✓ Versi v' + remote.version + ' tersimpan', '', 'success', 3000);
      if (btn) {
        btn.disabled = false;
        btn.textContent = '🔄 Update';
        btn.classList.remove('available');
      }
      return;
    }

    if (localVer === remote.version) {
      showToast('✓ Sudah versi terbaru', 'v' + localVer, 'success', 3000);
      if (btn) {
        btn.disabled = false;
        btn.textContent = '🔄 Update';
        btn.classList.remove('available');
      }
      return;
    }

    showToast('🆕 Update ke v' + remote.version, 'Memperbarui aplikasi...', 'update', 4000);
    await performHardReset(remote.version);

  } catch (err) {
    console.error(err);
    showToast('Gagal cek update', err.message, 'error', 4000);
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🔄 Update';
    }
  }
}

function startVersionCheckInterval() {
  if (window.__versionCheckInterval) return;
  window.__versionCheckInterval = setInterval(() => {
    checkVersion(true);
  }, 30 * 60 * 1000);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    checkVersion(true);
  }
});

function updateAuthStatus() {
  const status = document.getElementById('authStatus');
  const authBtn = document.getElementById('authBtn');
  const pushBtn = document.getElementById('pushBtn');
  const pullBtn = document.getElementById('pullBtn');

  if (isAuthenticated && scriptUrl) {
    status.innerHTML = '✓ Tersambung otomatis ke Google Sheets';
    status.className = 'auth-status-text ok';

    authBtn.textContent = '✓ Tersambung';
    authBtn.className = 'hdr-btn hdr-btn-logout';
    authBtn.title = 'Klik untuk memutuskan koneksi';

    pushBtn.style.display = 'inline-flex';
    pullBtn.style.display = 'inline-flex';
    updateQueueBadge();
    updateAutoSyncIndicator('aktif');
    startAutoSync();
  } else {
    status.innerHTML = '⚠️ Koneksi terputus — klik tombol di atas untuk menyambungkan';
    status.className = 'auth-status-text';

    authBtn.textContent = '☁️ Sambungkan';
    authBtn.className = 'hdr-btn hdr-btn-connect';
    authBtn.title = 'Klik untuk menyambungkan kembali';

    pushBtn.style.display = 'none';
    pullBtn.style.display = 'none';
    updateAutoSyncIndicator('nonaktif');
    stopAutoSync();
  }
}

function handleAuthClick() {
  if (isAuthenticated) {
    if (!confirm('Putuskan koneksi ke Google Sheets?\n\nData baru akan disimpan lokal sampai Anda menyambung kembali.')) {
      return;
    }

    isAuthenticated = false;
    localStorage.setItem('bee_auth', 'false');
    updateAuthStatus();
    showToast('Koneksi Diputus', 'Aplikasi kembali ke mode lokal.', 'info');
    return;
  }

  if (!scriptUrl) {
    showToast('URL Belum Disetel', 'Hubungi admin untuk setup aplikasi.', 'error', 5000);
    return;
  }

  isAuthenticated = true;
  localStorage.setItem('bee_auth', 'true');

  updateAuthStatus();
  showToast('Tersambung! ✓', 'Berhasil connect. Auto-sync aktif.', 'success');

  setTimeout(() => autoSync(), 500);
}

function initDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => { db = request.result; resolve(db); };
    request.onupgradeneeded = (e) => {
      const database = e.target.result;
      if (!database.objectStoreNames.contains(storeName)) {
        database.createObjectStore(storeName, { keyPath: 'id', autoIncrement: true });
      }
    };
  });
}

async function saveToQueue(data, type) {
  try {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).add({
      data, type,
      timestamp: new Date().toISOString(),
      synced: false
    });
    updateQueueBadge();
  } catch (e) { console.error('Queue error:', e); }
}

async function getQueuedData() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}

async function deleteFromQueue(id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).delete(id);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => { resolve(); updateQueueBadge(); };
  });
}

async function updateQueueBadge() {
  try {
    const queued = await getQueuedData();
    const badge = document.getElementById('queueBadge');
    if (!badge) return;
    if (queued.length > 0) {
      badge.textContent = queued.length;
      badge.style.display = 'inline-block';
    } else {
      badge.style.display = 'none';
    }
  } catch (e) { console.error(e); }
}

async function syncQueuedData() {
  if (!isAuthenticated || !scriptUrl) {
    showToast('Belum Tersambung', 'Klik tombol "Sambungkan" dulu ya.', 'error');
    return;
  }

  const queued = await getQueuedData();
  if (queued.length === 0) {
    showToast('Tidak Ada Data', 'Semua data sudah tersinkron.', 'info');
    return;
  }

  if (!confirm(`Sinkronkan ${queued.length} data ke Google Sheets sekarang?`)) return;

  showLoadingOverlay(`Mengirim ${queued.length} data...`);

  let synced = 0, failed = 0;

  for (const item of queued) {
    try {
      if (item.type === 'cek' && (await ensureServerVersion()) < 5) throw new Error('Apps Script belum v5');
      if (item.type === 'flo' && !(await ensureApi(FLO_MIN_API))) throw new Error('Apps Script belum v9');
      if (mediaNeedsNewApi(item.data) && !(await mediaApiOk())) throw new Error(MEDIA_API_ERR);
      const res = await fetch(scriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(item.data)
      });
      const result = await res.json();
      if (result.status === 'error') throw new Error(result.message || 'Gagal');
      await deleteFromQueue(item.id);
      if (item.type === 'flo') floAfterQueueSent(item.data);
      synced++;
    } catch (e) {
      console.error('Sync error:', e);
      failed++;
    }
  }

  hideLoadingOverlay();
  updateQueueBadge();

  if (failed === 0) {
    showToast('Sinkron Berhasil! 🎉', `${synced} data terkirim.`, 'success', 4000);
    fetchAllDataFromSheet(); 
  } else {
    showToast('Sinkron Sebagian', `${synced} berhasil, ${failed} gagal.`, 'error', 5000);
    if (synced > 0) fetchAllDataFromSheet(); 
  }
}

function loadLocalHistory() {
  const saved = localStorage.getItem('bee_local_history');
  if (saved) {
    try { localHistory = JSON.parse(saved); } catch (e) { console.error(e); }
  }
  if (!localHistory.kunjungan) localHistory.kunjungan = [];
  if (!localHistory.qc) localHistory.qc = [];
  if (!localHistory.akhir) localHistory.akhir = [];
  if (!localHistory.cek) localHistory.cek = [];
  if (!localHistory.flowering) localHistory.flowering = [];
  delete localHistory.mortalitas;

  if (!localStorage.getItem('bee_waktu_fix_v1')) {
    ['kunjungan', 'qc'].forEach(t => {
      localHistory[t] = localHistory[t].filter(
        x => !String(x._localId || '').startsWith('sheet_')
      );
    });
    saveLocalHistory();
    localStorage.setItem('bee_waktu_fix_v1', '1');
  }
}

function saveLocalHistory() {
  localStorage.setItem('bee_local_history', JSON.stringify(localHistory));
}

function generateLocalId() {
  return Date.now() + '_' + Math.random().toString(36).slice(2, 8);
}

function addLocalHistory(type, data, synced = false) {
  if (!localHistory[type]) localHistory[type] = [];
  data._localId = generateLocalId();
  data._syncedToSheet = synced;
  localHistory[type].push(data);
  saveLocalHistory();
}

function updateLocalHistory(type, localId, newData, synced = false) {
  if (!localHistory[type]) return;
  const idx = localHistory[type].findIndex(d => d._localId === localId);
  if (idx !== -1) {
    localHistory[type][idx] = { ...newData, _localId: localId, _syncedToSheet: synced };
    saveLocalHistory();
  }
}

function deleteLocalHistory(type, localId) {
  if (!localHistory[type]) return;
  localHistory[type] = localHistory[type].filter(d => d._localId !== localId);
  saveLocalHistory();
}

function updateConnectionStatus() {
  const online = navigator.onLine;
  const el = document.getElementById('connectionStatus');
  const txt = document.getElementById('statusText');
  if (online) {
    el.classList.remove('offline');
    el.classList.add('online');
    txt.textContent = '🟢 Online';
  } else {
    el.classList.remove('online');
    el.classList.add('offline');
    txt.textContent = '🔴 Offline - Data tersimpan lokal';
  }
}

window.addEventListener('online', () => {
  updateConnectionStatus();
  showToast('Kembali Online', 'Auto-sync berjalan...', 'success', 2500);
  setTimeout(() => autoSync(), 1000);
});

window.addEventListener('offline', () => {
  updateConnectionStatus();
  showToast('Mode Offline', 'Data akan disimpan lokal dulu.', 'info', 3000);
});

function updateAutoSyncIndicator(status) {
  const el = document.getElementById('autoSyncStatus');
  if (!el) return;
  if (status === 'aktif') {
    el.classList.add('active');
    el.innerHTML = '⏱️ Auto-sync: <b>AKTIF</b> (3 menit)';
  } else if (status === 'syncing') {
    el.classList.add('active');
    el.innerHTML = '🔄 Auto-sync: <b>berjalan...</b>';
  } else if (status === 'nonaktif') {
    el.classList.remove('active');
    el.innerHTML = '⏱️ Auto-sync: <b>nonaktif</b>';
  } else {
    el.classList.remove('active');
    el.innerHTML = '⏱️ Auto-sync: menunggu';
  }
}

function startAutoSync() {
  if (autoSyncTimer) clearInterval(autoSyncTimer);
  autoSyncTimer = setInterval(autoSync, AUTO_SYNC_INTERVAL_MS);
}

function stopAutoSync() {
  if (autoSyncTimer) {
    clearInterval(autoSyncTimer);
    autoSyncTimer = null;
  }
}

async function autoSync() {
  if (isSyncing) return;
  if (!isAuthenticated || !scriptUrl) return;
  if (!navigator.onLine) return;

  isSyncing = true;
  updateAutoSyncIndicator('syncing');

  try {
    const queued = await getQueuedData();
    let pushedCount = 0;

    for (const item of queued) {
      try {
        if (item.type === 'cek' && (await ensureServerVersion()) < 5) continue; // Apps Script lama: jangan kirim, nanti salah masuk sheet
        if (item.type === 'flo' && !(await ensureApi(FLO_MIN_API))) continue;    // Apps Script < v9: jangan kirim (bisa salah masuk sheet kunjungan)
        const res = await fetch(scriptUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify(item.data)
        });
        const result = await res.json();
        if (result.status !== 'error') {
          await deleteFromQueue(item.id);
          if (item.type === 'flo') floAfterQueueSent(item.data);
          pushedCount++;
        }
      } catch (e) { }
    }

    try {
      const res = await fetch(scriptUrl + '?action=list');
      const result = await res.json();

      if (result.status !== 'error') {
        serverWaktuShiftMin = result.timeFix ? 0 : WAKTU_SHIFT_LEGACY_MIN;
        const sheetKunjungan = (result.kunjungan || []).map(mapSheetRow);
        const sheetQc = (result.qc || []).map(mapSheetRow);

        const mergeData = (local, sheet) => {
          const localOnly = (local || []).filter(
            l => !String(l._localId || '').startsWith('sheet_')
          );
          
          const unsyncedLocal = localOnly.filter(loc => {
            const isAlreadyInSheet = sheet.some(sh => 
              sh.tanggal === loc.tanggal && 
              sh.waktu === loc.waktu && 
              sh.gh === loc.gh
            );
            return !isAlreadyInSheet;
          });

          return [...sheet, ...unsyncedLocal];
        };

        localHistory.kunjungan = mergeData(localHistory.kunjungan, sheetKunjungan);
        localHistory.qc = mergeData(localHistory.qc, sheetQc);
        mergeAkhirFromServer(result);
        mergeCekFromServer(result);
        mergeFloFromServer(result);
        saveLocalHistory();
        checkServerVersion(result, false);

        const activeTab = document.querySelector('.tab-content.active');
        if (activeTab && activeTab.id === 'tab-trend') renderTrendDashboard();
        if (activeTab && activeTab.id === 'tab-polinasi') renderPolinasiTab();
        if (activeTab && activeTab.id === 'tab-riwayat') renderHistory();
        if (activeTab && activeTab.id === 'tab-batch') renderBatchTab();
        if (activeTab && activeTab.id.startsWith('tab-cek')) renderCekTab();
      }
    } catch (e) { }

    if (pushedCount > 0) {
      showToast('Auto-Sync ✓', `${pushedCount} data terkirim otomatis.`, 'success', 2500);
    }

    updateAutoSyncIndicator('aktif');
  } catch (e) {
    updateAutoSyncIndicator('aktif');
  } finally {
    isSyncing = false;
  }
}


document.querySelector('.tabs').addEventListener('click', e => {
  const btn = e.target.closest('.tab-btn');
  if (!btn) return;

  const tabName = btn.dataset.tab;
  if (!tabName) return;

  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

  btn.classList.add('active');
  const content = document.getElementById(tabName);
  if (content) content.classList.add('active');

  if (tabName === 'tab-riwayat') renderHistory();
  if (tabName === 'tab-trend') renderTrendDashboard();
  if (tabName === 'tab-polinasi') renderPolinasiTab();
  if (tabName === 'tab-batch') renderBatchTab();
  if (tabName.startsWith('tab-cek')) renderCekTab();
});
