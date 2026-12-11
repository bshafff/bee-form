// mod-kunjungan.js — form Kunjungan Lebah

// ============================================
// KUNJUNGAN
// ============================================

// Struktur Row Fisik
const GH_BAY_ROWS = {
  'GH 1': {
    1:  [1,2,3,4,5,6,7,8,9],
    2:  [10,11,12,13,14,15,16,17,18],
    3:  [19,20,21,22,23,24,25,26,27],
    4:  [28,29,30,31,32,33,34,35,36],
    5:  [37,38,39,40,41,42,43,44,45],
    6:  [46,47,48,49,50,51,52,53,54],
    7:  [55,56,57,58,59,60,61,62,63],
    8:  [64,65,66,67,68,69,70,71,72],
    9:  [73,74,75,76,77,78,79,80,81],
    10: [82,83,84,85,86,87,88,89]
  },
  'GH 2': {
    1:  [1,2,3,4,5,6,7,8,9],
    2:  [10,11,12,13,14,15,16,17,18],
    3:  [19,20,21,22,23,24,25,26,27],
    4:  [28,29,30,31,32,33,34,35,36],
    5:  [37,38,39,40,41,42,43,44,45],
    6:  [46,47,48,49,50,51,52,53,54],
    7:  [55,56,57,58,59,60,61,62,63],
    8:  [64,65,66,67,68,69,70,71,72],
    9:  [73,74,75,76,77,78,79,80,81],
    10: [82,83,84,85,86,87,88,89,90],
    11: [91,92,93,94,95,96,97,98,99]
  }
};

// Jumlah bay per GH (GH 2 punya 11 bay, GH 1 punya 10)
const BAY_MAX = 11;
const GH_BAY_COUNT = { 'GH 1': 10, 'GH 2': 11 };

// Fungsi render opsi dropdown Row & Label Range
function updateBayRows(gh) {
  const map = GH_BAY_ROWS[gh] || null;
  const cnt = GH_BAY_COUNT[gh] || 10;
  for (let i = 1; i <= BAY_MAX; i++) {
    const itemEl = document.getElementById('bay-item-' + i);
    if (itemEl) itemEl.style.display = i <= cnt ? '' : 'none';
    if (i > cnt) {                       // bay yang tidak ada di GH ini -> kosongkan
      bays['bay' + i] = 0;
      if (document.getElementById('value-bay' + i)) updateBayDisplay('bay' + i);
    }
    const label = document.getElementById('range-bay' + i);
    const sel = document.getElementById('row-bay' + i);
    
    // Set Label
    if (label) {
      if (map && map[i]) {
        const r = map[i];
        const min = Math.min(...r);
        const max = Math.max(...r);
        label.textContent = `(Row ${min}${min !== max ? '-' + max : ''})`;
      } else {
        label.textContent = '';
      }
    }

    // Set Dropdown Options
    if (sel) {
      const prev = sel.value;
      let opts = '<option value="">row</option>';
      if (map && map[i]) {
        opts += map[i].map(n => `<option value="${n}">Row ${n}</option>`).join('');
      }
      sel.innerHTML = opts;
      
      // Kembalikan nilai jika masih ada di opsi baru
      if (prev && map && map[i] && map[i].includes(parseInt(prev))) {
        sel.value = prev;
      }
    }
  }
}

const baysList = document.getElementById('baysList');
const bays = {};

for (let i = 1; i <= BAY_MAX; i++) {
  bays[`bay${i}`] = 0;
  const bayItem = document.createElement('div');
  bayItem.className = 'bay-item';
  bayItem.id = 'bay-item-' + i;
  if (i > 10) bayItem.style.display = 'none';   // Bay 11 hanya muncul untuk GH 2
  bayItem.innerHTML = `
    <span class="bay-label">Bay ${i} <small id="range-bay${i}" style="color:#666;font-weight:normal;font-size:11px;display:block;margin-top:2px;"></small></span>
    <select class="bay-row" id="row-bay${i}" title="Pilih row sampel"><option value="">row</option></select>
    <div class="counter">
      <button type="button" onclick="decrementBay('bay${i}')">−</button>
      <div class="counter-value" id="value-bay${i}">0</div>
      <button type="button" onclick="incrementBay('bay${i}')">+</button>
    </div>
  `;
  baysList.appendChild(bayItem);
}

// Event saat GH diubah
document.getElementById('gh').addEventListener('change', e => {
  updateBayRows(e.target.value);
});

function newCid() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'c' + Date.now() + Math.random().toString(36).slice(2, 8); }
function incrementBay(bayId) { bays[bayId]++; updateBayDisplay(bayId); }
function decrementBay(bayId) { if (bays[bayId] > 0) bays[bayId]--; updateBayDisplay(bayId); }
function updateBayDisplay(bayId) { document.getElementById(`value-${bayId}`).textContent = bays[bayId]; }

