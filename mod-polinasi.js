// mod-polinasi.js — tab Polinasi (flowering per bay, impor Excel)

// ============================================
// POLINASI (tab sendiri)
// Flowering PER BAY (mingguan, tim fertigasi) × kunjungan lebah per bay × total panen & reject polinasi GH.
// Tersimpan di Google Sheet "flowering" (Apps Script v10). Tanpa data bawaan.
// ============================================
const FLO_GHS = ['GH 1', 'GH 2'];
const FLO_MIN_API = 10;
const FLO_MAX_BAY = 11;
let floEdit = null;   // {gh, dari} saat edit

async function ensureApi(min) {
  if (serverApiVersion >= min) return true;
  try { const res = await fetch(scriptUrl); const j = await res.json(); serverApiVersion = Number(j.qcVersion) || 0; } catch (e) { /* biarkan */ }
  return serverApiVersion >= min;
}
const FLO_API_ERR = 'Apps Script belum versi 10 (flowering per bay). Ganti script lalu deploy New version.';

function floNum(v) { if (v === '' || v === null || v === undefined) return null; const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; }
function floBayN(gh) { return GH_BAY_COUNT[gh] || 10; }
function floRows(gh) { return (localHistory.flowering || []).filter(r => r.gh === gh && r.dari).sort((a, b) => a.dari.localeCompare(b.dari)); }
function floList(gh) {
  const n = floBayN(gh);
  return floRows(gh).map(r => ({
    gh: r.gh, from: r.dari, to: r.sampai || r.dari,
    bays: Array.from({ length: n }, (_, i) => floNum(r['bay' + (i + 1)])),
    pct: floNum(r.pct), reject: floNum(r.reject), panen: floNum(r.panen), id: r._localId, synced: !!r._syncedToSheet
  }));
}
// nilai GH dari semua bay (rata-rata atau jumlah); data lama (rate GH %) dipakai kalau belum ada angka per bay
function floAgg(w, mode) {
  const v = w.bays.filter(x => x !== null);
  if (v.length) { const sum = v.reduce((a, b) => a + b, 0); return mode === 'sum' ? sum : sum / v.length; }
  return w.pct;
}

function mergeFloFromServer(result) {
  if (!result || !Array.isArray(result.flowering)) return;
  const sheet = result.flowering.map(d => {
    const o = { gh: d.gh, dari: d.dari, sampai: d.sampai, pct: d.pct, reject: d.reject, panen: d.panen, _localId: 'sheet_flo_' + d._sheetRow, _syncedToSheet: true };
    for (let i = 1; i <= FLO_MAX_BAY; i++) o['bay' + i] = d['bay' + i];
    return o;
  });
  const pending = (localHistory.flowering || []).filter(l => !l._syncedToSheet && !String(l._localId || '').startsWith('sheet_'));
  const keys = new Set(pending.map(l => l.gh + '|' + l.dari));
  localHistory.flowering = [...sheet.filter(x => !keys.has(x.gh + '|' + x.dari)), ...pending];
}
function floAfterQueueSent(d) {
  if (!d || d.action === 'delete-row') return;
  const e = (localHistory.flowering || []).find(r => r.gh === d.gh && r.dari === d.dari);
  if (e) { e._syncedToSheet = true; saveLocalHistory(); }
}
async function floDropQueued(gh, dari) {
  if (!dari) return;
  try {
    const q = await getQueuedData();
    for (const it of q) if (it.type === 'flo' && it.data && it.data.gh === gh && (it.data.dari === dari || it.data.oldDari === dari)) await deleteFromQueue(it.id);
  } catch (e) { console.error(e); }
}
async function floPost(payload) {
  const res = await fetch(scriptUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(payload) });
  return res.json();
}
function floPayload(gh, dari, sampai, bays, pct, reject, panen) {
  const p = { sheet: 'flowering', action: 'submit', gh, dari, sampai, pct: pct === null || pct === undefined ? '' : pct, reject: reject === null || reject === undefined ? '' : reject, panen: panen === null || panen === undefined ? '' : panen };
  for (let i = 1; i <= FLO_MAX_BAY; i++) p['bay' + i] = (i <= bays.length && bays[i - 1] !== null && bays[i - 1] !== undefined) ? bays[i - 1] : '';
  return p;
}
// kirim ke Sheet kalau bisa; kalau tidak, antre. Selalu update data lokal.
async function floPush(payload) {
  await floDropQueued(payload.gh, payload.dari); if (payload.oldDari) await floDropQueued(payload.gh, payload.oldDari);
  let synced = false, msg = '';
  try {
    if (isAuthenticated && scriptUrl && navigator.onLine) {
      if (!(await ensureApi(FLO_MIN_API))) throw new Error(FLO_API_ERR);
      const result = await floPost(payload);
      if (result.status === 'error') throw new Error(result.message || 'Gagal');
      if (result.sheet !== 'flowering') throw new Error(FLO_API_ERR);
      synced = true;
    } else { await saveToQueue(payload, 'flo'); msg = 'Tersimpan lokal, akan dikirim otomatis saat online.'; }
  } catch (err) {
    console.error(err);
    await saveToQueue(payload, 'flo');
    msg = 'Belum masuk Sheet: ' + friendlyErr(err) + ' (tersimpan lokal)';
  }
  const rec = { gh: payload.gh, dari: payload.dari, sampai: payload.sampai, pct: payload.pct, reject: payload.reject, panen: payload.panen, _localId: generateLocalId(), _syncedToSheet: synced };
  for (let i = 1; i <= FLO_MAX_BAY; i++) rec['bay' + i] = payload['bay' + i];
  localHistory.flowering = (localHistory.flowering || []).filter(r => !(r.gh === payload.gh && (r.dari === payload.dari || (payload.oldDari && r.dari === payload.oldDari))));
  localHistory.flowering.push(rec);
  saveLocalHistory(); updateQueueBadge();
  return { synced, msg };
}

