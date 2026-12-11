// mod-media.js — foto/video multi (dipakai QC & Cek) + lightbox

// ============================================
// MEDIA (FOTO / VIDEO) MULTI — dipakai QC & Cek
// ============================================
const MEDIA_MAX_FOTO = 8;        // per kotak
const MEDIA_MAX_VIDEO = 3;       // per kotak
const MEDIA_MAX_VIDEO_MB = 15;   // per file video
const MEDIA_MAX_TOTAL_MB = 35;   // total satu kali kirim
const MEDIA_MIN_API = 8;         // versi Apps Script yang paham foto jamak, video, lokasi kotak (QC & Cek), Bay 11
const mediaState = { qc: {}, cek: {} };

function mediaParse(v) {
  if (Array.isArray(v)) return v.map(x => String(x || '').trim()).filter(Boolean);
  if (v === undefined || v === null) return [];
  return String(v).split(/[\s,|]+/).filter(Boolean);
}

function mediaInit(ns, values) {
  values = values || {};
  const old = mediaState[ns] || {};
  Object.values(old).forEach(o => ['image', 'video'].forEach(k => (o[k] || []).forEach(m => m.obj && URL.revokeObjectURL(m.obj))));
  mediaState[ns] = {};
  for (let i = 1; i <= QC_MAX_KOTAK; i++) {
    const only = key => mediaParse(values[`kotak${i}_${key}`]).filter(u => /^https?:/.test(u)).map(src => ({ src }));
    mediaState[ns][i] = { image: only('foto'), video: only('video') };
  }
}

function mediaDriveId(u) {
  const m = String(u).match(/\/d\/([\w-]+)/) || String(u).match(/[?&]id=([\w-]+)/);
  return m ? m[1] : '';
}

