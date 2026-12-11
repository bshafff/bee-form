// mod-batch.js — tracking batch koloni (akhiri batch)

// ============================================
// TRACKING BATCH KOLONI
// ============================================

const BATCH_UMUR_WASPADA = 14; 
const BATCH_UMUR_GANTI = 21;   
const BATCH_UMUR_MAX = 28;     
const AKHIR_PENYEBAB = [
  'Kabur',
  'Mati - kepanasan',
  'Mati - pestisida',
  'Mati - hama/penyakit',
  'Mati - lainnya',
  'Umur habis / diganti'
];

function friendlyErr(e) {
  const m = (e && e.message) ? e.message : String(e);
  if (e instanceof SyntaxError || /Unexpected token|JSON/i.test(m)) {
    return 'Respon server bukan JSON (Apps Script belum diotorisasi / belum di-deploy versi baru).';
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Tidak bisa terhubung ke server.';
  return m;
}

let serverWarned = false;
let serverApiVersion = 0;
function checkServerVersion(result, manual) {
  serverApiVersion = Number(result && result.qcVersion) || 0;
  const ok = serverApiVersion >= 5;
  if (ok) {
    serverWarned = false;
    return;
  }
  if (manual || !serverWarned) {
    serverWarned = true;
    showToast('Apps Script Versi Lama ⚠️', 'Update Apps Script ke v5 (tambah Cek.gs) lalu deploy New version supaya Cek Koloni masuk ke Sheet.', 'error', 8000);
  }
}

function mergeAkhirFromServer(result) {
  if (!result || !Array.isArray(result.batch_akhir)) return;
  const sheet = result.batch_akhir.map(d => ({ ...d, _localId: 'sheet_ak_' + d._sheetRow, _syncedToSheet: true }));
  const sameAk = (a, b) => a.tanggal === b.tanggal && a.gh === b.gh &&
    String(a.kotak) === String(b.kotak) && String(a.no_batch) === String(b.no_batch);
  const localOnly = (localHistory.akhir || []).filter(l => !String(l._localId || '').startsWith('sheet_'));
  const unsynced = localOnly.filter(l => !sheet.some(sh => sameAk(sh, l)));
  localHistory.akhir = [...sheet, ...unsynced];
}

function qcBatchText(item) {
  const parts = [];
  for (let i = 1; i <= QC_MAX_KOTAK; i++) {
    const no = String(item[`kotak${i}_no`] ?? '').trim();
    if (no) parts.push(`K${i}: ${qcEsc(no)}`);
  }
  
  const batchName = item.no_batch ? cleanBatchName(item.no_batch) : '';
  const head = batchName ? `<b>Batch ${qcEsc(batchName)}</b><br>` : '';
  
  return (head + parts.join('<br>')) || qcEsc(item.asal || '-');
}

function dayNum(str) {
  const m = String(str || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return NaN;
  return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000);
}
function daysBetween(a, b) {
  const x = dayNum(a), y = dayNum(b);
  return (isNaN(x) || isNaN(y)) ? null : Math.max(0, y - x);
}

function cleanBatchName(val) {
  if (!val) return '';
  let str = String(val).trim();
  if (str.includes('T00:00:00.000Z')) {
    const d = new Date(str);
    if (!isNaN(d)) {
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  }
  return str;
}

function batchOfRow(row) {
  const rawBatch = String(row.no_batch ?? '').trim();
  if (!rawBatch) {
    return 'Tgl ' + (row.tanggal || '?');
  }
  return cleanBatchName(rawBatch);
}

function buildBatches() {
  const map = {};
  const today = getLocalDate();

   (localHistory.qc || []).forEach(row => {
    const batch = batchOfRow(row);
    for (let i = 1; i <= QC_MAX_KOTAK; i++) {
      const catatan = String(row[`kotak${i}_catatan`] || '');
      
      if (catatan.includes('[❌ DITOLAK]')) continue;

      const koloni = String(row[`kotak${i}_no`] ?? '').trim();
      const kond = row[`kotak${i}_kondisi`] || '';
      if (!koloni && !kond) continue;
      const key = `${row.gh}|${i}|${batch}`;
      const b = map[key] || (map[key] = {
        key, gh: row.gh, kotak: i, batch, koloni: '', start: row.tanggal || '',
        kondisi: '', catatan: '', lastQc: '', lokZona: '', lokBay: ''
      });
      if (row.tanggal && (!b.start || row.tanggal < b.start)) b.start = row.tanggal;
      if (!b.lastQc || (row.tanggal || '') >= b.lastQc) {
        b.lastQc = row.tanggal || '';
        b.koloni = koloni || b.koloni;
        b.kondisi = kond;
        b.catatan = row[`kotak${i}_catatan`] || '';
        b.lokZona = String(row[`kotak${i}_zona`] ?? '').trim();
        b.lokBay = String(row[`kotak${i}_bay`] ?? '').trim();
      }
    }
  });

  (localHistory.akhir || []).forEach(a => {
    const batch = String(a.no_batch ?? '').trim();
    if (!batch || !a.gh) return;
    const key = `${a.gh}|${a.kotak}|${batch}`;
    const b = map[key] || (map[key] = {
      key, gh: a.gh, kotak: parseInt(a.kotak) || a.kotak, batch, koloni: a.no_koloni || '', start: '',
      kondisi: '', catatan: '', lastQc: ''
    });
    if (!b.end || (a.tanggal || '') >= b.end) {
      b.end = a.tanggal || '';
      b.penyebab = a.penyebab || '';
      b.akhirCatatan = a.catatan || '';
      b.akhirId = a._localId;
    }
  });

  const list = Object.values(map);

  const groups = {};
  list.forEach(b => { (groups[`${b.gh}|${b.kotak}`] = groups[`${b.gh}|${b.kotak}`] || []).push(b); });
  Object.values(groups).forEach(g => {
    g.sort((a, b) => (a.start || '').localeCompare(b.start || ''));
    g.forEach((b, idx) => {
      b.isLatest = idx === g.length - 1;
      const next = g[idx + 1];
      if (!b.end && next && next.start) {
        b.end = next.start;
        b.penyebab = 'Diganti (batch baru)';
        b.auto = true;
      }
    });
  });

  list.forEach(b => { b.umur = b.start ? daysBetween(b.start, b.end || today) : null; });
  return list;
}

function batchLevel(umur) {
  if (umur === null) return { cls: 'bt-green', text: 'Aktif' };
  if (umur >= BATCH_UMUR_MAX) return { cls: 'bt-red', text: 'Lewat ' + BATCH_UMUR_MAX + ' hari — ganti' };
  if (umur >= BATCH_UMUR_GANTI) return { cls: 'bt-orange', text: 'Siap diganti' };
  if (umur >= BATCH_UMUR_WASPADA) return { cls: 'bt-yellow', text: 'Mulai dipantau' };
  return { cls: 'bt-green', text: 'Aman' };
}

function renderBatchTab() {
  const box = document.getElementById('btStatus');
  if (!box) return;
  const list = buildBatches();
  const perluBeli = [];
  let html = '';

  Object.keys(QC_KOTAK_PER_GH).forEach(gh => {
    html += `<div class="bt-gh-title">${gh}</div><div class="bt-grid">`;
    const n = QC_KOTAK_PER_GH[gh];
    for (let k = 1; k <= n; k++) {
      const b = list.find(x => x.gh === gh && x.kotak === k && x.isLatest);
      if ((!b || b.end) && kotakOpsional(gh, k)) {
        html += `<div class="bt-card bt-empty" style="opacity:.8;"><div class="bt-top"><b>Kotak ${k}</b><span class="bt-days" style="color:#888;">OPSIONAL</span></div>
          <div>Belum dipakai</div><div class="bt-note" style="color:#888;">Isi di tab QC kalau ada koloni ke-${k}</div></div>`;
        continue;
      }
      if (!b || b.end) {
        const info = b ? `Terakhir: ${qcEsc(b.koloni || '-')} · Batch ${qcEsc(b.batch)} · ${b.umur !== null ? b.umur + ' hari' : '?'}<br>${qcEsc(b.penyebab || '')}` : 'Belum ada data';
        perluBeli.push(`${gh} K${k}`);
        html += `<div class="bt-card bt-empty"><div class="bt-top"><b>Kotak ${k}</b><span class="bt-days" style="color:#c62828;">KOSONG</span></div>
          <div>${info}</div><div class="bt-note" style="color:#c62828;">Perlu beli / isi koloni</div></div>`;
        continue;
      }
      const lv = batchLevel(b.umur);
      if (lv.cls === 'bt-orange' || lv.cls === 'bt-red') perluBeli.push(`${gh} K${k}`);
      const warnJelek = (b.kondisi === 'Jelek' && b.umur !== null && b.umur < BATCH_UMUR_GANTI)
        ? '<div>⚠️ Kondisi awal Jelek</div>' : '';
      html += `<div class="bt-card ${lv.cls}">
        <div class="bt-top"><b>Kotak ${k}${b.koloni ? ' · ' + qcEsc(b.koloni) : ''}</b><span class="bt-days">${b.umur !== null ? 'Hari ke-' + b.umur : '-'}</span></div>
        <div>Batch <b>${qcEsc(b.batch)}</b></div>
        <div>Datang ${qcEsc(b.start || '-')}</div>
        <div>📍 ${(() => { const t = lokasiText(lokasiKotak(gh, k, b)); return t ? '<span class="bt-lok">' + t + '</span>' : '<span style="color:#999;">Lokasi belum diisi</span>'; })()}</div>
        ${warnJelek}
        <div class="bt-note">${lv.text}</div>
        <button type="button" class="bt-btn" data-gh="${gh}" data-k="${k}" data-b="${qcEsc(b.batch)}">Akhiri</button>
      </div>`;
    }
    html += '</div>';
  });
  box.innerHTML = html;

  const sum = document.getElementById('btSummary');
  if (perluBeli.length) {
    sum.className = 'bt-summary warn';
    sum.textContent = '🛒 Perlu beli / ganti: ' + perluBeli.join(', ');
  } else {
    sum.className = 'bt-summary ok';
    sum.textContent = '✅ Semua kotak masih aman (umur < ' + BATCH_UMUR_GANTI + ' hari).';
  }

  const byBatch = {};
  list.forEach(b => { (byBatch[b.batch] = byBatch[b.batch] || []).push(b); });
  const batchRows = Object.entries(byBatch).map(([batch, arr]) => {
    const starts = arr.map(x => x.start).filter(Boolean).sort();
    const umurs = arr.map(x => x.umur).filter(u => u !== null);
    const aktif = arr.filter(x => !x.end).length;
    return { batch, datang: starts[0] || '-', total: arr.length, aktif,
      avg: umurs.length ? Math.round(umurs.reduce((t, u) => t + u, 0) / umurs.length) : null,
      maks: umurs.length ? Math.max(...umurs) : null };
  }).sort((a, b) => b.datang.localeCompare(a.datang));
  document.getElementById('btBatchBody').innerHTML = batchRows.length ? batchRows.map(r => `<tr>
      <td><b>${qcEsc(r.batch)}</b></td><td>${qcEsc(r.datang)}</td><td>${r.total}</td>
      <td>${r.aktif}</td><td>${r.avg !== null ? r.avg + ' / ' + r.maks + ' hr' : '-'}</td></tr>`).join('')
    : '<tr><td colspan="5" class="history-empty">Belum ada data batch.</td></tr>';

  const ended = list.filter(b => b.end && b.umur !== null);
  const stats = document.getElementById('btStats');
  if (ended.length) {
    const avg = Math.round(ended.reduce((t, b) => t + b.umur, 0) / ended.length);
    const mn = Math.min(...ended.map(b => b.umur)), mx = Math.max(...ended.map(b => b.umur));
    const cnt = {};
    ended.forEach(b => { cnt[b.penyebab || '-'] = (cnt[b.penyebab || '-'] || 0) + 1; });
    stats.innerHTML = `Rata-rata bertahan <b>${avg} hari</b> (min ${mn}, maks ${mx}) dari ${ended.length} koloni selesai.<br>` +
      Object.entries(cnt).map(([k, v]) => `${qcEsc(k)}: <b>${v}</b>`).join(' · ');
  } else {
    stats.textContent = 'Belum ada koloni yang selesai.';
  }

  const rows = [...list].sort((a, b) => (b.start || '').localeCompare(a.start || ''));
  document.getElementById('btHistoryBody').innerHTML = rows.length ? rows.map(b => {
    const lv = b.end ? null : batchLevel(b.umur);
    const status = b.end
      ? `${qcEsc(b.penyebab || 'Selesai')}<br><span style="color:#888;">${qcEsc(b.end)}</span>${b.akhirCatatan ? '<br><i>' + qcEsc(b.akhirCatatan) + '</i>' : ''}`
      : `<b>Aktif</b><br>${lv.text}`;
    const aksi = (b.akhirId && !b.auto)
      ? `<button class="history-btn history-btn-delete" onclick="deleteAkhir('${b.akhirId}')" title="Batalkan catatan berakhir">↩️</button>` : '';
    return `<tr>
      <td><b>${qcEsc(b.batch)}</b></td>
      <td>${b.gh}<br>K${b.kotak}${b.koloni ? '<br>' + qcEsc(b.koloni) : ''}</td>
      <td>${qcEsc(b.start || '-')}</td>
      <td>${b.umur !== null ? b.umur + ' hr' : '-'}</td>
      <td>${status}</td>
      <td>${aksi}</td>
    </tr>`;
  }).join('') : '<tr><td colspan="6" class="history-empty">Belum ada data. Isi No Batch & No Koloni di tab QC Koloni.</td></tr>';

  const rejectedHtml = [];
  (localHistory.qc || []).forEach(row => {
    for (let i = 1; i <= QC_MAX_KOTAK; i++) {
      const cat = String(row[`kotak${i}_catatan`] || '');
      if (cat.includes('[❌ DITOLAK]')) {
        const alasan = cat.replace('[❌ DITOLAK]', '').replace(/\[⚠️.*?\]/g, '').trim() || 'Tanpa catatan';
        rejectedHtml.push(`
          <div class="bt-card bt-red" style="margin-bottom:8px;">
            <div class="bt-top">
              <b>${row.gh} - Kotak ${i} (${row[`kotak${i}_no`] || '-'})</b>
              <span class="bt-days">${row.tanggal}</span>
            </div>
            <div>Batch: <b>${row.no_batch || '-'}</b></div>
            <div style="margin-top:4px; color:#c62828; font-weight:bold;">Alasan: ${qcEsc(alasan)}</div>
          </div>
        `);
      }
    }
  });
  
  const rejBox = document.getElementById('rejectedList');
  if (rejBox) {
    rejBox.innerHTML = rejectedHtml.length ? rejectedHtml.join('') : '<div class="qc-hint">Tidak ada kotak yang ditolak. Semua aman.</div>';
  }
}

// ---- Form "Akhiri batch" ----
function fillKotakAk() {
  const gh = document.getElementById('ghAk').value;
  const sel = document.getElementById('kotakAk');
  const n = QC_KOTAK_PER_GH[gh] || 0;
  let o = '<option value="">-- Kotak --</option>';
  for (let k = 1; k <= n; k++) o += `<option value="${k}">Kotak ${k}</option>`;
  sel.innerHTML = o;
  
  document.getElementById('batchAk').value = '';
  const datalist = document.getElementById('batchAkList');
  if (datalist) datalist.innerHTML = '';
}

function prefillBatchAk() {
  const gh = document.getElementById('ghAk').value;
  const k = parseInt(document.getElementById('kotakAk').value);
  const list = document.getElementById('batchAkList');
  const input = document.getElementById('batchAk');
  
  if (!gh || !k) {
    if(list) list.innerHTML = '';
    return;
  }

  const allB = buildBatches().filter(x => x.gh === gh && x.kotak === k)
    .sort((a, b) => (b.start || '').localeCompare(a.start || ''));

  let html = '';
  allB.forEach(b => {
    const status = b.end ? `[Selesai]` : `[Aktif]`;
    html += `<option value="${qcEsc(b.batch)}">${qcEsc(b.batch)} - ${qcEsc(b.koloni || '-')} ${status}</option>`;
  });
  if(list) list.innerHTML = html;

  const active = allB.find(x => !x.end);
  if (active) {
    input.value = active.batch;
  } else if (allB.length > 0) {
    input.value = allB[0].batch;
  } else {
    input.value = '';
  }
}

document.getElementById('penyebabAk').innerHTML =
  '<option value="">-- Pilih penyebab --</option>' + AKHIR_PENYEBAB.map(p => `<option value="${p}">${p}</option>`).join('');

document.getElementById('ghAk').addEventListener('change', fillKotakAk);
document.getElementById('kotakAk').addEventListener('change', prefillBatchAk);

document.getElementById('btStatus').addEventListener('click', e => {
  const btn = e.target.closest('.bt-btn');
  if (!btn) return;
  document.getElementById('btAkhirBox').open = true;
  document.getElementById('tanggalAk').value = getLocalDate();
  document.getElementById('ghAk').value = btn.dataset.gh;
  fillKotakAk();
  document.getElementById('kotakAk').value = btn.dataset.k;
  
  prefillBatchAk(); 
  document.getElementById('batchAk').value = btn.dataset.b; 
  
  document.getElementById('penyebabAk').focus();
  document.getElementById('btAkhirBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

function showStatusAk(msg, type) {
  const el = document.getElementById('statusAk');
  el.textContent = msg;
  el.className = 'status ' + type;
}

document.getElementById('akhirForm').addEventListener('submit', async e => {
  e.preventDefault();
  const formData = {
    sheet: 'batch_akhir',
    action: 'submit',
    tanggal: document.getElementById('tanggalAk').value,
    gh: document.getElementById('ghAk').value,
    kotak: parseInt(document.getElementById('kotakAk').value),
    no_batch: document.getElementById('batchAk').value.trim(),
    no_koloni: '',
    penyebab: document.getElementById('penyebabAk').value,
    catatan: document.getElementById('catatanAk').value.trim()
  };
  if (!formData.no_batch) { showStatusAk('Isi No Batch.', 'error'); return; }
  const hit = buildBatches().find(x => x.gh === formData.gh && x.kotak === formData.kotak && x.batch === formData.no_batch);
  if (hit) formData.no_koloni = hit.koloni || '';

  const btn = document.getElementById('submitBtnAk');
  btn.disabled = true;
  showStatusAk('Menyimpan...', 'loading');
  let synced = false;
  try {
    if (isAuthenticated && scriptUrl && navigator.onLine) {
      const res = await fetch(scriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(formData)
      });
      const result = await res.json();
      if (result.status === 'error') throw new Error(result.message || 'Gagal');
      if (result.sheet !== 'batch_akhir') throw new Error('Apps Script di server masih versi lama (belum deploy versi baru).');
      synced = true;
      showStatusAk('✓ Tersimpan di Sheet.', 'success');
    } else {
      await saveToQueue(formData, 'akhir');
      showStatusAk('📥 Tersimpan lokal. Auto-sync akan kirim otomatis.', 'info');
    }
  } catch (err) {
    console.error(err);
    await saveToQueue(formData, 'akhir');
    showStatusAk('⚠️ Belum masuk Sheet: ' + friendlyErr(err) + ' (tersimpan lokal)', 'error');
  }

  localHistory.akhir = (localHistory.akhir || []).filter(a => !(a.gh === formData.gh &&
    String(a.kotak) === String(formData.kotak) && String(a.no_batch) === String(formData.no_batch)));
  addLocalHistory('akhir', { ...formData }, synced);
  updateQueueBadge();
  btn.disabled = false;
  document.getElementById('akhirForm').reset();
  document.getElementById('tanggalAk').value = getLocalDate();
  fillKotakAk();
  renderBatchTab();
});

async function deleteAkhir(localId) {
  const a = (localHistory.akhir || []).find(x => x._localId === localId);
  if (!a) return;
  if (!confirm(`Batalkan catatan "${a.penyebab}" untuk batch ${a.no_batch}? Batch akan dianggap aktif lagi.`)) return;
  try {
    if (isAuthenticated && scriptUrl && navigator.onLine) {
      const res = await fetch(scriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ sheet: 'batch_akhir', action: 'delete-row', tanggal: a.tanggal, gh: a.gh, kotak: a.kotak, no_batch: a.no_batch })
      });
      const result = await res.json();
      if (result.status === 'error') throw new Error(result.message || 'Gagal');
    }
    localHistory.akhir = localHistory.akhir.filter(x => x._localId !== localId);
    saveLocalHistory();
    renderBatchTab();
    showToast('Dibatalkan', 'Catatan batch berakhir dihapus.', 'success', 3000);
  } catch (err) {
    showToast('Gagal Hapus', friendlyErr(err), 'error', 5000);
  }
}