// data versi lama (disimpan di HP saja) → dipindah ke antrean supaya masuk Sheet
function floMigrateLegacy() {
  let old = [];
  try { old = JSON.parse(localStorage.getItem('bee_flowering_user') || '[]'); } catch (e) { old = []; }
  if (!Array.isArray(old) || !old.length) { localStorage.removeItem('bee_flowering_user'); return; }
  old.forEach(u => {
    if (!u || !u.gh || !u.from) return;
    const payload = floPayload(u.gh, u.from, u.to || u.from, [], floNum(u.pct), null, null);
    localHistory.flowering = (localHistory.flowering || []).filter(r => !(r.gh === u.gh && r.dari === u.from));
    const rec = { gh: u.gh, dari: u.from, sampai: payload.sampai, pct: payload.pct, reject: '', panen: '', _localId: generateLocalId(), _syncedToSheet: false };
    localHistory.flowering.push(rec);
    saveToQueue(payload, 'flo');
  });
  saveLocalHistory();
  localStorage.removeItem('bee_flowering_user');
}

// ---------- form input ----------
function floBuildBayInputs(keep) {
  const $ = x => document.getElementById(x);
  const n = floBayN($('floGh').value), old = {};
  if (keep) for (let i = 1; i <= FLO_MAX_BAY; i++) { const el = $('floBay' + i); if (el) old[i] = el.value; }
  $('floBays').innerHTML = Array.from({ length: n }, (_, i) => `<div class="form-group" style="margin:0;"><label for="floBay${i + 1}">Bay ${i + 1}</label><input type="number" id="floBay${i + 1}" min="0" step="any" inputmode="decimal" value="${old[i + 1] !== undefined ? old[i + 1] : ''}"></div>`).join('');
}
function floGhChange() { floBuildBayInputs(true); floDefaults(); }
function floDefaults() {
  if (floEdit) return;
  const gh = document.getElementById('floGh').value;
  const L = floList(gh), last = L.length ? L[L.length - 1] : null;
  const from = last ? trepAdd(trepMonday(last.to), 7) : trepMonday(getLocalDate());   // Senin minggu berikutnya
  document.getElementById('floFrom').value = from;
  document.getElementById('floTo').value = trepAdd(from, 5);
}

