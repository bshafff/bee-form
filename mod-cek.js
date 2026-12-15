// mod-cek.js — Cek koloni (populasi + jadwal gula)

// ============================================
// CEK KOLONI: POPULASI (%) + JADWAL GULA
// ============================================

const CEK_FLAGS = ['Ratu terlihat', 'Ada telur/larva', 'Ulat lilin', 'Pakan/gula habis', 'Kepanasan', 'Terpapar semprot', 'Bergerombol di luar kotak'];
const CEK_FLAGS_BURUK = ['Ulat lilin', 'Pakan/gula habis', 'Kepanasan', 'Terpapar semprot', 'Bergerombol di luar kotak'];
const CEK_POP_QUICK = [100, 75, 50, 25, 10];
const CEK_SUHU_PANAS = 34;            // batas suhu (°C) yang dicatat sebagai petunjuk di analisis koloni berakhir
const CEK_TURUN_POIN = 20;            // penurunan populasi (poin) antar cek yang dianggap mencolok
const CEK_DEFAULTS = { gulaHari: 3, cekHari: 3, waspada: 60, ganti: 40 };

let cekEditId = null;
let cekEditExtra = {};
let cekEditKey = null;
let cekChartInstance = null;

function cekSettings() {
  try {
    const s = JSON.parse(localStorage.getItem('bee_cek_settings') || '{}');
    return { ...CEK_DEFAULTS, ...s };
  } catch (e) { return { ...CEK_DEFAULTS }; }
}

function cekLoadSettingsUI() {
  const s = cekSettings();
  document.getElementById('setGulaHari').value = s.gulaHari;
  document.getElementById('setCekHari').value = s.cekHari;
  document.getElementById('setWaspada').value = s.waspada;
  document.getElementById('setGanti').value = s.ganti;
}

function cekSaveSettings() {
  const num = (id, def, min, max) => {
    const n = parseInt(document.getElementById(id).value, 10);
    return (isNaN(n) || n < min || n > max) ? def : n;
  };
  const s = {
    gulaHari: num('setGulaHari', CEK_DEFAULTS.gulaHari, 1, 30),
    cekHari: num('setCekHari', CEK_DEFAULTS.cekHari, 1, 30),
    waspada: num('setWaspada', CEK_DEFAULTS.waspada, 1, 100),
    ganti: num('setGanti', CEK_DEFAULTS.ganti, 1, 100)
  };
  if (s.ganti > s.waspada) s.ganti = s.waspada;
  localStorage.setItem('bee_cek_settings', JSON.stringify(s));
  cekLoadSettingsUI();
  renderCekTab();
  showToast('Pengaturan Tersimpan ✓', 'Jadwal gula & ambang populasi diperbarui.', 'success', 2500);
}

function cekPop(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return isNaN(n) ? null : Math.max(0, Math.min(100, Math.round(n)));
}
function cekIsGula(v) { return /^(ya|y|1|true)$/i.test(String(v === undefined || v === null ? '' : v).trim()); }
function cekIso(n) { return new Date(n * 86400000).toISOString().slice(0, 10); }
function cekShort(str) { const m = String(str || '').match(/^\d{4}-(\d{2})-(\d{2})/); return m ? m[2] + '/' + m[1] : (str || '-'); }
function cekAgo(d) { return d === 0 ? 'hari ini' : d + ' hr lalu'; }
function cekWeekStart(str) { const n = dayNum(str); return isNaN(n) ? NaN : n - ((n + 3) % 7); } // Senin (hari ke-0 = Kamis)
function cekPopClass(p, set) { return p === null ? '' : (p <= set.ganti ? 'cek-pop-bad' : (p <= set.waspada ? 'cek-pop-warn' : 'cek-pop-ok')); }

// ---- Server: pastikan Apps Script sudah v5 sebelum kirim data cek ----
async function ensureServerVersion() {
  if (serverApiVersion >= 5) return serverApiVersion;
  try {
    const res = await fetch(scriptUrl);
    const j = await res.json();
    serverApiVersion = Number(j.qcVersion) || 0;
  } catch (e) { /* biarkan 0 */ }
  return serverApiVersion;
}

async function cekPost(payload) {
  const res = await fetch(scriptUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify(payload)
  });
  return res.json();
}

async function cekDropQueued(cid) {
  if (!cid) return;
  try {
    const q = await getQueuedData();
    for (const item of q) {
      if (item.type === 'cek' && item.data && item.data.cid === cid && item.data.action !== 'delete-row') {
        await deleteFromQueue(item.id);
      }
    }
  } catch (e) { console.error(e); }
}

function mergeCekFromServer(result) {
  if (!result || !Array.isArray(result.cek_koloni)) return;
  const sheet = result.cek_koloni.map(mapSheetRow);
  const localOnly = (localHistory.cek || []).filter(l => !String(l._localId || '').startsWith('sheet_'));
  const unsynced = localOnly.filter(loc => !sheet.some(sh =>
    sh.tanggal === loc.tanggal && sh.waktu === loc.waktu && sh.gh === loc.gh));
  localHistory.cek = [...sheet, ...unsynced];
}