document.getElementById('beeForm').addEventListener('submit', async e => {
  e.preventDefault();

  const isEdit = currentEditType === 'kunjungan' && currentEditId;

  const formData = {
    sheet: 'kunjungan',
    action: isEdit ? 'update' : 'submit',
    tanggal: document.getElementById('tanggal').value,
    waktu: document.getElementById('waktu').value,
    gh: document.getElementById('gh').value,
    suhu: document.getElementById('suhu').value,
    cuaca: document.getElementById('cuaca').value,
      rows: Array.from({ length: BAY_MAX }, (_, i) => {
      const v = document.getElementById('row-bay' + (i + 1)).value;
      return v ? `B${i+1}:${v}` : '';
    }).filter(Boolean).join(', '),
    kejadian: [...document.querySelectorAll('#kejadianBox input:checked')].map(x => x.value).join(', '),
    cid: (isEdit && editExtra.cid) ? editExtra.cid : newCid(),
    waktu_selesai: isEdit ? (editExtra.waktu_selesai || '') : nowHHMM(),
    ...bays
  };

  if (isEdit) {
    formData._localId = currentEditId;
    if (editOriginalKey) {
      formData.oldTanggal = editOriginalKey.tanggal;
      formData.oldWaktu = editOriginalKey.waktu;
      formData.oldGh = editOriginalKey.gh;
    }
  }

  if (!isEdit) {
    const mnt = t => { const a = String(t || '0:0').split(':'); return (+a[0]) * 60 + (+a[1] || 0); };
    const dup = (localHistory.kunjungan || []).find(x => x.tanggal === formData.tanggal && x.gh === formData.gh && Math.abs(mnt(x.waktu) - mnt(formData.waktu)) < 45);
    if (dup && !confirm(`Sudah ada data ${formData.gh} jam ${dup.waktu} di tanggal ini. Tetap kirim sebagai sesi baru?`)) return;
    if (getTotalPerItem(formData) === 0 && !confirm('Semua bay bernilai 0. Yakin kirim?')) return;
  }
  const submitBtn = document.getElementById('submitBtnKunjungan');
  submitBtn.disabled = true;
  submitBtn.textContent = isEdit ? 'Mengupdate...' : 'Mengirim...';
  showStatusKunjungan(isEdit ? 'Mengupdate data...' : 'Mengirim data...', 'loading');

  try {
    let isSuccessSync = false; 

    if (isAuthenticated && scriptUrl && navigator.onLine) {
      if (mediaNeedsNewApi(formData) && !(await mediaApiOk())) throw new Error(MEDIA_API_ERR);
      const res = await fetch(scriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(formData)
      });
      const result = await res.json();

      if (result.status === 'error') throw new Error(result.message || 'Gagal');
      if (isEdit && result.status !== 'success') {
        throw new Error('Data tidak ditemukan di Google Sheet.');
      }

      isSuccessSync = true; 

      showStatusKunjungan(isEdit ? '✓ Data berhasil diupdate!' : '✓ Data berhasil dikirim!', 'success');
      showToast(isEdit ? 'Update Berhasil! ✏️' : 'Data Terkirim! ✓',
        isEdit ? 'Perubahan tersimpan di Sheet.' : 'Kunjungan tersimpan di Sheet.',
        'success', 4000);
    } else {
      await saveToQueue(formData, 'kunjungan');
      showStatusKunjungan('📥 Data tersimpan lokal. Auto-sync akan kirim otomatis.', 'info');
      showToast('Tersimpan Lokal 📥', 'Auto-sync akan kirim otomatis.', 'info', 4500);
    }

    if (isEdit) updateLocalHistory('kunjungan', currentEditId, formData, isSuccessSync);
    else addLocalHistory('kunjungan', formData, isSuccessSync);

    currentEditId = null;
    currentEditType = null;

    draftClear('kunjungan');
    resetFormKunjungan();
    renderHistory();
    updateQueueBadge();

  } catch (error) {
    console.error('Error:', error);
    await saveToQueue(formData, 'kunjungan');
    showStatusKunjungan('⚠️ Koneksi gagal - Data tersimpan lokal', 'error');
    showToast('Gagal Kirim ⚠️', 'Tersimpan lokal. Auto-sync akan coba lagi.', 'error', 5000);

    if (isEdit) updateLocalHistory('kunjungan', currentEditId, formData, false);
    else addLocalHistory('kunjungan', formData, false);

    currentEditId = null;
    currentEditType = null;

    draftClear('kunjungan');
    resetFormKunjungan();
    renderHistory();
    updateQueueBadge();
  }
});

function resetFormKunjungan() {
  document.getElementById('beeForm').reset();
  updateBayRows('');   
  Object.keys(bays).forEach(bay => { bays[bay] = 0; updateBayDisplay(bay); });
  document.getElementById('tanggal').value = getLocalDate();
  document.getElementById('waktu').value = nowHHMM();
  editExtra = {};
  hideStatusKunjungan();
  currentEditId = null;
  currentEditType = null;
  document.getElementById('editIndicatorKunjungan').classList.remove('show');
  const btn = document.getElementById('submitBtnKunjungan');
  btn.textContent = 'Kirim';
  btn.disabled = false;
}

function showStatusKunjungan(message, type) {
  const status = document.getElementById('status');
  status.textContent = message;
  status.className = `status ${type}`;
}

function hideStatusKunjungan() {
  document.getElementById('status').className = 'status';
}