function floRender() {
  const box = document.getElementById('floList'); if (!box) return;
  const $ = x => document.getElementById(x);
  if (!floRender._m) { floRender._m = true; floMigrateLegacy(); }
  if (!$('floBays').children.length) floBuildBayInputs(false);
  const today = getLocalDate(), stale = [];
  FLO_GHS.forEach(g => {
    const L = floList(g), last = L.length ? L[L.length - 1].to : null, age = last ? daysBetween(last, today) : null;
    if (age === null || age > 7) stale.push(g + (last ? ': flowering terakhir s/d ' + repTgl(last) + ' (' + age + ' hari lalu)' : ': belum ada data'));
  });
  const lateRej = [];
  FLO_GHS.forEach(g => floList(g).forEach(w => { if (w.reject === null && daysBetween(w.to, today) >= 21) lateRej.push(g + ' ' + repTgl(w.from).replace(/ 20\d\d$/, '')); }));
  const pendingN = (localHistory.flowering || []).filter(r => !r._syncedToSheet).length;
  $('floStale').textContent = (stale.length || lateRej.length) ? ' ⚠️' : '';
  $('floNote').innerHTML = (stale.length ? '⚠️ <b>Flowering perlu diisi</b>: ' + stale.map(qcEsc).join(' · ') : '✓ Flowering sudah terbaru.') +
    (lateRej.length ? '<br>⏳ <b>Reject &amp; panen belum diisi</b> (sudah lewat 3 minggu): ' + qcEsc(lateRej.slice(0, 6).join(', ')) + (lateRej.length > 6 ? ' …' : '') : '') +
    '<br><span style="color:#888;">Tersimpan di Google Sheet' + (pendingN ? ' · ⏳ ' + pendingN + ' belum terkirim' : '') + '.</span>';
  if (!$('floFrom').value) floDefaults();
  const all = [];
  FLO_GHS.forEach(g => floList(g).forEach(e => all.push(e)));
  all.sort((a, b) => b.from.localeCompare(a.from) || a.gh.localeCompare(b.gh));
  const f1 = n => n === null ? '-' : String(parseFloat(n.toFixed(1)));
  box.innerHTML = all.length
    ? '<table class="weather-table" style="margin-top:10px;"><thead><tr><th>GH</th><th>Minggu</th><th>Flowering</th><th>Panen</th><th>Reject</th><th></th></tr></thead><tbody>' +
      all.slice(0, 16).map(e => {
        const nb = e.bays.filter(x => x !== null).length;
        const fl = nb ? f1(floAgg(e, 'avg')) + ' <small style="color:#888;">(' + nb + ' bay)</small>' : (e.pct !== null ? e.pct + '% <small style="color:#888;">GH</small>' : '-');
        const rej = e.reject === null ? '<span style="color:#aaa;">-</span>' : f1(e.reject) + (e.panen ? ' <small style="color:#888;">(' + (e.reject / e.panen * 100).toFixed(1) + '%)</small>' : '');
        return `<tr><td>${qcEsc(e.gh)}</td><td>${qcEsc(polShortWeek(e))}</td><td><b>${fl}</b></td><td>${e.panen === null ? '<span style="color:#aaa;">-</span>' : f1(e.panen)}</td><td>${rej}</td>` +
          `<td style="white-space:nowrap;">${e.synced ? '' : '⏳ '}<button type="button" class="history-btn history-btn-edit" onclick="floEditLoad('${e.id}')">✏️</button> <button type="button" class="history-btn" onclick="floDel('${e.id}')">🗑️</button></td></tr>`;
      }).join('') + '</tbody></table><div style="font-size:11px;color:#888;margin-top:4px;">Flowering = rata² per bay. ' + (all.length > 16 ? 'Menampilkan 16 minggu terbaru.' : '') + '</div>'
    : '<div style="text-align:center;color:#999;padding:14px 0;font-size:13px;">Belum ada data. Isi minggu pertama di atas, atau impor tabel dari Excel.</div>';
}

