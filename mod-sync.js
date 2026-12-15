// mod-sync.js — ambil/sinkron Sheet manual

// ============================================
// FETCH / SYNC SHEET (Manual)
// ============================================

async function fetchAllDataFromSheet() {
  const syncStatus = document.getElementById('syncStatus');
  syncStatus.className = 'status';
  syncStatus.textContent = '';

  if (!isAuthenticated || !scriptUrl) {
    syncStatus.className = 'status error';
    syncStatus.textContent = '❌ Belum tersambung ke Sheets.';
    showToast('Belum Tersambung', 'Klik tombol "Sambungkan" dulu.', 'error');
    return;
  }

  if (!navigator.onLine) {
    syncStatus.className = 'status error';
    syncStatus.textContent = '❌ Offline - tidak dapat sinkronisasi';
    showToast('Offline', 'Tidak bisa sinkron sekarang.', 'error');
    return;
  }

  showLoadingOverlay('Mengambil data dari Sheet...');

  try {
    const res = await fetch(scriptUrl + '?action=list');
    const result = await res.json();
    if (result.status === 'error') throw new Error(result.message || 'Gagal mengambil data.');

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
    checkServerVersion(result, true);

    renderHistory();
    renderBatchTab();
    hideLoadingOverlay();

    syncStatus.className = 'status success';
    syncStatus.textContent = `✓ Berhasil sinkron! ${sheetKunjungan.length} kunjungan, ${sheetQc.length} QC`;

    showToast('Sinkron Berhasil! 🔄',
      `${sheetKunjungan.length} kunjungan, ${sheetQc.length} QC dimuat.`,
      'success', 4000);

    const activeTab = document.querySelector('.tab-content.active');
    if (activeTab && activeTab.id === 'tab-trend') renderTrendDashboard();
    if (activeTab && activeTab.id === 'tab-polinasi') renderPolinasiTab();
    if (activeTab && activeTab.id.startsWith('tab-cek')) renderCekTab();

    setTimeout(() => { syncStatus.className = 'status'; }, 5000);

  } catch (e) {
    console.error('Sync error:', e);
    hideLoadingOverlay();
    syncStatus.className = 'status error';
    syncStatus.textContent = '❌ Gagal sinkronisasi: ' + e.message;
    showToast('Gagal Sinkron', e.message, 'error', 5000);
  }
}
