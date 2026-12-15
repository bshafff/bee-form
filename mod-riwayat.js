// mod-riwayat.js — hapus terakhir, riwayat, edit & hapus riwayat

// ============================================
// DELETE TERAKHIR
// ============================================

async function deleteDataKunjungan() {
  if (!confirm('Hapus data terakhir dari sheet Kunjungan? Tidak bisa dibatalkan.')) return;
  if (!isAuthenticated || !scriptUrl) {
    showToast('Belum Tersambung', 'Klik tombol "Sambungkan" dulu.', 'error');
    return;
  }
  showLoadingOverlay('Menghapus data...');
  try {
    const res = await fetch(scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ method: 'delete', sheet: 'kunjungan' })
    });
    const result = await res.json();
    hideLoadingOverlay();
    if (result.status !== 'success') throw new Error(result.message || 'Data tidak ditemukan.');
    showToast('Data Dihapus! 🗑️', 'Baris terakhir sheet Kunjungan dihapus.', 'success');
    await fetchAllDataFromSheet();
  } catch (error) {
    hideLoadingOverlay();
    console.error(error);
    showToast('Gagal Hapus', error.message || 'Periksa koneksi internet.', 'error');
  }
}

async function deleteDataQc() {
  if (!confirm('Hapus data terakhir dari sheet QC? Tidak bisa dibatalkan.')) return;
  if (!isAuthenticated || !scriptUrl) {
    showToast('Belum Tersambung', 'Klik tombol "Sambungkan" dulu.', 'error');
    return;
  }
  showLoadingOverlay('Menghapus data...');
  try {
    const res = await fetch(scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ method: 'delete', sheet: 'qc' })
    });
    const result = await res.json();
    hideLoadingOverlay();
    if (result.status !== 'success') throw new Error(result.message || 'Data tidak ditemukan.');
    showToast('Data Dihapus! 🗑️', 'Baris terakhir sheet QC dihapus.', 'success');
    await fetchAllDataFromSheet();
  } catch (error) {
    hideLoadingOverlay();
    console.error(error);
    showToast('Gagal Hapus', error.message || 'Periksa koneksi internet.', 'error');
  }
}

// ============================================
// RIWAYAT
// ============================================