// ---- Data cek: satu entri per kotak ----
function cekFlat() {
  const out = [];
  const key = r => (r.tanggal || '') + ' ' + (r.waktu || '');
  [...(localHistory.cek || [])].sort((a, b) => key(a).localeCompare(key(b))).forEach(r => {
    for (let i = 1; i <= QC_MAX_KOTAK; i++) {
      const pop = cekPop(r['kotak' + i + '_pop']);
      const gula = cekIsGula(r['kotak' + i + '_gula']);
      const tanda = String(r['kotak' + i + '_tanda'] || '').split(',').map(s => s.trim()).filter(Boolean);
      const catatan = String(r['kotak' + i + '_catatan'] || '').trim();
      if (pop === null && !gula && !tanda.length && !catatan) continue;
      out.push({ gh: r.gh, kotak: i, tanggal: r.tanggal, waktu: r.waktu, pop, gula, tanda, catatan });
    }
  });
  return out;
}

function cekState(flat, batches, gh, k, set, todayStr) {
  const b = batches.find(x => x.gh === gh && x.kotak === k && x.isLatest) || null;
  const kosong = !!(b && b.end);
  const aktif = (b && !b.end) ? b : null;
  let es = flat.filter(e => e.gh === gh && e.kotak === k);
  if (b && b.start) es = es.filter(e => e.tanggal >= b.start);

  const pops = es.filter(e => e.pop !== null);
  const lastPop = pops.length ? pops[pops.length - 1] : null;
  const prevPop = pops.length > 1 ? pops[pops.length - 2] : null;
  const delta = (lastPop && prevPop) ? lastPop.pop - prevPop.pop : null;
  const deltaHari = (lastPop && prevPop) ? daysBetween(prevPop.tanggal, lastPop.tanggal) : null;

  const gulas = es.filter(e => e.gula);
  const lastGula = gulas.length ? gulas[gulas.length - 1] : null;
  const gulaHari = lastGula ? daysBetween(lastGula.tanggal, todayStr) : null;

  const lastCek = es.length ? es[es.length - 1] : null;
  const cekHari = lastCek ? daysBetween(lastCek.tanggal, todayStr) : null;

  const umur = (aktif && aktif.umur !== null) ? aktif.umur : (es.length ? daysBetween(es[0].tanggal, todayStr) : null);

  const todayN = dayNum(todayStr);
  const buruk = [];
  es.filter(e => dayNum(e.tanggal) >= todayN - 7).forEach(e => e.tanda.forEach(t => {
    if (CEK_FLAGS_BURUK.includes(t) && !buruk.includes(t)) buruk.push(t);
  }));

  let gulaDue = false, gulaTelat = 0;
  if (!kosong) {
    if (gulaHari === null) { if (umur !== null && umur >= set.gulaHari) { gulaDue = true; gulaTelat = umur - set.gulaHari; } }
    else if (gulaHari >= set.gulaHari) { gulaDue = true; gulaTelat = gulaHari - set.gulaHari; }
  }

  return { gh, kotak: k, b, aktif, kosong, es, lastPop, delta, deltaHari, lastGula, gulaHari, lastCek, cekHari, umur, buruk, gulaDue, gulaTelat };
}

// ---- Render tab utama ----
let cekGhTab = 'GH 1';

function cekSetGhTab(gh) {
  cekGhTab = gh;
  renderCekTab();
  // Form ikut tab yang dipilih, selama belum ada isian
  if (!cekEditId && !draftHasContent('cek')) {
    document.getElementById('ghCek').value = gh;
    renderCekKotak(gh);
  }
}