function mediaThumb(m, kind) {
  if (m.src.startsWith('data:')) return kind === 'image' ? m.src : '';
  const id = mediaDriveId(m.src);
  return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w240` : '';
}

function mediaReadFile(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Gagal membaca file'));
    r.readAsDataURL(file);
  });
}

function mediaGridHtml(ns, i) {
  const st = mediaState[ns][i];
  const tile = (m, kind, idx) => {
    const th = mediaThumb(m, kind);
    let inner = '';
    if (kind === 'video' && m.obj) inner = `<video src="${m.obj}#t=0.1" muted playsinline preload="metadata"></video>`;
    else if (th) inner = `<img src="${qcEsc(th)}" alt="" loading="lazy">`;
    const play = kind === 'video' ? '<span class="mdx-play">▶</span>' : '';
    return `<div class="mdx-t ${kind}" onclick="mediaViewForm('${ns}',${i},'${kind}',${idx})">${inner}${play}` +
           `<button type="button" class="mdx-x" onclick="event.stopPropagation();mediaRemove('${ns}',${i},'${kind}',${idx})">✕</button></div>`;
  };
  return st.image.map((m, x) => tile(m, 'image', x)).join('') + st.video.map((m, x) => tile(m, 'video', x)).join('');
}

function mediaCountText(ns, i) {
  const st = mediaState[ns][i];
  const parts = [];
  if (st.image.length) parts.push(`📷 ${st.image.length}`);
  if (st.video.length) parts.push(`🎬 ${st.video.length}`);
  return parts.join(' · ');
}

function mediaBlockHtml(ns, i, withVideo) {
  // capture="environment" -> langsung buka kamera belakang HP; tanpa capture -> pilih dari galeri (boleh banyak)
  const inp = (kind, cam) => `<input type="file" accept="${kind}/*" ${cam ? 'capture="environment"' : 'multiple'} hidden onchange="mediaPick('${ns}',${i},'${kind === 'image' ? 'image' : 'video'}',this)">`;
  return `<div class="mdx" id="${ns}-mdx-${i}">
    <div class="mdx-bar">
      <label class="qc-foto-btn">📸 Ambil foto${inp('image', true)}</label>
      <label class="qc-foto-btn">🖼️ Galeri${inp('image', false)}</label>
      ${withVideo ? `<label class="qc-foto-btn">🎥 Rekam video${inp('video', true)}</label>
      <label class="qc-foto-btn">🎞️ Video galeri${inp('video', false)}</label>` : ''}
      <span class="mdx-count" id="${ns}-mdx-count-${i}">${mediaCountText(ns, i)}</span>
    </div>
    <div class="mdx-grid" id="${ns}-mdx-grid-${i}">${mediaGridHtml(ns, i)}</div>
  </div>`;
}

function mediaRefresh(ns, i) {
  draftSchedule(ns, true, 300);
  const g = document.getElementById(`${ns}-mdx-grid-${i}`);
  const c = document.getElementById(`${ns}-mdx-count-${i}`);
  if (g) g.innerHTML = mediaGridHtml(ns, i);
  if (c) c.textContent = mediaCountText(ns, i);
}

async function mediaPick(ns, i, kind, input) {
  const files = [...(input.files || [])];
  input.value = '';
  if (!files.length) return;
  const list = mediaState[ns][i][kind];
  const max = kind === 'image' ? MEDIA_MAX_FOTO : MEDIA_MAX_VIDEO;
  let gagal = 0, besar = 0, penuh = false;
  for (const file of files) {
    if (list.length >= max) { penuh = true; break; }
    try {
      if (kind === 'image') {
        list.push({ src: await qcCompressImage(file) });
      } else {
        if (file.size > MEDIA_MAX_VIDEO_MB * 1024 * 1024) { besar++; continue; }
        list.push({ src: await mediaReadFile(file), obj: URL.createObjectURL(file) });
      }
    } catch (err) { gagal++; }
    mediaRefresh(ns, i);
  }
  mediaRefresh(ns, i);
  if (penuh) showToast('Sudah Maksimal', `Maksimal ${max} ${kind === 'image' ? 'foto' : 'video'} per kotak.`, 'info', 3000);
  if (besar) showToast('Video Terlalu Besar', `Maksimal ${MEDIA_MAX_VIDEO_MB} MB per video. Rekam lebih pendek (±10 detik) atau turunkan resolusi kamera ke 720p.`, 'error', 5000);
  if (gagal) showToast('Gagal Baca File', `${gagal} file tidak bisa dibaca.`, 'error', 3500);
}

function mediaRemove(ns, i, kind, idx) {
  const list = mediaState[ns][i][kind];
  const m = list[idx];
  if (!m) return;
  if (m.obj) URL.revokeObjectURL(m.obj);
  list.splice(idx, 1);
  mediaRefresh(ns, i);
}

// ---- Payload / riwayat ----
function mediaPayload(ns, i, kind) {
  const arr = mediaState[ns][i][kind].map(m => m.src);
  return arr.length === 0 ? '' : (arr.length === 1 ? arr[0] : arr);
}

function mediaItemsOf(v) { return Array.isArray(v) ? v : (v ? [v] : []); }

function mediaStrip(fd) {
  const c = { ...fd };
  Object.keys(c).forEach(k => {
    if (!/^kotak\d_(foto|video)$/.test(k)) return;
    const v = c[k];
    if (Array.isArray(v)) c[k] = v.map(x => String(x).startsWith('data:') ? 'local' : x).join('\n');
    else if (typeof v === 'string' && v.startsWith('data:')) c[k] = 'local';
  });
  return c;
}
function qcStripFoto(fd) { return mediaStrip(fd); }

function mediaHasNew(fd) {
  return Object.keys(fd).some(k => /^kotak\d_(foto|video)$/.test(k) && mediaItemsOf(fd[k]).some(x => String(x).startsWith('data:')));
}

function mediaTotalMB(fd) {
  let n = 0;
  Object.keys(fd).forEach(k => {
    if (/^kotak\d_(foto|video)$/.test(k)) mediaItemsOf(fd[k]).forEach(x => { if (String(x).startsWith('data:')) n += String(x).length; });
  });
  return n / 1048576;
}

// Apps Script lama (< v6) tidak paham foto jamak / video → jangan kirim, simpan di antrean saja
function mediaNeedsNewApi(fd) {
  fd = fd || {};
  if (fd.sheet === 'kunjungan' && (parseInt(fd.bay11) || 0) > 0) return true;
  return Object.keys(fd).some(k => {
    if ((fd.sheet === 'cek_koloni' || fd.sheet === 'qc') && /^kotak\d_(zona|bay)$/.test(k)) return !!fd[k];
    if (!/^kotak\d_(foto|video)$/.test(k)) return false;
    const v = fd[k];
    if (!v || (Array.isArray(v) && !v.length)) return false;
    if (fd.sheet === 'cek_koloni') return true;
    return /_video$/.test(k) || Array.isArray(v);
  });
}

async function mediaApiOk() {
  if (serverApiVersion >= MEDIA_MIN_API) return true;
  try {
    const res = await fetch(scriptUrl);
    const j = await res.json();
    serverApiVersion = Number(j.qcVersion) || 0;
  } catch (e) { /* biarkan */ }
  return serverApiVersion >= MEDIA_MIN_API;
}
const MEDIA_API_ERR = 'Apps Script belum versi 8 (foto jamak, video, lokasi kotak, Bay 11). Update script lalu deploy.';

// ---- Hitung & lihat di riwayat ----
function mediaCounts(rec) {
  let img = 0, vid = 0;
  for (let i = 1; i <= QC_MAX_KOTAK; i++) {
    img += mediaParse(rec[`kotak${i}_foto`]).length;
    vid += mediaParse(rec[`kotak${i}_video`]).length;
  }
  return { img, vid };
}

function mediaRecordItems(rec) {
  const out = [];
  for (let i = 1; i <= QC_MAX_KOTAK; i++) {
    mediaParse(rec[`kotak${i}_foto`]).filter(u => /^https?:/.test(u)).forEach(src => out.push({ kind: 'image', src, label: `Kotak ${i}` }));
    mediaParse(rec[`kotak${i}_video`]).filter(u => /^https?:/.test(u)).forEach(src => out.push({ kind: 'video', src, label: `Kotak ${i}` }));
  }
  return out;
}

function mediaBadge(type, rec) {
  const c = mediaCounts(rec);
  if (!c.img && !c.vid) return '';
  const txt = (c.img ? '📷' + c.img : '') + (c.vid ? ' 🎬' + c.vid : '');
  return mediaRecordItems(rec).length
    ? `<span class="mdx-badge" onclick="mediaViewRecord('${type}','${rec._localId}')">${txt.trim()}</span>`
    : `<span class="mdx-badge off" title="Belum terkirim ke Sheet">${txt.trim()}</span>`;
}

function mediaViewRecord(type, localId) {
  const rec = (localHistory[type] || []).find(d => d._localId === localId);
  if (!rec) return;
  const items = mediaRecordItems(rec);
  if (items.length) mediaOpen(items, 0);
}

function mediaViewForm(ns, i, kind, idx) {
  const st = mediaState[ns][i];
  const items = [
    ...st.image.map(m => ({ kind: 'image', src: m.src, obj: m.obj, label: `Kotak ${i}` })),
    ...st.video.map(m => ({ kind: 'video', src: m.src, obj: m.obj, label: `Kotak ${i}` }))
  ];
  const start = kind === 'image' ? idx : st.image.length + idx;
  if (items.length) mediaOpen(items, start);
}

// ---- Lightbox ----
let mediaLb = null;
function mediaOpen(items, idx) {
  mediaLb = { items, idx };
  let el = document.getElementById('mdxLightbox');
  if (!el) {
    el = document.createElement('div');
    el.id = 'mdxLightbox';
    el.className = 'mdx-lb';
    el.onclick = mediaClose;
    document.body.appendChild(el);
  }
  mediaLbRender();
}

function mediaLbRender() {
  const el = document.getElementById('mdxLightbox');
  if (!el || !mediaLb) return;
  const { items, idx } = mediaLb;
  const m = items[idx];
  let body = '';
  if (m.kind === 'image') {
    const id = mediaDriveId(m.src);
    const src = m.src.startsWith('data:') ? m.src : (id ? `https://drive.google.com/thumbnail?id=${id}&sz=w1600` : m.src);
    body = `<img src="${qcEsc(src)}" alt="">`;
  } else if (m.obj) {
    body = `<video src="${m.obj}" controls autoplay playsinline></video>`;
  } else {
    const id = mediaDriveId(m.src);
    body = id ? `<iframe src="https://drive.google.com/file/d/${id}/preview" allow="autoplay" allowfullscreen></iframe>`
              : `<a href="${qcEsc(m.src)}" target="_blank" rel="noopener" style="color:#fff;">Buka video ↗</a>`;
  }
  el.innerHTML = `<button class="mdx-lb-x" onclick="event.stopPropagation();mediaClose()">✕</button>
    <div class="mdx-lb-box" onclick="event.stopPropagation()">${body}</div>
    <div class="mdx-lb-bar" onclick="event.stopPropagation()">
      <button onclick="mediaLbStep(-1)" ${items.length < 2 ? 'disabled style="opacity:.3"' : ''}>‹</button>
      <span>${idx + 1} / ${items.length}${m.label ? ' · ' + qcEsc(m.label) : ''}</span>
      <button onclick="mediaLbStep(1)" ${items.length < 2 ? 'disabled style="opacity:.3"' : ''}>›</button>
    </div>`;
}