function floEditLoad(id) {
  const e = (localHistory.flowering || []).find(r => r._localId === id); if (!e) return;
  const $ = x => document.getElementById(x);
  floEdit = { gh: e.gh, dari: e.dari };
  $('floGh').value = e.gh; $('floGh').disabled = true; floBuildBayInputs(false);
  for (let i = 1; i <= floBayN(e.gh); i++) { const el = $('floBay' + i); if (el) el.value = floNum(e['bay' + i]) === null ? '' : floNum(e['bay' + i]); }
  $('floFrom').value = e.dari; $('floTo').value = e.sampai || e.dari;
  $('floReject').value = floNum(e.reject) === null ? '' : floNum(e.reject);
  $('floPanen').value = floNum(e.panen) === null ? '' : floNum(e.panen);
  $('floEditBanner').style.display = ''; $('floEditBanner').textContent = '✏️ Mode edit: ' + e.gh + ' · ' + polShortWeek({ from: e.dari, to: e.sampai || e.dari }) + '. Isi total panen & reject kalau sudah ada.';
  $('floSaveBtn').textContent = 'Update'; $('floCancelBtn').style.display = '';
  $('floBox').open = true; $('floBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function floCancelEdit() {
  floEdit = null;
  const $ = x => document.getElementById(x);
  $('floGh').disabled = false; $('floEditBanner').style.display = 'none';
  $('floSaveBtn').textContent = 'Simpan'; $('floCancelBtn').style.display = 'none';
  floBuildBayInputs(false);
  ['floReject', 'floPanen', 'floPaste'].forEach(x => { $(x).value = ''; });
  $('floFrom').value = ''; floDefaults();
}

function floPasteFill() {
  const $ = x => document.getElementById(x);
  const n = floBayN($('floGh').value), toNum = t => { const x = parseFloat(String(t).replace(',', '.')); return isNaN(x) ? null : x; };
  const lines = $('floPaste').value.replace(/\r/g, '').split('\n').map(l => l.trim().replace(/^bay\s*/i, '')).filter(Boolean);
  if (!lines.length) return;
  const twoCol = lines.length >= 2 && lines.every((l, i) => { const c = l.split(/[\t ]+/); return c.length === 2 && toNum(c[0]) === i + 1 && toNum(c[1]) !== null; });
  const vals = twoCol ? lines.map(l => toNum(l.split(/[\t ]+/)[1])) : lines.flatMap(l => l.split(/[\t ;]+/)).map(toNum).filter(x => x !== null);
  if (!vals.length) { showToast('Tidak Terbaca', 'Tidak ada angka yang bisa dibaca dari tempelan.', 'error', 3000); return; }
  for (let i = 1; i <= n; i++) { const el = $('floBay' + i); if (el) el.value = vals[i - 1] === undefined ? '' : vals[i - 1]; }
  if (vals.length !== n) showToast('Jumlah Angka Beda', 'Terbaca ' + vals.length + ' angka, ' + $('floGh').value + ' punya ' + n + ' bay. Cek isiannya.', 'info', 5000);
  else showToast('Terisi', n + ' bay terisi dari tempelan.', 'success', 2000);
  $('floPaste').value = '';
}

async function floSave() {
  const $ = x => document.getElementById(x);
  const gh = $('floGh').value, dari = $('floFrom').value, sampai = $('floTo').value, n = floBayN(gh);
  const raw = id => String($(id).value).trim().replace(',', '.');
  const bays = [];
  for (let i = 1; i <= n; i++) { const t = raw('floBay' + i); bays.push(t === '' ? null : parseFloat(t)); }
  const rj = raw('floReject') === '' ? null : parseFloat(raw('floReject')), pn = raw('floPanen') === '' ? null : parseFloat(raw('floPanen'));
  const ex = floRows(gh).find(r => r.dari === (floEdit ? floEdit.dari : dari));
  const legacyPct = ex ? floNum(ex.pct) : null;
  if (!dari || !sampai || sampai < dari) { showToast('Periode Salah', 'Isi tanggal dari dan sampai dengan benar.', 'error', 3000); return; }
  if (bays.some(v => v !== null && (isNaN(v) || v < 0)) || (rj !== null && (isNaN(rj) || rj < 0)) || (pn !== null && (isNaN(pn) || pn < 0))) { showToast('Angka Salah', 'Semua angka harus 0 atau lebih.', 'error', 3000); return; }
  if (bays.every(v => v === null) && legacyPct === null) { showToast('Flowering Kosong', 'Isi flowering minimal satu bay.', 'error', 3000); return; }
  if (rj !== null && pn !== null && rj > pn) { showToast('Reject Terlalu Besar', 'Reject tidak boleh lebih besar dari total panen.', 'error', 3500); return; }
  const sameEdit = floEdit && floEdit.gh === gh && floEdit.dari === dari;
  if (floRows(gh).some(r => r.dari === dari) && !sameEdit && !confirm('Minggu ' + repTgl(dari) + ' (' + gh + ') sudah ada. Timpa dengan data baru?')) return;

  const payload = floPayload(gh, dari, sampai, bays, legacyPct, rj, pn);
  if (floEdit && floEdit.dari !== dari) payload.oldDari = floEdit.dari;
  const btn = $('floSaveBtn'); btn.disabled = true;
  const r = await floPush(payload);
  btn.disabled = false;
  showToast(r.synced ? 'Tersimpan di Sheet 🌸' : 'Tersimpan Lokal 📥', r.synced ? gh + ' · ' + polShortWeek({ from: dari, to: sampai }) : r.msg, r.synced ? 'success' : 'error', r.synced ? 2800 : 6000);
  floCancelEdit();
  renderPolinasiTab();
}

async function floDel(id) {
  const e = (localHistory.flowering || []).find(r => r._localId === id); if (!e) return;
  if (!confirm('Hapus data ' + e.gh + ' · ' + repTgl(e.dari) + '?')) return;
  if (!e._syncedToSheet) {
    await floDropQueued(e.gh, e.dari);
    localHistory.flowering = localHistory.flowering.filter(r => r._localId !== id);
    saveLocalHistory(); updateQueueBadge(); renderPolinasiTab(); return;
  }
  if (!isAuthenticated || !scriptUrl || !navigator.onLine) { showToast('Perlu Online', 'Data ini sudah ada di Sheet. Hapus saat online.', 'error', 4500); return; }
  try {
    if (!(await ensureApi(FLO_MIN_API))) throw new Error(FLO_API_ERR);
    const result = await floPost({ sheet: 'flowering', action: 'delete-row', gh: e.gh, dari: e.dari });
    if (result.status === 'error') throw new Error(result.message || 'Gagal menghapus.');
    localHistory.flowering = localHistory.flowering.filter(r => r._localId !== id);
    saveLocalHistory(); renderPolinasiTab();
    showToast('Dihapus 🗑️', 'Data dihapus dari Sheet.', 'success', 2500);
  } catch (err) { showToast('Gagal Hapus', friendlyErr(err), 'error', 5000); }
}

// ---------- impor file mentah: pembungaan per bay + rekap panen/reject ----------
let floRawPlan = null;
function floLoadXlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((res, rej) => {
    const sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    sc.crossOrigin = 'anonymous';
    sc.onload = () => window.XLSX ? res(window.XLSX) : rej(new Error('Library Excel tidak terbaca'));
    sc.onerror = () => rej(new Error('Library Excel gagal dimuat. Perlu internet sekali, atau pakai kotak tempel.'));
    document.head.appendChild(sc);
  });
}
async function floRawRowsFrom(fileId, txtId) {
  const f = document.getElementById(fileId).files[0], txt = document.getElementById(txtId).value.trim();
  if (f) {
    const X = await floLoadXlsx();
    const wb = X.read(await f.arrayBuffer(), { type: 'array' });
    return X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
  }
  if (txt) return txt.replace(/\r/g, '').split('\n').map(l => l.split('\t'));
  return null;
}
function floCell(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const t = String(v).trim().replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(t) ? parseFloat(t) : null;
}
// "12-17 Oct", "30-5 Des" (30 Nov - 5 Des) -> {from, to}
function floPeriod(v) {
  if (typeof v !== 'string') return null;
  const m = v.match(/(\d{1,2})\s*([A-Za-z]{3,9})?\s*[-–—]\s*(\d{1,2})\s*([A-Za-z]{3,9})/);
  if (!m) return null;
  const m2 = FLO_MON[m[4].toLowerCase().slice(0, 3)]; if (!m2) return null;
  let m1 = m2;
  if (m[2]) { m1 = FLO_MON[m[2].toLowerCase().slice(0, 3)]; if (!m1) return null; }
  else if (+m[1] > +m[3]) m1 = m2 === 1 ? 12 : m2 - 1;
  const today = getLocalDate(), cy = +today.slice(0, 4), cm = +today.slice(5, 7);
  const y2 = m2 > cm + 1 ? cy - 1 : cy, y1 = m1 > m2 ? y2 - 1 : y2;
  const iso = (y, mo, d) => y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  return { from: iso(y1, m1, +m[1]), to: iso(y2, m2, +m[3]) };
}
// tabel bertumpuk: baris periode (label di kolom GH1), lalu baris Bay 1..n dengan kolom GH1 & GH2
function floRawParseBloom(rows) {
  let c1 = 1, c2 = 2;
  for (let i = 0; i < Math.min(rows.length, 6); i++) {
    let a = -1, b = -1;
    (rows[i] || []).forEach((v, j) => { const t = String(v === null || v === undefined ? '' : v).trim(); if (a < 0 && /^gh\s*0?1$/i.test(t)) a = j; if (b < 0 && /^gh\s*0?2$/i.test(t)) b = j; });
    if (a >= 0 && b >= 0) { c1 = a; c2 = b; break; }
  }
  const weeks = []; let cur = null;
  rows.forEach(r => {
    r = r || [];
    const pr = floPeriod(r[c1]);
    if (pr) { cur = { from: pr.from, to: pr.to, label: String(r[c1]).trim(), bays: { 'GH 1': [], 'GH 2': [] } }; weeks.push(cur); return; }
    if (!cur) return;
    const t = String(r[0] === null || r[0] === undefined ? '' : r[0]).trim().replace(/^bay\s*/i, '');
    if (!/^\d{1,2}$/.test(t)) return;
    const b = +t;
    cur.bays['GH 1'][b - 1] = floCell(r[c1]); cur.bays['GH 2'][b - 1] = floCell(r[c2]);
  });
  return weeks.filter(w => ['GH 1', 'GH 2'].some(g => w.bays[g].some(x => x !== null && x !== undefined)));
}
function floDateIso(v) {
  const pad = x => String(x).padStart(2, '0');
  if (typeof v === 'number' && v > 30000 && v < 80000) return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  if (typeof v !== 'string') return null;
  const s = v.trim(); let m;
  if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/))) return m[3] + '-' + pad(m[2]) + '-' + pad(m[1]);
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[1] + '-' + m[2] + '-' + m[3];
  return null;
}
// kolom: Tanggal (dd/mm/yyyy), GH, Total Panen, Reject Polinasi; baris judul & TOTAL otomatis dilewati
function floRawParseHarvest(rows) {
  const out = [];
  rows.forEach(r => {
    r = r || [];
    const iso = floDateIso(r[0]), g = String(r[1] === null || r[1] === undefined ? '' : r[1]).match(/gh\s*0?([12])/i);
    if (!iso || !g) return;
    out.push({ date: iso, gh: 'GH ' + g[1], panen: floCell(r[2]) || 0, reject: floCell(r[3]) || 0 });
  });
  return out;
}
function floRawBuild(bloom, harv) {
  const plan = { rows: [], warn: [] }, round2 = x => Math.round(x * 100) / 100;
  const gapDates = new Set(); let outside = 0;
  FLO_GHS.forEach(gh => {
    const n = floBayN(gh);
    const weeks = (bloom ? bloom.map(w => ({ from: w.from, to: w.to, label: w.label, raw: w.bays[gh] })) : floList(gh).map(w => ({ from: w.from, to: w.to, raw: null })))
      .sort((a, b) => a.from.localeCompare(b.from));
    const agg = weeks.map(() => ({ panen: 0, reject: 0, days: 0 }));
    if (harv) harv.filter(h => h.gh === gh).forEach(h => {
      const i = weeks.findIndex((w, k) => h.date >= w.from && h.date <= (weeks[k + 1] ? trepAdd(weeks[k + 1].from, -1) : w.to));
      if (i < 0) { outside++; return; }
      if (h.date > weeks[i].to) gapDates.add(h.date);   // celah antar minggu ikut minggu sebelumnya (sama seperti analisis)
      agg[i].panen += h.panen; agg[i].reject += h.reject; agg[i].days++;
    });
    let prevBays = null;
    weeks.forEach((w, i) => {
      const ex = floRows(gh).find(r => r.dari === w.from);
      let bays = ex ? Array.from({ length: n }, (_, k) => floNum(ex['bay' + (k + 1)])) : Array(n).fill(null), fromFile = false;
      if (w.raw && w.raw.some(x => x !== null && x !== undefined)) {
        if (w.raw.slice(n).some(x => x !== null && x !== undefined)) plan.warn.push(gh + ' punya ' + n + ' bay di app; angka bay ke-' + (n + 1) + ' dst di file diabaikan.');
        bays = Array.from({ length: n }, (_, k) => (w.raw[k] === undefined ? null : w.raw[k])); fromFile = true;
      }
      const a = agg[i], hasH = a.days > 0;
      const panen = hasH ? round2(a.panen) : (ex ? floNum(ex.panen) : null), reject = hasH ? round2(a.reject) : (ex ? floNum(ex.reject) : null);
      const pct = ex ? floNum(ex.pct) : null;
      if (fromFile && prevBays && bays.filter(x => x !== null).length >= 5 && JSON.stringify(bays) === JSON.stringify(prevBays))
        plan.warn.push(gh + ' ' + (w.label || repTgl(w.from)) + ': angka semua bay sama persis dengan minggu sebelumnya. Kemungkinan salin-tempel di file sumber, cek dulu.');
      if (fromFile) prevBays = bays;
      if (!bays.some(x => x !== null) && panen === null && pct === null) return;
      if (!fromFile && !hasH) return;   // tidak ada yang berubah untuk minggu ini
      plan.rows.push({ gh, from: w.from, to: w.to, bays, pct, panen, reject, exists: !!ex, fromFile, hasH, days: a.days });
    });
    if (bloom && n > 10 && weeks.every(w => !w.raw || w.raw[n - 1] === null || w.raw[n - 1] === undefined)) plan.warn.push(gh + ' punya ' + n + ' bay di app, tapi file hanya berisi sampai bay ' + (n - 1) + '. Bay ' + n + ' dibiarkan kosong.');
  });
  if (gapDates.size) plan.warn.push('Tanggal panen di celah antar minggu ikut minggu sebelumnya: ' + [...gapDates].sort().map(d => repTgl(d).replace(/ \d{4}$/, '')).join(', ') + '.');
  if (outside) plan.warn.push(outside + ' baris panen di luar rentang minggu dilewati.');
  if (harv && !bloom) plan.warn.push('Hanya rekap panen yang dibaca: rentang minggu memakai minggu yang sudah tersimpan.');
  return plan;
}
async function floRawPreview() {
  const $ = x => document.getElementById(x);
  let bRows, hRows;
  try { bRows = await floRawRowsFrom('floRawBloom', 'floRawBloomTxt'); hRows = await floRawRowsFrom('floRawHarvest', 'floRawHarvestTxt'); }
  catch (err) { showToast('Gagal Membaca File', err.message, 'error', 5000); return; }
  if (!bRows && !hRows) { showToast('Belum Ada File', 'Pilih file pembungaan dan/atau rekap panen dulu.', 'error', 3500); return; }
  const bloom = bRows ? floRawParseBloom(bRows) : null, harv = hRows ? floRawParseHarvest(hRows) : null;
  if (bRows && !bloom.length) { showToast('Pembungaan Tidak Terbaca', 'Baris periode (mis. 12-17 Oct) atau angka bay tidak ditemukan.', 'error', 5000); return; }
  if (hRows && !harv.length) { showToast('Rekap Panen Tidak Terbaca', 'Kolom harus: Tanggal (dd/mm/yyyy), GH, Total Panen, Reject Polinasi.', 'error', 5000); return; }
  const plan = floRawBuild(bloom, harv); floRawPlan = plan;
  const box = $('floRawOut');
  if (!plan.rows.length) { box.innerHTML = '<div style="color:#999;font-size:13px;">Tidak ada data yang bisa diimpor.</div>' + plan.warn.map(w => '<div style="font-size:12px;color:#92400e;">⚠️ ' + qcEsc(w) + '</div>').join(''); return; }
  const f1 = v => v === null || v === undefined ? '-' : String(parseFloat(Number(v).toFixed(1)));
  const trs = plan.rows.map(r => {
    const fl = floAgg({ bays: r.bays, pct: r.pct }, 'avg'), nb = r.bays.filter(x => x !== null).length;
    const rp = (r.panen > 0 && r.reject !== null) ? f1(r.reject / r.panen * 100) + '%' : '-';
    return '<tr><td>' + r.gh + '</td><td style="white-space:nowrap;">' + qcEsc(repTgl(r.from).replace(/ \d{4}$/, '') + ' – ' + repTgl(r.to).replace(/ \d{4}$/, '')) + '</td>' +
      '<td>' + (fl === null ? '-' : f1(fl) + ' <small style="color:#888;">(' + nb + ' bay' + (r.fromFile ? '' : ', lama') + ')</small>') + '</td>' +
      '<td>' + f1(r.panen) + (r.hasH ? ' <small style="color:#888;">(' + r.days + ' hr)</small>' : '') + '</td><td>' + f1(r.reject) + '</td><td>' + rp + '</td>' +
      '<td>' + (r.exists ? 'Timpa' : 'Baru') + '</td></tr>';
  }).join('');
  box.innerHTML = (plan.warn.length ? '<div style="background:#fff8e1;border:1px solid #f0b429;border-radius:8px;padding:8px 10px;font-size:12px;margin-bottom:8px;">' + plan.warn.map(w => '⚠️ ' + qcEsc(w)).join('<br>') + '</div>' : '') +
    '<table class="weather-table"><thead><tr><th>GH</th><th>Minggu</th><th>Flower</th><th>Panen</th><th>Reject</th><th>Rej %</th><th>Status</th></tr></thead><tbody>' + trs + '</tbody></table>' +
    '<div style="font-size:11px;color:#888;margin:4px 0;">Flower = rata² per bay. Panen &amp; reject = jumlah harian dalam minggu itu.</div>' +
    '<div class="actions" style="margin-top:6px;"><button type="button" class="btn btn-submit" onclick="floRawRun()">Impor ' + plan.rows.length + ' baris ke Sheet</button></div>';
}
async function floRawRun() {
  const p = floRawPlan; if (!p || !p.rows.length) return;
  if (!confirm('Impor ' + p.rows.length + ' baris minggu?\n\nMinggu yang sudah ada ditimpa hanya pada bagian yang ada di file (sisanya tetap).')) return;
  let ok = 0, queued = 0;
  showLoadingOverlay('Mengimpor 0/' + p.rows.length + '...');
  try {
    for (let i = 0; i < p.rows.length; i++) {
      const r = p.rows[i];
      document.getElementById('loadingText').textContent = 'Mengimpor ' + (i + 1) + '/' + p.rows.length + '...';
      const res = await floPush(floPayload(r.gh, r.from, r.to, r.bays, r.pct, r.reject, r.panen));
      if (res.synced) ok++; else queued++;
    }
  } finally { hideLoadingOverlay(); }
  floRawPlan = null;
  ['floRawBloom', 'floRawHarvest', 'floRawBloomTxt', 'floRawHarvestTxt'].forEach(x => { document.getElementById(x).value = ''; });
  document.getElementById('floRawOut').innerHTML = '';
  showToast('Impor Selesai 📥', p.rows.length + ' baris: ' + ok + ' masuk Sheet' + (queued ? ', ' + queued + ' antre (kirim otomatis saat online)' : '') + '.', queued ? 'info' : 'success', 5000);
  renderPolinasiTab();
}