function renderCekTab() {
  const box = document.getElementById('cekStatus');
  if (!box) return;
  const set = cekSettings();
  const flat = cekFlat();
  const batches = buildBatches();
  const todayStr = getLocalDate();

  const perhatian = [];
  const perluGula = [];
  let html = '';

  Object.keys(QC_KOTAK_PER_GH).forEach(gh => {
    html += `<div class="cek-list" data-gh="${gh}"${gh === cekGhTab ? '' : ' hidden'}>`;
    for (let k = 1; k <= QC_KOTAK_PER_GH[gh]; k++) {
      const s = cekState(flat, batches, gh, k, set, todayStr);

      if (kotakOpsional(gh, k) && !s.aktif) {
        html += `<div class="cek-line"><div class="cek-line-main"><b>Kotak ${k}</b><span class="cek-sub">Opsional, belum dipakai</span></div></div>`;
        continue;
      }

      if (s.kosong) {
        html += `<div class="cek-line bad"><div class="cek-line-main"><b>Kotak ${k}</b><span class="cek-late">Kosong, isi koloni baru di QC</span></div></div>`;
        continue;
      }

      const alasan = [];
      if (s.lastPop) {
        if (s.lastPop.pop <= set.ganti) alasan.push(`populasi ${s.lastPop.pop}% (di bawah ambang ganti)`);
        else if (s.lastPop.pop <= set.waspada) alasan.push(`populasi ${s.lastPop.pop}%`);
      }
      if (s.delta !== null && s.delta <= -CEK_TURUN_POIN) alasan.push(`turun ${-s.delta} poin dalam ${s.deltaHari} hr`);
      if (s.cekHari === null) { if (s.aktif && s.umur !== null && s.umur >= set.cekHari) alasan.push('belum pernah dicek'); }
      else if (s.cekHari > set.cekHari) alasan.push(`belum dicek ${s.cekHari} hr`);
      if (s.buruk.length) alasan.push(s.buruk.join(', ').toLowerCase());
      if (alasan.length) perhatian.push(`<b>${gh} K${k}</b>: ${alasan.join('; ')}`);
      if (s.gulaDue) perluGula.push(`${gh} K${k} (${s.gulaHari === null ? 'belum pernah' : (s.gulaTelat === 0 ? 'jadwal hari ini' : 'telat ' + s.gulaTelat + ' hr')})`);

      let cls = 'bt-green', popTxt = 'Belum ada %';
      if (s.lastPop) {
        const p = s.lastPop.pop;
        cls = p <= set.ganti ? 'bt-red' : (p <= set.waspada ? 'bt-orange' : 'bt-green');
        const tr = s.delta === null ? '' : (s.delta > 0 ? ` <span class="cek-trend-up">▲${s.delta}</span>` : (s.delta < 0 ? ` <span class="cek-trend-down">▼${-s.delta}</span>` : ''));
        popTxt = `${p}%${tr}`;
      } else { cls = ''; }

      let gulaTxt;
      if (s.gulaHari === null) gulaTxt = '<span class="cek-late">belum ada catatan gula</span>';
      else {
        const sisa = set.gulaHari - s.gulaHari;
        if (sisa > 0) gulaTxt = `${cekAgo(s.gulaHari)} · berikut ${sisa} hr lagi`;
        else if (sisa === 0) gulaTxt = `${cekAgo(s.gulaHari)} · <b>jadwal hari ini</b>`;
        else gulaTxt = `<span class="cek-late">telat ${-sisa} hr</span> (${cekAgo(s.gulaHari)})`;
      }

      const batchLine = s.aktif ? `Batch <b>${qcEsc(s.aktif.batch)}</b>${s.umur !== null ? ' · hari ke-' + s.umur : ''}` : '<span style="color:#888;">Belum ada batch di tab QC</span>';
      const cekTxt = s.lastCek ? `${cekShort(s.lastCek.tanggal)} (${cekAgo(s.cekHari)})` : 'belum pernah';
      const chips = s.buruk.map(t => `<span class="cek-chip">${qcEsc(t)}</span>`).join('');

      const lok = lokasiText(lokasiKotak(gh, k, s.aktif));
      const gulaRingkas = s.gulaHari === null ? '<span class="cek-late">Gula belum dicatat</span>'
        : (s.gulaDue ? `<span class="cek-late">${s.gulaTelat === 0 ? 'Gula hari ini' : 'Gula telat ' + s.gulaTelat + ' hr'}</span>`
          : `Gula ${set.gulaHari - s.gulaHari} hr lagi`);

      const tone = cls === 'bt-red' ? 'bad' : (cls === 'bt-orange' ? 'warn' : (cls ? 'good' : ''));
      html += `<div class="cek-line ${tone}">
        <details class="cek-line-main">
          <summary><b>Kotak ${k}</b><span class="cek-pop">${s.lastPop ? popTxt : '-'}</span><span class="cek-sugar">${gulaRingkas}</span>${chips}</summary>
          <div class="cek-info">
            ${s.aktif && s.aktif.koloni ? '<div>' + qcEsc(s.aktif.koloni) + '</div>' : ''}
            <div>${batchLine}</div>
            <div>Gula: ${gulaTxt}</div>
            <div>Cek: ${cekTxt}</div>
            <div>Lokasi: ${lok ? '<span class="bt-lok">' + lok + '</span>' : 'belum diisi'}</div>
          </div>
        </details>
        <button type="button" class="bt-btn" data-gh="${gh}" data-k="${k}">Catat</button>
      </div>`;
    }
    html += '</div>';
  });
  const tabs = Object.keys(QC_KOTAK_PER_GH).map(gh =>
    `<button type="button" class="cek-tab${gh === cekGhTab ? ' active' : ''}" onclick="cekSetGhTab('${gh}')">${gh}</button>`).join('');
  box.innerHTML = `<div class="cek-tabs">${tabs}</div>` + html;

  const sum = document.getElementById('cekSummary');
  if (perhatian.length) {
    sum.className = 'bt-summary warn';
    sum.innerHTML = `<details><summary>⚠️ ${perhatian.length} kotak perlu perhatian (lihat)</summary><div style="font-weight:500;font-size:13px;">${perhatian.join('<br>')}</div></details>`;
  } else if (flat.length) {
    sum.className = 'bt-summary ok';
    sum.textContent = '✅ Populasi & cek semua kotak masih dalam batas.';
  } else {
    sum.className = 'bt-summary ok';
    sum.textContent = 'Belum ada data cek. Catat cek pertama di bawah.';
  }

  const gs = document.getElementById('cekGulaSummary');
  if (perluGula.length) {
    gs.className = 'bt-summary warn';
    gs.innerHTML = `<details><summary>🍯 ${perluGula.length} kotak perlu gula (lihat)</summary><div style="font-weight:500;font-size:13px;">${perluGula.join('<br>')}</div></details>`;
  } else {
    gs.className = 'bt-summary ok';
    gs.textContent = '🍯 Jadwal gula aman (tiap ' + set.gulaHari + ' hari).';
  }

  renderCekCharts(flat);
  renderCekWeekly(flat, set);
  renderCekDiag(flat, batches, set);
  renderCekHistory(set);
  cekReportDefaults();
}

