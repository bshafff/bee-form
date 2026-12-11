// mod-qc.js — QC koloni baru datang

// ============================================
// QC KOLONI BARU DATANG
// ============================================

const QC_KOTAK_PER_GH = { 'GH 1': 6, 'GH 2': 6 };
// Kotak yang boleh kosong (GH 2 kadang 5 kotak, kadang 6): tidak dihitung "perlu beli"
const QC_KOTAK_OPSIONAL = { 'GH 2': [6] };
function kotakOpsional(gh, k) { return (QC_KOTAK_OPSIONAL[gh] || []).includes(k); }

// Lokasi awal koloni (zona & bay) dari catatan WA; dipakai sebagai default sampai ada data Cek.
const LOKASI_AWAL = {
  'A21': { zona: 2, bay: 10 }, 'A22': { zona: 2, bay: 6 }, 'A24': { zona: 1, bay: 1 }, 'A25': { zona: 1, bay: 5 },
  'A27': { zona: 1, bay: 1 },  'A28': { zona: 2, bay: 3 }, 'A29': { zona: 2, bay: 7 }, 'A30': { zona: 1, bay: 5 },
  'A31': { zona: 1, bay: 8 },  'A26': { zona: 1, bay: 11 }, 'A19': { zona: 1, bay: 8 }
};
function normKoloni(x) { return String(x || '').toUpperCase().replace(/\s+/g, ''); }

// Lokasi kotak terkini: dari Cek terbaru (sejak batch ini datang) -> kalau belum ada, dari data awal per no koloni.
function lokasiKotak(gh, k, b) {
  const start = b && b.start ? b.start : '';
  const key = r => (r.tanggal || '') + ' ' + (r.waktu || '');
  const recs = (localHistory.cek || []).filter(r => r.gh === gh).sort((x, y) => key(x).localeCompare(key(y)));
  for (let i = recs.length - 1; i >= 0; i--) {
    const r = recs[i];
    if (start && (r.tanggal || '') < start) break;
    const z = String(r['kotak' + k + '_zona'] ?? '').trim();
    const by = String(r['kotak' + k + '_bay'] ?? '').trim();
    if (z || by) return { zona: z, bay: by, sumber: 'cek', tanggal: r.tanggal };
  }
  if (b && (b.lokZona || b.lokBay)) return { zona: b.lokZona, bay: b.lokBay, sumber: 'qc' };
  const awal = LOKASI_AWAL[normKoloni(b && b.koloni)];
  if (awal) return { zona: String(awal.zona), bay: String(awal.bay), sumber: 'awal' };
  return { zona: '', bay: '', sumber: '' };
}
function lokasiText(l) {
  const p = [];
  if (l.zona) p.push('Zona ' + l.zona);
  if (l.bay) p.push('Bay ' + l.bay);
  return p.join(' · ');
}
const QC_MAX_KOTAK = 6;
const QC_KONDISI = ['Bagus', 'Cukup', 'Jelek'];