// ---------- impor tabel Bay × periode dari Excel ----------
const FLO_MON = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
function floParseTable(text, gh) {
  const n = floBayN(gh);
  const lines = text.replace(/\r/g, '').split('\n').map(l => l.replace(/\s+$/, '')).filter(l => l.trim());
  const re = /(\d{1,2})\s*([A-Za-z]{3,9})?\s*[-–—]\s*(\d{1,2})\s*([A-Za-z]{3,9})/g;
  const today = getLocalDate(), cy = +today.slice(0, 4), cm = +today.slice(5, 7);
  let hi = -1, heads = [];
  for (let i = 0; i < lines.length; i++) { const ms = [...lines[i].matchAll(re)]; if (ms.length) { hi = i; heads = ms; break; } }
  if (hi < 0) return { weeks: [], error: 'Baris periode (mis. 18-24 Oct) tidak ditemukan.' };
  const iso = (y, m, d) => y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  const weeks = [];
  for (const m of heads) {
    const m2 = FLO_MON[m[4].toLowerCase().slice(0, 3)], m1 = m[2] ? FLO_MON[m[2].toLowerCase().slice(0, 3)] : (+m[1] > +m[3] ? (m2 === 1 ? 12 : m2 - 1) : m2);
    if (!m1 || !m2) return { weeks: [], error: 'Nama bulan "' + m[4] + '" tidak dikenali.' };
    const y2 = m2 > cm + 1 ? cy - 1 : cy, y1 = m1 > m2 ? y2 - 1 : y2;
    weeks.push({ from: iso(y1, m1, +m[1]), to: iso(y2, m2, +m[3]), bays: Array(n).fill(null) });
  }
  let filled = 0;
  for (let i = hi + 1; i < lines.length; i++) {
    const raw = lines[i];
    const cells = raw.includes('\t') ? raw.split('\t').map(c => c.trim()) : raw.trim().split(/\s+/);
    let b, vals;
    if (/^bay$/i.test(cells[0])) { b = parseInt(cells[1], 10); vals = cells.slice(2); }
    else { b = parseInt(String(cells[0]).replace(/^bay\s*/i, ''), 10); vals = cells.slice(1); }
    if (isNaN(b) || b < 1 || b > n) continue;
    weeks.forEach((w, j) => {
      const t = String(vals[j] === undefined ? '' : vals[j]).trim().replace(',', '.'); if (t === '') return;
      const x = parseFloat(t); if (!isNaN(x) && x >= 0) { w.bays[b - 1] = x; filled++; }
    });
  }
  if (!filled) return { weeks: [], error: 'Tidak ada angka bay yang terbaca.' };
  return { weeks, filled };
}
async function floImportRun() {
  const $ = x => document.getElementById(x);
  const gh = $('floImpGh').value, res = floParseTable($('floImport').value, gh);
  if (!res.weeks.length) { showToast('Impor Gagal', res.error, 'error', 4500); return; }
  const info = res.weeks.map(w => repTgl(w.from) + ' – ' + repTgl(w.to) + ' (' + w.bays.filter(x => x !== null).length + ' bay)').join('\n');
  if (!confirm('Impor ' + res.weeks.length + ' minggu ke ' + gh + '?\n\n' + info + '\n\nMinggu yang sudah ada akan ditimpa (total panen & reject tetap).')) return;
  let ok = 0, queued = 0;
  for (const w of res.weeks) {
    const ex = floRows(gh).find(r => r.dari === w.from);
    const r = await floPush(floPayload(gh, w.from, w.to, w.bays, ex ? floNum(ex.pct) : null, ex ? floNum(ex.reject) : null, ex ? floNum(ex.panen) : null));
    if (r.synced) ok++; else queued++;
  }
  $('floImport').value = ''; if (!floEdit) $('floFrom').value = '';   // default form maju ke minggu berikutnya
  showToast('Impor Selesai 📥', res.weeks.length + ' minggu: ' + ok + ' masuk Sheet' + (queued ? ', ' + queued + ' antre (kirim otomatis saat online)' : '') + '.', queued ? 'info' : 'success', 5000);
  renderPolinasiTab();
}