// ---- Grafik tren populasi ----
function renderCekCharts(flatArg) {
  const canvas = document.getElementById('cekChart');
  const note = document.getElementById('cekChartNote');
  if (!canvas) return;
  const flat = flatArg || cekFlat();
  const set = cekSettings();
  const gh = document.getElementById('cekGhFilter').value;
  const es = flat.filter(e => e.gh === gh && e.pop !== null);

  if (cekChartInstance) { cekChartInstance.destroy(); cekChartInstance = null; }
  if (typeof Chart === 'undefined') { note.textContent = 'Grafik belum bisa dimuat (Chart.js belum tersedia).'; return; }
  if (!es.length) { canvas.style.display = 'none'; note.textContent = 'Belum ada data % populasi untuk ' + gh + '.'; return; }
  canvas.style.display = 'block';
  note.textContent = '';

  const dates = [...new Set(es.map(e => e.tanggal))].sort();
  const colors = ['#2d5016', '#1565c0', '#ef6c00', '#6a1b9a', '#00838f', '#ad1457'];
  const datasets = [];
  for (let k = 1; k <= QC_KOTAK_PER_GH[gh]; k++) {
    const data = dates.map(d => {
      const x = es.filter(e => e.kotak === k && e.tanggal === d);
      return x.length ? x[x.length - 1].pop : null;
    });
    if (data.some(v => v !== null)) {
      datasets.push({ label: 'K' + k, data, borderColor: colors[k - 1], backgroundColor: colors[k - 1], tension: 0.25, spanGaps: true, pointRadius: 3, borderWidth: 2 });
    }
  }
  datasets.push({ label: 'Waspada', data: dates.map(() => set.waspada), borderColor: '#f9a825', borderDash: [6, 4], pointRadius: 0, borderWidth: 1.5, fill: false });
  datasets.push({ label: 'Ganti', data: dates.map(() => set.ganti), borderColor: '#c62828', borderDash: [6, 4], pointRadius: 0, borderWidth: 1.5, fill: false });

  cekChartInstance = new Chart(canvas, {
    type: 'line',
    data: { labels: dates.map(cekShort), datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { y: { min: 0, max: 100, title: { display: true, text: 'Populasi (%)' } } },
      plugins: { legend: { position: 'bottom' }, title: { display: true, text: 'Populasi koloni ' + gh } }
    }
  });
}

// ---- Rekap mingguan ----
function renderCekWeekly(flat, set) {
  const body = document.getElementById('cekWeekBody');
  const ws0 = cekWeekStart(getLocalDate());
  const rows = [];
  for (let w = 0; w < 6; w++) {
    const wsN = ws0 - 7 * w, weN = wsN + 6;
    const inW = d => { const n = dayNum(d); return n >= wsN && n <= weN; };
    Object.keys(QC_KOTAK_PER_GH).forEach(gh => {
      const es = flat.filter(e => e.gh === gh && inW(e.tanggal));
      const pops = es.filter(e => e.pop !== null).map(e => e.pop);
      const gulaDates = new Set(es.filter(e => e.gula).map(e => e.tanggal));
      const kj = (localHistory.kunjungan || []).filter(r => r.gh === gh && inW(r.tanggal));
      if (!pops.length && !gulaDates.size && !kj.length) return;
      const avgPop = pops.length ? Math.round(pops.reduce((t, v) => t + v, 0) / pops.length) : null;
      const kjTotal = kj.reduce((t, r) => t + getTotalPerItem(r), 0);
      rows.push(`<tr>
        <td>${cekShort(cekIso(wsN))}–${cekShort(cekIso(weN))}</td>
        <td>${gh}</td>
        <td>${avgPop !== null ? `<span class="${cekPopClass(avgPop, set)}">${avgPop}%</span>` : '-'}</td>
        <td>${gulaDates.size || '-'}</td>
        <td>${kj.length ? (kjTotal / kj.length).toFixed(1) + ' <span style="color:#888;">(' + kj.length + ' sesi)</span>' : '-'}</td>
      </tr>`);
    });
  }
  body.innerHTML = rows.length ? rows.join('') : '<tr><td colspan="5" class="history-empty">Belum ada data 6 minggu terakhir.</td></tr>';
}

