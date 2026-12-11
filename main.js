// main.js — start aplikasi (harus dimuat PALING AKHIR, setelah semua modul)

initDB()
  .then(() => {
    loadLocalHistory();
    updateConnectionStatus();
    updateAuthStatus();
    updateQueueBadge();
    updateAutoSyncIndicator('menunggu');

    document.getElementById('tanggal').value = today;
    document.getElementById('tanggalQc').value = today;
    document.getElementById('waktu').value = nowHHMM();
    document.getElementById('tanggalAk').value = today;
    renderBatchTab();

    const todayDate = new Date();
    const lastMonth = new Date();
    lastMonth.setDate(todayDate.getDate() - 30);

    const fmt = (d) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    document.getElementById('trendFromDate').value = fmt(lastMonth);
    document.getElementById('trendToDate').value = fmt(todayDate);

    if (scriptUrl) {
      localStorage.setItem('bee_script_url', scriptUrl);

      if (isAuthenticated && navigator.onLine) {
        if (!sessionStorage.getItem('bee_auto_connect_toast_shown')) {
          sessionStorage.setItem('bee_auto_connect_toast_shown', 'true');
          showToast('Tersambung Otomatis ✓', 'Google Sheets siap digunakan.', 'success', 3000);
        }
        setTimeout(() => autoSync(), 2000);
      }
    }

    checkVersion(true);
    startVersionCheckInterval();
    draftInit().then(draftRestoreAll);
  })
  .catch(err => console.error('DB init failed:', err));