function mediaLbStep(d) {
  if (!mediaLb) return;
  const n = mediaLb.items.length;
  mediaLb.idx = (mediaLb.idx + d + n) % n;
  mediaLbRender();
}

function mediaClose() {
  const el = document.getElementById('mdxLightbox');
  if (el) el.remove();
  mediaLb = null;
}

function qcCompressImage(file, maxDim = 1000, quality = 0.7) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const sc = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.round(img.width * sc), h = Math.round(img.height * sc);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Gagal membaca foto')); };
    img.src = url;
  });
}

function renderQcKotak(gh, values) {
  const list = document.getElementById('qcKotakList');
  const n = QC_KOTAK_PER_GH[gh] || 0;
  const isNewQc = !values || Object.keys(values).length === 0;
  const batchList = isNewQc ? buildBatches() : [];
  values = values || {};
  mediaInit('qc', values);
  if (n === 0) {
    list.innerHTML = '<div class="qc-hint">Pilih GH dulu untuk menampilkan kotak.</div>';
    updateQcSummary();
    return;
  }
  
  let html = '';
  for (let i = 1; i <= n; i++) {
    const kond = values[`kotak${i}_kondisi`] || '';
    const sis = values[`kotak${i}_sisiran`];
    
    let catVal = values[`kotak${i}_catatan`] || '';
    let cleanCat = catVal;
    let f1 = false, f2 = false, f3 = false, f4 = false, isRejected = false;

    if (catVal.includes('[❌ DITOLAK]')) {
      isRejected = true;
      cleanCat = cleanCat.replace('[❌ DITOLAK]', '').trim();
    }

    if (catVal.startsWith('[⚠️ ')) {
       const match = catVal.match(/^\[⚠️ (.*?)\]\s*(.*)$/);
       if (match) {
          const flags = match[1].split(', ');
          f1 = flags.includes('Ratu Hilang');
          f2 = flags.includes('Hama/Penyakit');
          f3 = flags.includes('Stres/Panas');
          f4 = flags.includes('Kurang Aktif');
          cleanCat = match[2].replace('[❌ DITOLAK]', '').trim();
       }
    }

    // Lokasi koloni: dari data tersimpan; kalau data lama kosong, isi dari data awal (per No Koloni) supaya tinggal dicek & disimpan
    let zonaV = String(values[`kotak${i}_zona`] ?? '').trim();
    let bayV = String(values[`kotak${i}_bay`] ?? '').trim();
    if (!zonaV && !bayV && values[`kotak${i}_no`]) {
      const awal = LOKASI_AWAL[normKoloni(values[`kotak${i}_no`])];
      if (awal) { zonaV = String(awal.zona); bayV = String(awal.bay); }
    }
    const bayMaxQ = Math.max(GH_BAY_COUNT[gh] || 10, parseInt(bayV) || 0);
    const lokQcHtml = `<div class="cek-lok">📍
          <select id="kotak${i}_zona"><option value="">Zona</option>${['1', '2'].map(z => `<option value="${z}" ${zonaV === z ? 'selected' : ''}>Zona ${z}</option>`).join('')}</select>
          <select id="kotak${i}_bay"><option value="">Bay</option>${Array.from({ length: bayMaxQ }, (_, x) => String(x + 1)).map(n2 => `<option value="${n2}" ${bayV === n2 ? 'selected' : ''}>Bay ${n2}</option>`).join('')}</select>
          <span class="cek-lok-src">lokasi saat datang (kalau dipindah, ubah di menu Cek)</span>
        </div>`;

    let aktifHtml = '';
    if (isNewQc) {
      const ab = batchList.find(x => x.gh === gh && x.kotak === i && x.isLatest);
      if (ab && !ab.end) {
        const l = lokasiKotak(gh, i, ab);
        const lt = lokasiText(l);
        aktifHtml = `<div class="qc-aktif">Aktif: <b>${qcEsc(ab.koloni || 'tanpa nomor')}</b> · Batch ${qcEsc(ab.batch)}${ab.umur !== null ? ' · hari ke-' + ab.umur : ''}${lt ? ' · 📍 ' + lt : ''}</div>
          <label class="qc-rep-lbl"><input type="checkbox" id="kotak${i}_rep" data-lama="${qcEsc(ab.koloni)}" data-zona="${qcEsc(l.zona)}" data-bay="${qcEsc(l.bay)}" onchange="qcToggleRep(${i})"> 🔁 Replacement (ganti koloni ini dengan koloni baru)</label>`;
      } else {
        aktifHtml = `<div class="qc-aktif qc-aktif-kosong">${ab ? 'Koloni sebelumnya sudah berakhir' : 'Belum ada koloni'} — isi koloni baru di bawah.</div>`;
      }
    }

    html += `
      <div class="qc-item ${kond ? 'k-' + kond.toLowerCase() : ''}" id="qcItem${i}">
        <div class="qc-title">Kotak ${i}</div>
        ${aktifHtml}
        <div class="qc-row">
          <input type="text" class="qc-no" id="kotak${i}_no" placeholder="${aktifHtml.includes('_rep') ? 'No koloni BARU (pengganti)' : 'No koloni (mis. A1)'}" oninput="qcAutoRep(${i})"
                 value="${qcEsc(values[`kotak${i}_no`])}">
        </div>
        ${lokQcHtml}
        <div class="qc-row">
          <select id="kotak${i}_kondisi" onchange="updateQcSummary()">
            <option value="">-- Kondisi --</option>
            ${QC_KONDISI.map(k => `<option value="${k}" ${k === kond ? 'selected' : ''}>${k}</option>`).join('')}
          </select>
          <div class="qc-sisiran">
            <input type="number" id="kotak${i}_sisiran" min="0" max="20" inputmode="numeric"
                   placeholder="0" value="${qcEsc(sis)}">
            <span>sisiran</span>
          </div>
        </div>
        
        <div class="qc-flags">
          <label><input type="checkbox" id="kotak${i}_f1" ${f1 ? 'checked' : ''}> 🐝 Ratu Hilang</label>
          <label><input type="checkbox" id="kotak${i}_f2" ${f2 ? 'checked' : ''}> 🕷️ Hama</label>
          <label><input type="checkbox" id="kotak${i}_f3" ${f3 ? 'checked' : ''}> 🌡️ Stres</label>
          <label><input type="checkbox" id="kotak${i}_f4" ${f4 ? 'checked' : ''}> 💤 Kurang Aktif</label>
        </div>

        <div class="qc-flags" style="border-color:#ffcdd2; background:#ffebee;">
          <label style="color:#c62828; font-weight:800;">
            <input type="checkbox" id="kotak${i}_tolak" ${isRejected ? 'checked' : ''} style="accent-color:#c62828;"> ❌ Tolak / Retur (Tidak masuk GH)
          </label>
        </div>

        <div class="qc-row">${mediaBlockHtml('qc', i, false)}</div>
        <div class="qc-row">
          <input type="text" class="qc-cat" id="kotak${i}_catatan" placeholder="Catatan kotak (opsional)"
                 value="${qcEsc(cleanCat)}">
        </div>
      </div>`;
  }
  list.innerHTML = html;
  updateQcSummary();
}
function updateQcSummary() {
  const n = QC_KOTAK_PER_GH[document.getElementById('ghQc').value] || 0;
  const c = { Bagus: 0, Cukup: 0, Jelek: 0 };
  let sisiran = 0;
  for (let i = 1; i <= n; i++) {
    const k = document.getElementById(`kotak${i}_kondisi`);
    const item = document.getElementById(`qcItem${i}`);
    if (!k) continue;
    if (k.value) c[k.value]++;
    sisiran += parseInt(document.getElementById(`kotak${i}_sisiran`).value) || 0;
    if (item) item.className = 'qc-item' + (k.value ? ' k-' + k.value.toLowerCase() : '');
  }
  const el = document.getElementById('qcSummary');
  el.textContent = n ? `Bagus ${c.Bagus} · Cukup ${c.Cukup} · Jelek ${c.Jelek} · Total ${sisiran} sisiran` : '';
}

document.getElementById('ghQc').addEventListener('change', e => renderQcKotak(e.target.value));