// ---- Petunjuk koloni berakhir ----
function cekDiagnose(b, flat, set) {
  const out = [];
  const es = flat.filter(e => e.gh === b.gh && e.kotak === b.kotak && e.tanggal >= b.start && e.tanggal <= b.end);
  const pops = es.filter(e => e.pop !== null);
  if (pops.length) {
    const last = pops[pops.length - 1];
    const peak = pops.reduce((m, e) => e.pop > m.pop ? e : m, pops[0]);
    out.push(`Populasi terakhir ${last.pop}% (${daysBetween(last.tanggal, b.end)} hr sebelum berakhir)`);
    if (peak.pop - last.pop >= CEK_TURUN_POIN) out.push(`Turun dari ${peak.pop}% (${cekShort(peak.tanggal)})`);
  } else {
    out.push('<span style="color:#888;">Tidak ada data % populasi</span>');
  }

  const gulas = es.filter(e => e.gula);
  if (gulas.length) {
    const d = daysBetween(gulas[gulas.length - 1].tanggal, b.end);
    out.push(`Gula terakhir ${d} hr sebelum berakhir${d > set.gulaHari ? ' <span class="cek-late">(lewat jadwal)</span>' : ''}`);
  } else {
    out.push('<span class="cek-late">Tidak ada catatan gula</span>');
  }

  const endN = dayNum(b.end);
  const kj = (localHistory.kunjungan || []).filter(r => r.gh === b.gh && dayNum(r.tanggal) >= endN - 3 && dayNum(r.tanggal) <= endN);
  const sem = kj.filter(r => String(r.kejadian || '').includes('Habis semprot')).map(r => r.tanggal).sort();
  if (sem.length) out.push(`Habis semprot ${daysBetween(sem[sem.length - 1], b.end)} hr sebelumnya`);
  const temps = kj.filter(r => dayNum(r.tanggal) >= endN - 2).map(r => normalizeSuhu(r.suhu)).filter(x => x !== '');
  if (temps.length && Math.max(...temps) >= CEK_SUHU_PANAS) out.push(`Suhu maks ${Math.max(...temps)}°C (≥${CEK_SUHU_PANAS}°C)`);

  const buruk = [];
  es.filter(e => dayNum(e.tanggal) >= endN - 7).forEach(e => e.tanda.forEach(t => {
    if (CEK_FLAGS_BURUK.includes(t) && !buruk.includes(t)) buruk.push(t);
  }));
  const chips = buruk.map(t => `<span class="cek-chip">${qcEsc(t)}</span>`).join('');

  return out.map(x => `<div>${x}</div>`).join('') + (chips ? `<div>${chips}</div>` : '');
}

function renderCekDiag(flat, batches, set) {
  const body = document.getElementById('cekDiagBody');
  const ended = batches.filter(b => b.end && b.start)
    .sort((a, b) => (b.end || '').localeCompare(a.end || '')).slice(0, 12);
  body.innerHTML = ended.length ? ended.map(b => `<tr>
      <td><b>${b.gh}</b> K${b.kotak}<br>${qcEsc(b.batch)}${b.koloni ? '<br>' + qcEsc(b.koloni) : ''}</td>
      <td>${b.umur !== null ? b.umur + ' hr' : '-'}</td>
      <td>${qcEsc(b.penyebab || 'Selesai')}<br><span style="color:#888;">${cekShort(b.end)}</span></td>
      <td class="cek-hint-list">${cekDiagnose(b, flat, set)}</td>
    </tr>`).join('') : '<tr><td colspan="4" class="history-empty">Belum ada koloni yang berakhir.</td></tr>';
}

// ---- Riwayat ----
function renderCekHistory(set) {
  const body = document.getElementById('cekHistoryBody');
  const rows = [...(localHistory.cek || [])].sort((a, b) =>
    ((b.tanggal || '') + (b.waktu || '')).localeCompare((a.tanggal || '') + (a.waktu || ''))).slice(0, 15);
  body.innerHTML = rows.length ? rows.map(r => {
    const parts = [];
    for (let i = 1; i <= QC_MAX_KOTAK; i++) {
      const pop = cekPop(r['kotak' + i + '_pop']);
      const gula = cekIsGula(r['kotak' + i + '_gula']);
      const tanda = String(r['kotak' + i + '_tanda'] || '').split(',').map(s => s.trim()).filter(t => CEK_FLAGS_BURUK.includes(t));
      const cat = String(r['kotak' + i + '_catatan'] || '').trim();
      if (pop === null && !gula && !tanda.length && !cat) continue;
      parts.push(`K${i}${pop !== null ? ' <span class="' + cekPopClass(pop, set) + '">' + pop + '%</span>' : ''}${gula ? ' 🍯' : ''}${tanda.length ? ' ⚠️' : ''}`);
    }
    const badge = r._syncedToSheet
      ? '<span style="color:#2e7d32;font-size:9px;font-weight:700;">● SHEET</span>'
      : '<span style="color:#e65100;font-size:9px;font-weight:700;">● LOCAL</span>';
    return `<tr>
      <td>${qcEsc(r.tanggal || '-')}<br>${qcEsc(r.waktu || '')}<br>${badge}</td>
      <td>${qcEsc(r.gh || '-')}</td>
      <td style="font-size:12px;line-height:1.6;">${parts.join(' · ') || '-'}${mediaBadge('cek', r) ? '<br>' + mediaBadge('cek', r) : ''}</td>
      <td style="text-align:center;white-space:nowrap;">
        <button class="history-btn" style="background:#ecfccb;color:#365314;" title="Laporan PDF tanggal ini" onclick="cekReportQuick('${r.tanggal}','${r.gh}')">📄</button>
        <button class="history-btn history-btn-edit" onclick="cekEdit('${r._localId}')">✏️</button>
        <button class="history-btn history-btn-delete" onclick="cekDelete('${r._localId}')">🗑️</button>
      </td>
    </tr>`;
  }).join('') : '<tr><td colspan="4" class="history-empty">Belum ada riwayat cek.</td></tr>';
}