function renderHistory() {
  const type = document.getElementById('historyType').value;
  const data = localHistory[type] || [];
  const tbody = document.getElementById('historyBody');
  document.getElementById('histCol4').textContent = (type === 'qc') ? 'Kondisi' : 'Suhu';
  document.getElementById('histCol5').textContent = (type === 'qc') ? 'Batch' : 'Cuaca';

  if (data.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="history-empty">Belum ada data riwayat</td></tr>`;
    return;
  }

  const sorted = [...data].sort((a, b) => {
    const da = (a.tanggal || '') + (a.waktu || '');
    const db2 = (b.tanggal || '') + (b.waktu || '');
    return db2.localeCompare(da);
  });

  tbody.innerHTML = sorted.map(item => {
    const synced = item._syncedToSheet;
    const badge = synced
      ? `<span style="color:#2e7d32;font-size:9px;font-weight:700;">● SHEET</span>`
      : `<span style="color:#e65100;font-size:9px;font-weight:700;">● LOCAL</span>`;

    const suhuNorm = (type === 'kunjungan') ? normalizeSuhu(item.suhu) : '';
    const suhuVal = suhuNorm !== '' ? suhuNorm + '°C' : '-';

    return `
      <tr>
        <td>${item.tanggal || '-'}<br>${badge}</td>
        <td>${item.waktu || '-'}</td>
        <td>${item.gh || '-'}</td>
        <td>${type === 'qc' ? qcSummaryText(item) : suhuVal}</td>
        <td>${type === 'qc' ? qcBatchText(item) : (item.cuaca || '-')}</td>
        <td style="text-align:center;white-space:nowrap;">
          <button class="history-btn history-btn-edit"
            onclick="editHistory('${type}','${item._localId}')">✏️</button>
          <button class="history-btn history-btn-delete"
            onclick="deleteHistoryItem('${type}','${item._localId}')">🗑️</button>
        </td>
      </tr>
    `;
  }).join('');
}

// ============================================
// EDIT HISTORY
// ============================================

function editHistory(type, localId) {
  const data = (localHistory[type] || []).find(d => d._localId === localId);
  if (!data) return;

  currentEditId = localId;
  currentEditType = type;
  editOriginalKey = { tanggal: data.tanggal || '', waktu: (data._waktuRaw !== undefined ? data._waktuRaw : data.waktu) || '', gh: data.gh || '' };

  if (type === 'kunjungan') {
    activateTab('tab-kunjungan');
    document.getElementById('tanggal').value = data.tanggal || getLocalDate();
    document.getElementById('waktu').value = data.waktu || '';
    document.getElementById('gh').value = data.gh || '';
    updateBayRows(data.gh || '');   
    document.getElementById('suhu').value = normalizeSuhu(data.suhu);
    document.getElementById('cuaca').value = data.cuaca || '';
    editExtra = { cid: data.cid || '', waktu_selesai: data.waktu_selesai || '' };
    
    const rw = String(data.rows || '').split(',');
    for (let i = 1; i <= BAY_MAX; i++) document.getElementById('row-bay' + i).value = (rw[i - 1] || '').trim();

    const kj = String(data.kejadian || '');
    document.querySelectorAll('#kejadianBox input').forEach(x => { x.checked = kj.includes(x.value); });

    for (let i = 1; i <= BAY_MAX; i++) {
      bays[`bay${i}`] = bayNum(data[`bay${i}`]);
      updateBayDisplay(`bay${i}`);
    }

    document.getElementById('editIndicatorKunjungan').classList.add('show');
    document.getElementById('submitBtnKunjungan').textContent = 'Update Data';
  } else {
    activateTab('tab-qc');
    document.getElementById('tanggalQc').value = data.tanggal || getLocalDate();
    document.getElementById('waktuQc').value = data.waktu || '';
    document.getElementById('ghQc').value = data.gh || '';
    document.getElementById('asalQc').value = data.asal || '';
    document.getElementById('batchQc').value = data.no_batch || '';
    document.getElementById('catatanQc').value = data.catatan || '';
    renderQcKotak(data.gh || '', data);

    document.getElementById('editIndicatorQc').classList.add('show');
    document.getElementById('submitBtnQc').textContent = 'Update Data';
  }

  showToast('Mode Edit ✏️', 'Ubah data lalu klik Update.', 'info', 2500);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  draftSchedule(type === 'kunjungan' ? 'kunjungan' : 'qc', true, 100);
}

function activateTab(tabName) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
  const btn = document.querySelector(`[data-tab="${tabName}"]`);
  const content = document.getElementById(tabName);
  if (btn) btn.classList.add('active');
  if (content) content.classList.add('active');
  if (tabName === 'tab-trend') renderTrendDashboard();
  if (tabName === 'tab-polinasi') renderPolinasiTab();
  if (tabName === 'tab-batch') renderBatchTab();
  if (tabName.startsWith('tab-cek')) renderCekTab();
}

// ============================================
// DELETE HISTORY
// ============================================

async function deleteHistoryItem(type, localId) {
  const data = (localHistory[type] || []).find(d => d._localId === localId);
  if (!data) return;

  if (!confirm(`Hapus data tanggal ${data.tanggal} ${data.waktu || ''} (${data.gh})?`)) return;

  if (!isAuthenticated || !scriptUrl || !navigator.onLine) {
    deleteLocalHistory(type, localId);
    renderHistory();
    showToast('Data Dihapus 🗑️', 'Data dihapus dari riwayat lokal.', 'success', 3000);
    return;
  }

  showLoadingOverlay('Menghapus data dari Google Sheet...');

  try {
    const res = await fetch(scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        action: 'delete-row',
        sheet: type,
        tanggal: data.tanggal,
        waktu: (data._waktuRaw !== undefined ? data._waktuRaw : data.waktu),
        gh: data.gh
      })
    });

    const result = await res.json();

    if (result.status === 'success' && result.deleted === true) {
      deleteLocalHistory(type, localId);
      renderHistory();
      hideLoadingOverlay();
      showToast('Data Dihapus 🗑️', `Data ${data.tanggal} berhasil dihapus.`, 'success', 4000);
      return;
    }

    if (result.status === 'not_found') {
      deleteLocalHistory(type, localId);
      renderHistory();
      hideLoadingOverlay();
      showToast('Data Tidak Ditemukan', 'Sudah tidak ada di Sheet.', 'info', 4000);
      return;
    }

    throw new Error(result.message || 'Google Sheet gagal menghapus data.');
  } catch (error) {
    hideLoadingOverlay();
    console.error('Delete sync error:', error);
    showToast('Gagal Hapus dari Sheet', 'Coba lagi.', 'error', 5000);
  }
}
