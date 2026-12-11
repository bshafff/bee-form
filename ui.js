// ui.js — kerangka tampilan: sheet Pengaturan & "Lainnya", navigasi bawah, titik status sinkron.
// Hanya mengurus tampilan. Tidak mengubah logika simpan/sinkron di core.js.

(function () {
  const $ = id => document.getElementById(id);

  // ---------- Bottom sheet ----------
  function openSheet(id) {
    const s = $(id);
    if (!s) return;
    s.classList.add('show');
    s.setAttribute('aria-hidden', 'false');
  }
  function closeSheets() {
    document.querySelectorAll('.sheet.show').forEach(s => {
      s.classList.remove('show');
      s.setAttribute('aria-hidden', 'true');
    });
  }

  $('menuBtn').addEventListener('click', () => openSheet('settings-sheet'));
  $('moreBtn').addEventListener('click', () => openSheet('more-sheet'));
  document.querySelectorAll('[data-close-sheet]').forEach(el => el.addEventListener('click', closeSheets));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheets(); });

  // Menu "Lainnya": buka tab lewat activateTab (mod-riwayat.js)
  document.querySelectorAll('[data-go]').forEach(el => {
    el.addEventListener('click', () => {
      closeSheets();
      activateTab(el.dataset.go);
    });
  });

  // ---------- Sorot menu bawah + gulir ke atas saat pindah tab ----------
  const MAIN_TABS = ['tab-kunjungan', 'tab-qc', 'tab-cek', 'tab-riwayat'];
  let lastTab = null;

  function syncNav() {
    const active = document.querySelector('.tab-content.active');
    if (!active) return;
    const isMain = MAIN_TABS.includes(active.id);
    $('moreBtn').classList.toggle('active', !isMain);
    if (!isMain) document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    if (active.id !== lastTab) {
      if (lastTab !== null) window.scrollTo({ top: 0 });
      lastTab = active.id;
    }
  }
  const tabObserver = new MutationObserver(syncNav);
  document.querySelectorAll('.tab-content').forEach(t => tabObserver.observe(t, { attributes: true, attributeFilter: ['class'] }));
  syncNav();

  // ---------- Titik status sinkron di header + penanda update ----------
  function refreshStatus() {
    const online = !$('connectionStatus').classList.contains('offline');
    const authed = $('authStatus').classList.contains('ok');
    const syncing = /berjalan/.test($('autoSyncStatus').textContent);
    let cls = '', label = 'Belum tersambung ke Google Sheets';
    if (!online) { cls = 'error'; label = 'Offline — data disimpan lokal'; }
    else if (syncing) { cls = 'syncing'; label = 'Sedang sinkron'; }
    else if (authed) { cls = 'ok'; label = 'Tersambung ke Google Sheets'; }
    const dot = $('sync-status');
    dot.className = 'auth-status' + (cls ? ' ' + cls : '');
    dot.setAttribute('aria-label', label);
    dot.title = label;
  }
  // Banner "Update tersedia": muncul otomatis saat core.js menandai ada versi baru.
  // Kalau ditutup, tidak muncul lagi untuk versi itu sampai aplikasi dibuka ulang (titik merah di menu tetap ada).
  const CLOSED_KEY = 'bee_update_banner_closed';
  function refreshUpdate() {
    const available = $('updateBtn').classList.contains('available');
    $('menuBtn').classList.toggle('has-update', available);
    if (!available) { hideBanner('update'); return; }
    const ver = (typeof currentRemoteVersion !== 'undefined' && currentRemoteVersion && currentRemoteVersion.version) || '';
    let closed = '';
    try { closed = sessionStorage.getItem(CLOSED_KEY) || ''; } catch (e) { }
    if (closed === ver || document.getElementById('banner-update')) return;
    showBanner({
      id: 'update',
      icon: '🆕',
      title: 'Update tersedia',
      message: (ver ? 'Versi ' + ver + ' siap dipakai. ' : '') + 'Ketuk Perbarui untuk memasangnya.',
      action: 'Perbarui',
      onAction: () => { hideBanner('update'); manualUpdate(); },
      onClose: () => { try { sessionStorage.setItem(CLOSED_KEY, ver); } catch (e) { } }
    });
  }
  const opts = { attributes: true, childList: true, subtree: true, characterData: true };
  ['connectionStatus', 'autoSyncStatus', 'authStatus'].forEach(id => new MutationObserver(refreshStatus).observe($(id), opts));
  new MutationObserver(refreshUpdate).observe($('updateBtn'), { attributes: true, attributeFilter: ['class'] });
  refreshStatus();
  refreshUpdate();
})();