// ---- Form ----
function renderCekKotak(gh, values) {
  const box = document.getElementById('cekKotakList');
  const n = QC_KOTAK_PER_GH[gh] || 0;
  mediaInit('cek', values);
  if (!n) { box.innerHTML = '<div class="qc-hint">Pilih GH dulu untuk menampilkan kotak.</div>'; return; }
  const batches = buildBatches();
  const v = values || {};
  let html = '';
  for (let i = 1; i <= n; i++) {
    const b = batches.find(x => x.gh === gh && x.kotak === i && x.isLatest && !x.end);
    const sub = b ? `Batch ${qcEsc(b.batch)}${b.koloni ? ' · ' + qcEsc(b.koloni) : ''}${b.umur !== null ? ' · hari ke-' + b.umur : ''}` : '';
    const pop = cekPop(v['kotak' + i + '_pop']);
    const gula = cekIsGula(v['kotak' + i + '_gula']);
    const tanda = String(v['kotak' + i + '_tanda'] || '').split(',').map(s => s.trim());
    let lok = { zona: String(v['kotak' + i + '_zona'] ?? '').trim(), bay: String(v['kotak' + i + '_bay'] ?? '').trim(), sumber: 'form' };
    const lokOwn = !!(lok.zona || lok.bay);   // edit cek yang memang mencatat pindah lokasi
    if (!lokOwn) lok = lokasiKotak(gh, i, b);
    const bayMax = Math.max(GH_BAY_COUNT[gh] || 10, parseInt(lok.bay) || 0);
    const srcTxt = lok.sumber === 'cek' ? `dipindah ke sini (cek ${cekShort(lok.tanggal)}) — ubah kalau dipindah lagi` : (lok.sumber === 'qc' ? 'lokasi dari QC — ubah kalau dipindah' : (lok.sumber === 'awal' ? 'data awal — ubah kalau dipindah' : ''));
    const lokHtml = `<div class="cek-lok">📍
        <select id="cek-zona-${i}" data-def="${lokOwn ? '' : lok.zona}"><option value="">Zona</option>${['1', '2'].map(z => `<option value="${z}" ${lok.zona === z ? 'selected' : ''}>Zona ${z}</option>`).join('')}</select>
        <select id="cek-bay-${i}" data-def="${lokOwn ? '' : lok.bay}"><option value="">Bay</option>${Array.from({ length: bayMax }, (_, x) => String(x + 1)).map(n => `<option value="${n}" ${lok.bay === n ? 'selected' : ''}>Bay ${n}</option>`).join('')}</select>
        <span class="cek-lok-src">${srcTxt}</span>
      </div>`;
    html += `<div class="cek-item" data-k="${i}">
      <div class="cek-title">Kotak ${i} <span class="cek-sub">${sub}</span></div>
      <div class="cek-row">
        <input type="number" class="cek-pop-input" id="cek-pop-${i}" min="0" max="100" step="5" inputmode="numeric" placeholder="–" value="${pop === null ? '' : pop}">
        <span class="cek-pct">%</span>
        ${CEK_POP_QUICK.map(q => `<button type="button" class="cek-quick" data-k="${i}" data-v="${q}">${q}</button>`).join('')}
      </div>
      <div class="cek-row"><label class="cek-gula"><input type="checkbox" id="cek-gula-${i}" ${gula ? 'checked' : ''}> 🍯 Dikasih gula</label></div>
      <details class="cek-extra"${tanda.some(Boolean) || lokOwn || v['kotak' + i + '_catatan'] || v['kotak' + i + '_foto'] || v['kotak' + i + '_video'] ? ' open' : ''}>
      <summary>Tanda, foto, lokasi, catatan</summary>
      ${lokHtml}
      <div class="qc-flags cek-flags" id="cek-flags-${i}">${CEK_FLAGS.map(f => `<label><input type="checkbox" value="${qcEsc(f)}" ${tanda.includes(f) ? 'checked' : ''}> ${qcEsc(f)}</label>`).join('')}</div>
      ${mediaBlockHtml('cek', i, true)}
      <input type="text" class="cek-cat" id="cek-cat-${i}" style="margin-top:8px;" placeholder="Catatan kotak ${i} (opsional)" value="${qcEsc(v['kotak' + i + '_catatan'] || '')}">
      </details>
    </div>`;
  }
  box.innerHTML = '<button type="button" class="cek-allsugar" onclick="cekGulaSemua()">🍯 Centang gula semua kotak</button>' + html;
}