function qcEsc(v) {
  return String(v === undefined || v === null ? '' : v)
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

// ============================================
// REPLACEMENT di form QC: kotak aktif tampil, centang Replacement, isi koloni baru.
// Koloni lama otomatis selesai (Diganti) saat batch baru masuk di kotak yang sama.
// ============================================
function qcSuggestBatch(tgl) {
  const m = String(tgl).match(/^(\d{4})-(\d{2})/);
  if (!m) return '';
  const pref = m[1].slice(2) + m[2] + '-';
  let max = 0;
  (localHistory.qc || []).forEach(r => {
    const b = batchOfRow(r);
    if (b.startsWith(pref)) max = Math.max(max, parseInt(b.slice(pref.length)) || 0);
  });
  return pref + String(max + 1).padStart(2, '0');
}
function qcSetSel(id, val) {
  const el = document.getElementById(id);
  if (!el || !val) return;
  if (![...el.options].some(o => o.value === String(val))) {
    const o = document.createElement('option');
    o.value = String(val); o.textContent = (id.endsWith('_zona') ? 'Zona ' : 'Bay ') + val;
    el.appendChild(o);
  }
  el.value = String(val);
}
function qcToggleRep(i) {
  const cb = document.getElementById(`kotak${i}_rep`);
  const item = document.getElementById(`qcItem${i}`);
  if (!cb) return;
  const noEl = document.getElementById(`kotak${i}_no`);
  const cat = document.getElementById(`kotak${i}_catatan`);
  const auto = 'Replacement ' + (cb.dataset.lama || '');
  if (cb.checked) {
    if (item) item.classList.add('qc-rep');
    qcSetSel(`kotak${i}_zona`, cb.dataset.zona);
    qcSetSel(`kotak${i}_bay`, cb.dataset.bay);
    if (cat && !cat.value.trim()) cat.value = auto.trim();
    const bt = document.getElementById('batchQc');
    if (bt && !bt.value.trim()) bt.value = qcSuggestBatch(document.getElementById('tanggalQc').value || getLocalDate());
  } else {
    if (item) item.classList.remove('qc-rep');
    if (cat && cat.value.trim() === auto.trim()) cat.value = '';
  }
}
function qcAutoRep(i) {
  const cb = document.getElementById(`kotak${i}_rep`);
  if (cb && !cb.checked && document.getElementById(`kotak${i}_no`).value.trim()) { cb.checked = true; qcToggleRep(i); }
}
document.getElementById('qcKotakList').addEventListener('input', updateQcSummary);

function qcSummaryText(item) {
  const c = { Bagus: 0, Cukup: 0, Jelek: 0 };
  let total = 0, any = false, hasWarn = false;
  const mb = mediaBadge('qc', item);
  for (let i = 1; i <= QC_MAX_KOTAK; i++) {
    if (String(item[`kotak${i}_catatan`] || '').includes('[⚠️')) hasWarn = true;
    
    const k = item[`kotak${i}_kondisi`];
    if (k && c[k] !== undefined) { c[k]++; any = true; }
    total += parseInt(item[`kotak${i}_sisiran`]) || 0;
  }
  const warnIcon = hasWarn ? ' <span style="color:#dc3545;font-size:14px;" title="Ada peringatan masalah">⚠️</span>' : '';
  return any ? `B${c.Bagus} C${c.Cukup} J${c.Jelek}<br>${total} sisiran${mb ? ' · ' + mb : ''}${warnIcon}` : '-';
}

document.getElementById('qcForm').addEventListener('submit', async e => {
  e.preventDefault();

  const isEdit = currentEditType === 'qc' && currentEditId;
  const gh = document.getElementById('ghQc').value;
  const n = QC_KOTAK_PER_GH[gh] || 0;

  const formData = {
    sheet: 'qc',
    action: isEdit ? 'update' : 'submit',
    tanggal: document.getElementById('tanggalQc').value,
    waktu: document.getElementById('waktuQc').value,
    gh,
    asal: document.getElementById('asalQc').value.trim(),
    catatan: document.getElementById('catatanQc').value.trim(),
    no_batch: document.getElementById('batchQc').value.trim()
  };

  const jml = { Bagus: 0, Cukup: 0, Jelek: 0 };
  let totalSisiran = 0;
  let terisi = 0;
  for (let i = 1; i <= QC_MAX_KOTAK; i++) {
    const kEl = document.getElementById(`kotak${i}_kondisi`);
    const sEl = document.getElementById(`kotak${i}_sisiran`);
    const nEl = document.getElementById(`kotak${i}_no`);
    const cEl = document.getElementById(`kotak${i}_catatan`);
    const aktif = i <= n && kEl;
    const kond = aktif ? kEl.value : '';
    const sis = (aktif && sEl && sEl.value !== '') ? (parseInt(sEl.value) || 0) : '';
    const no = aktif && nEl ? nEl.value.trim() : '';
    
    let cat = aktif && cEl ? cEl.value.trim() : '';
    const foto = aktif ? mediaPayload('qc', i, 'image') : '';
    
    if (aktif) {
      const flags = [];
      if (document.getElementById(`kotak${i}_f1`)?.checked) flags.push('Ratu Hilang');
      if (document.getElementById(`kotak${i}_f2`)?.checked) flags.push('Hama/Penyakit');
      if (document.getElementById(`kotak${i}_f3`)?.checked) flags.push('Stres/Panas');
      if (document.getElementById(`kotak${i}_f4`)?.checked) flags.push('Kurang Aktif');
      if (flags.length > 0) {
        cat = `[⚠️ ${flags.join(', ')}] ${cat}`.trim();
      }
     
      if (document.getElementById(`kotak${i}_tolak`)?.checked) {
        cat = `[❌ DITOLAK] ${cat}`.trim();
      }
    }


    if (aktif && (no || kond || sis !== '' || cat || foto)) {
      terisi++;
      if (!no) { showStatusQc(`Kotak ${i}: isi No Koloni dulu.`, 'error'); nEl.focus(); return; }
      if (!kond) { showStatusQc(`Kotak ${i}: pilih Kondisi dulu.`, 'error'); kEl.focus(); return; }
    }

    formData[`kotak${i}_no`] = no;
    formData[`kotak${i}_kondisi`] = kond;
    formData[`kotak${i}_sisiran`] = sis;
    formData[`kotak${i}_foto`] = foto;
    const zEl = document.getElementById(`kotak${i}_zona`), bEl = document.getElementById(`kotak${i}_bay`);
    formData[`kotak${i}_zona`] = (aktif && zEl && (no || kond)) ? zEl.value : '';
    formData[`kotak${i}_bay`] = (aktif && bEl && (no || kond)) ? bEl.value : '';
    formData[`kotak${i}_catatan`] = cat; 
    
    if (kond) jml[kond]++;
    if (sis !== '') totalSisiran += sis;
  }
  if (terisi === 0) { showStatusQc('Isi minimal 1 kotak (No Koloni + Kondisi).', 'error'); return; }
  formData.jml_bagus = jml.Bagus;
  formData.jml_cukup = jml.Cukup;
  formData.jml_jelek = jml.Jelek;
  formData.total_sisiran = totalSisiran;

  if (isEdit) {
    formData._localId = currentEditId;
    if (editOriginalKey) {
      formData.oldTanggal = editOriginalKey.tanggal;
      formData.oldWaktu = editOriginalKey.waktu;
      formData.oldGh = editOriginalKey.gh;
    }
  }

  const submitBtn = document.getElementById('submitBtnQc');
  submitBtn.disabled = true;
  submitBtn.textContent = isEdit ? 'Mengupdate...' : 'Mengirim...';
  if (mediaTotalMB(formData) > MEDIA_MAX_TOTAL_MB) {
    showStatusQc(`Foto terlalu besar (${mediaTotalMB(formData).toFixed(0)} MB). Kurangi jumlah foto / kirim bertahap (maks ${MEDIA_MAX_TOTAL_MB} MB).`, 'error');
    submitBtn.disabled = false;
    submitBtn.textContent = isEdit ? 'Update Data' : 'Kirim';
    return;
  }
  const adaFoto = mediaHasNew(formData);
  showStatusQc(adaFoto ? 'Mengunggah foto & data...' : (isEdit ? 'Mengupdate data...' : 'Mengirim data...'), 'loading');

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
      if (result.sheet !== 'qc') {
        throw new Error('Apps Script di server masih versi lama (belum deploy versi baru).');
      }

      isSuccessSync = true;

      showStatusQc(isEdit ? '✓ Data berhasil diupdate!' : '✓ Data berhasil dikirim!', 'success');
      showToast(isEdit ? 'Update Berhasil! ✏️' : 'Data Terkirim! ✓',
        isEdit ? 'Perubahan tersimpan di Sheet.' : 'QC koloni tersimpan di Sheet.',
        'success', 4000);
    } else {
      await saveToQueue(formData, 'qc');
      showStatusQc('📥 Data tersimpan lokal. Auto-sync akan kirim otomatis.', 'info');
      showToast('Tersimpan Lokal 📥', 'Auto-sync akan kirim otomatis.', 'info', 4500);
    }

    if (isEdit) updateLocalHistory('qc', currentEditId, qcStripFoto(formData), isSuccessSync);
    else addLocalHistory('qc', qcStripFoto(formData), isSuccessSync);

    currentEditId = null;
    currentEditType = null;

    draftClear('qc');
    resetFormQc();
    renderHistory();
    updateQueueBadge();

  } catch (error) {
    console.error('Error:', error);
    const alasan = friendlyErr(error);
    await saveToQueue(formData, 'qc');
    showStatusQc('⚠️ Belum masuk Sheet: ' + alasan + ' (tersimpan lokal)', 'error');
    showToast('Gagal Kirim ⚠️', alasan, 'error', 7000);

    if (isEdit) updateLocalHistory('qc', currentEditId, qcStripFoto(formData), false);
    else addLocalHistory('qc', qcStripFoto(formData), false);

    currentEditId = null;
    currentEditType = null;

    draftClear('qc');
    resetFormQc();
    renderHistory();
    updateQueueBadge();
  }
});

function resetFormQc() {
  document.getElementById('qcForm').reset();
  renderQcKotak('');
  document.getElementById('tanggalQc').value = getLocalDate();
  hideStatusQc();
  currentEditId = null;
  currentEditType = null;
  document.getElementById('editIndicatorQc').classList.remove('show');
  const btn = document.getElementById('submitBtnQc');
  btn.textContent = 'Kirim';
  btn.disabled = false;
}

function showStatusQc(message, type) {
  const status = document.getElementById('statusQc');
  status.textContent = message;
  status.className = `status ${type}`;
}

function hideStatusQc() {
  document.getElementById('statusQc').className = 'status';
}