// ---------- tarik panen & reject polinasi dari app Processing ----------
const FLO_PROC_URL = 'https://script.google.com/macros/s/AKfycby01ccuLNQv3dDbf916aLCofrDJuFzPsSHBH7ltQ_N_-iU1Dgpblrqq8JstNfyhHPsZMA/exec';
const FLO_PROC_KEY = 'AWB_PROCESSING_2026';

async function floProcPull() {
  const $ = x => document.getElementById(x);
  showLoadingOverlay('Menarik data Processing...');
  try {
    const res = await fetch(FLO_PROC_URL + '?action=pullPoli&key=' + encodeURIComponent(FLO_PROC_KEY));
    const j = await res.json();
    if (!j.ok) throw new Error(j.error || 'Gagal menarik data.');
    const rows = (j.data || []).map(r => ({ date: floDateIso(r.tgl) || String(r.tgl), gh: r.gh, panen: r.panen, reject: r.reject }))
      .filter(h => /^\d{4}-\d{2}-\d{2}$/.test(h.date))
      .sort((a, b) => a.date.localeCompare(b.date) || a.gh.localeCompare(b.gh));
    if (!rows.length) { showToast('Tidak Ada Data', 'Processing belum punya data panen GH 1 / GH 2.', 'error', 4000); return; }
    // isi kotak "tempel rekap panen" lalu pakai pratinjau yang sudah ada
    ['floRawBloom', 'floRawHarvest', 'floRawBloomTxt'].forEach(id => { $(id).value = ''; });
    $('floRawHarvestTxt').value = rows.map(h => [h.date, h.gh, Math.round(h.panen * 100) / 100, Math.round(h.reject * 100) / 100].join('\t')).join('\n');
    hideLoadingOverlay();
    await floRawPreview();
  } catch (err) {
    showToast('Gagal Menarik', friendlyErr(err), 'error', 5000);
  } finally {
    hideLoadingOverlay();
  }
}