function cekGulaSemua() {
  const gh = document.getElementById('ghCek').value;
  const batches = buildBatches();
  document.querySelectorAll('#cekKotakList .cek-item').forEach(el => {
    const k = parseInt(el.dataset.k, 10);
    const aktif = batches.some(x => x.gh === gh && x.kotak === k && x.isLatest && !x.end);
    if (kotakOpsional(gh, k) && !aktif) return;
    const c = document.getElementById('cek-gula-' + k);
    c.checked = true;
    c.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

function collectCek(gh) {
  const n = QC_KOTAK_PER_GH[gh] || 0;
  const fields = {};
  let filled = 0;
  for (let i = 1; i <= QC_MAX_KOTAK; i++) {
    let pop = '', gula = '', tanda = '', cat = '';
    if (i <= n) {
      const p = cekPop(document.getElementById('cek-pop-' + i).value.trim());
      pop = p === null ? '' : p;
      gula = document.getElementById('cek-gula-' + i).checked ? 'Ya' : '';
      tanda = [...document.querySelectorAll('#cek-flags-' + i + ' input:checked')].map(x => x.value).join(', ');
      cat = document.getElementById('cek-cat-' + i).value.trim();
    }
    fields['kotak' + i + '_pop'] = pop;
    fields['kotak' + i + '_gula'] = gula;
    fields['kotak' + i + '_tanda'] = tanda;
    fields['kotak' + i + '_catatan'] = cat;
    const zEl = document.getElementById('cek-zona-' + i), bEl = document.getElementById('cek-bay-' + i);
    // Lokasi hanya dicatat kalau DIUBAH dari default (artinya koloni dipindah)
    const pindah = i <= n && zEl && bEl && (zEl.value !== (zEl.dataset.def || '') || bEl.value !== (bEl.dataset.def || ''));
    fields['kotak' + i + '_zona'] = pindah ? zEl.value : '';
    fields['kotak' + i + '_bay'] = pindah ? bEl.value : '';
    const foto = i <= n ? mediaPayload('cek', i, 'image') : '';
    const video = i <= n ? mediaPayload('cek', i, 'video') : '';
    fields['kotak' + i + '_foto'] = foto;
    fields['kotak' + i + '_video'] = video;
    if (pop !== '' || gula || tanda || cat || foto || video || fields['kotak' + i + '_zona'] || fields['kotak' + i + '_bay']) filled++;
  }
  return { fields, filled };
}

function showStatusCek(msg, type) {
  const el = document.getElementById('statusCek');
  el.textContent = msg;
  el.className = 'status ' + type;
}

function resetFormCek() {
  document.getElementById('cekForm').reset();
  document.getElementById('tanggalCek').value = getLocalDate();
  document.getElementById('waktuCek').value = nowHHMM();
  cekEditId = null; cekEditExtra = {}; cekEditKey = null;
  document.getElementById('editIndicatorCek').classList.remove('show');
  const btn = document.getElementById('submitBtnCek');
  btn.textContent = 'Kirim';
  btn.disabled = false;
  document.getElementById('statusCek').className = 'status';
  renderCekKotak('');
}

function cekPrefill(gh, k) {
  if (draftHasContent('cek') && !confirm('Ada isian cek yang belum terkirim. Ganti dengan form baru untuk kotak ini?')) return;
  resetFormCek();
  document.getElementById('cekFormBox').open = true;
  document.getElementById('ghCek').value = gh;
  renderCekKotak(gh);
  document.getElementById('cekFormBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
  const inp = document.getElementById('cek-pop-' + k);
  if (inp) setTimeout(() => inp.focus({ preventScroll: true }), 350);
  draftSchedule('cek', true, 100);
}

function cekEdit(localId) {
  activateTab('tab-cek');
  const d = (localHistory.cek || []).find(x => x._localId === localId);
  if (!d) return;
  cekEditId = localId;
  cekEditKey = { tanggal: d.tanggal || '', waktu: (d._waktuRaw !== undefined ? d._waktuRaw : d.waktu) || '', gh: d.gh || '' };
  cekEditExtra = { cid: d.cid || '' };
  document.getElementById('cekFormBox').open = true;
  document.getElementById('tanggalCek').value = d.tanggal || getLocalDate();
  document.getElementById('waktuCek').value = d.waktu || '';
  document.getElementById('ghCek').value = d.gh || '';
  document.getElementById('catatanCek').value = d.catatan || '';
  renderCekKotak(d.gh || '', d);
  document.getElementById('editIndicatorCek').classList.add('show');
  document.getElementById('submitBtnCek').textContent = 'Update Data';
  document.getElementById('cekFormBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
  showToast('Mode Edit ✏️', 'Ubah data lalu klik Update.', 'info', 2500);
  draftSchedule('cek', true, 100);
}

async function cekDelete(localId) {
  const d = (localHistory.cek || []).find(x => x._localId === localId);
  if (!d) return;
  if (!confirm(`Hapus cek tanggal ${d.tanggal} ${d.waktu || ''} (${d.gh})?`)) return;

  if (!d._syncedToSheet) {
    await cekDropQueued(d.cid);
    deleteLocalHistory('cek', localId);
    updateQueueBadge();
    renderCekTab();
    showToast('Data Dihapus 🗑️', 'Data lokal dihapus.', 'success', 3000);
    return;
  }

  if (!isAuthenticated || !scriptUrl || !navigator.onLine) {
    showToast('Perlu Online', 'Data ini sudah ada di Sheet. Hapus saat online supaya tidak muncul lagi.', 'error', 5000);
    return;
  }

  showLoadingOverlay('Menghapus data dari Google Sheet...');
  try {
    if ((await ensureServerVersion()) < 5) throw new Error('Apps Script di server masih versi lama (belum deploy v5).');
    const result = await cekPost({
      sheet: 'cek_koloni', action: 'delete-row',
      tanggal: d.tanggal, waktu: (d._waktuRaw !== undefined ? d._waktuRaw : d.waktu), gh: d.gh
    });
    if (result.status === 'error') throw new Error(result.message || 'Gagal menghapus.');
    deleteLocalHistory('cek', localId);
    hideLoadingOverlay();
    renderCekTab();
    showToast('Data Dihapus 🗑️', result.status === 'not_found' ? 'Sudah tidak ada di Sheet.' : 'Cek berhasil dihapus.', 'success', 3500);
  } catch (err) {
    hideLoadingOverlay();
    showToast('Gagal Hapus', friendlyErr(err), 'error', 5000);
  }
}

document.getElementById('ghCek').addEventListener('change', e => renderCekKotak(e.target.value));

document.getElementById('cekKotakList').addEventListener('click', e => {
  const q = e.target.closest('.cek-quick');
  if (!q) return;
  document.getElementById('cek-pop-' + q.dataset.k).value = q.dataset.v;
});

document.getElementById('cekFormBox').addEventListener('toggle', e => {
  const sel = document.getElementById('ghCek');
  if (e.target.open && !sel.value) { sel.value = cekGhTab; renderCekKotak(cekGhTab); }
});

document.getElementById('cekStatus').addEventListener('click', e => {
  const btn = e.target.closest('.bt-btn');
  if (!btn) return;
  cekPrefill(btn.dataset.gh, parseInt(btn.dataset.k, 10));
});

document.getElementById('cekForm').addEventListener('submit', async e => {
  e.preventDefault();
  const gh = document.getElementById('ghCek').value;
  const tanggal = document.getElementById('tanggalCek').value;
  const waktu = document.getElementById('waktuCek').value;
  if (!gh) { showStatusCek('Pilih greenhouse dulu.', 'error'); return; }

  const { fields, filled } = collectCek(gh);
  if (!filled) { showStatusCek('Isi minimal satu kotak (populasi, gula, tanda, catatan, foto, atau video).', 'error'); return; }
  if (mediaTotalMB(fields) > MEDIA_MAX_TOTAL_MB) {
    showStatusCek(`Foto/video terlalu besar (${mediaTotalMB(fields).toFixed(0)} MB). Kurangi atau kirim bertahap (maks ${MEDIA_MAX_TOTAL_MB} MB).`, 'error');
    return;
  }

  const isEdit = !!cekEditId;
  const clash = (localHistory.cek || []).some(x => x._localId !== cekEditId && x.tanggal === tanggal && x.waktu === waktu && x.gh === gh);
  if (clash) { showStatusCek(`Sudah ada cek ${gh} jam ${waktu} di tanggal ini. Ubah jamnya, atau edit data yang lama.`, 'error'); return; }

  const existing = isEdit ? (localHistory.cek || []).find(x => x._localId === cekEditId) : null;
  const formData = {
    sheet: 'cek_koloni',
    action: (isEdit && existing && existing._syncedToSheet) ? 'update' : 'submit',
    tanggal, waktu, gh,
    catatan: document.getElementById('catatanCek').value.trim(),
    cid: (isEdit && cekEditExtra.cid) ? cekEditExtra.cid : newCid(),
    ...fields
  };
  if (isEdit && cekEditKey) {
    formData.oldTanggal = cekEditKey.tanggal;
    formData.oldWaktu = cekEditKey.waktu;
    formData.oldGh = cekEditKey.gh;
  }
  if (isEdit && existing && !existing._syncedToSheet) await cekDropQueued(formData.cid);

  const btn = document.getElementById('submitBtnCek');
  btn.disabled = true;
  showStatusCek(isEdit ? 'Mengupdate...' : 'Menyimpan...', 'loading');

  let synced = false;
  try {
    if (isAuthenticated && scriptUrl && navigator.onLine) {
      if ((await ensureServerVersion()) < 5) throw new Error('Apps Script di server masih versi lama (belum deploy v5).');
      if (mediaNeedsNewApi(formData) && !(await mediaApiOk())) throw new Error(MEDIA_API_ERR);
      showStatusCek(mediaHasNew(formData) ? 'Mengunggah foto/video & data...' : (isEdit ? 'Mengupdate...' : 'Menyimpan...'), 'loading');
      let result = await cekPost(formData);
      if (formData.action === 'update' && result.status === 'not_found') {
        formData.action = 'submit';
        result = await cekPost(formData);
      }
      if (result.status === 'error') throw new Error(result.message || 'Gagal');
      if (result.sheet !== 'cek_koloni') throw new Error('Apps Script di server masih versi lama (belum deploy v5).');
      synced = true;
      showStatusCek(isEdit ? '✓ Cek berhasil diupdate!' : '✓ Cek tersimpan di Sheet.', 'success');
      showToast(isEdit ? 'Update Berhasil! ✏️' : 'Cek Tersimpan! ✓', 'Data cek koloni masuk ke Sheet.', 'success', 3500);
    } else {
      await saveToQueue(formData, 'cek');
      showStatusCek('📥 Tersimpan lokal. Auto-sync akan kirim otomatis.', 'info');
    }
  } catch (err) {
    console.error(err);
    await saveToQueue(formData, 'cek');
    showStatusCek('⚠️ Belum masuk Sheet: ' + friendlyErr(err) + ' (tersimpan lokal)', 'error');
  }

  const rec = mediaStrip(formData);
  delete rec.oldTanggal; delete rec.oldWaktu; delete rec.oldGh;
  if (isEdit) updateLocalHistory('cek', cekEditId, rec, synced);
  else addLocalHistory('cek', rec, synced);

  updateQueueBadge();
  const keepMsg = document.getElementById('statusCek').textContent;
  const keepCls = document.getElementById('statusCek').className;
  draftClear('cek');
  resetFormCek();
  showStatusCek(keepMsg, keepCls.replace('status ', ''));
  renderCekTab();
});

cekLoadSettingsUI();
resetFormCek();
