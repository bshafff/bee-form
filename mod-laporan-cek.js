// mod-laporan-cek.js — laporan Cek koloni (PDF lewat cetak browser)

// ============================================
// LAPORAN CEK KOLONI (PDF lewat cetak browser)
// Pilih tanggal → pratinjau → "Simpan PDF" (dialog cetak → Save as PDF)
// ============================================
const REP_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const REP_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function repTgl(iso, withDay) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso || '-';
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return (withDay ? REP_HARI[d.getDay()] + ', ' : '') + (+m[3]) + ' ' + REP_BULAN[+m[2] - 1] + ' ' + m[1];
}
function repImgUrl(src) {
  const id = mediaDriveId(src);
  return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w1000` : src;
}

function cekReportDefaults() {
  const a = document.getElementById('repDari'), b = document.getElementById('repSampai');
  if (!a || !b || a.value || b.value) return;
  const dates = (localHistory.cek || []).map(r => r.tanggal).filter(Boolean).sort();
  const last = dates.length ? dates[dates.length - 1] : getLocalDate();
  a.value = last; b.value = last;
}

function cekReportRows(dari, sampai, gh) {
  return (localHistory.cek || [])
    .filter(r => r.tanggal && r.tanggal >= dari && r.tanggal <= sampai && (!gh || r.gh === gh))
    .sort((x, y) => ((x.tanggal || '') + (x.waktu || '') + (x.gh || '')).localeCompare((y.tanggal || '') + (y.waktu || '') + (y.gh || '')));
}

function cekReportBatchAt(batches, g, k, tgl) {
  const c = batches.filter(b => b.gh === g && Number(b.kotak) === k && b.start && b.start <= tgl && (!b.end || tgl <= b.end));
  c.sort((x, y) => (y.start || '').localeCompare(x.start || ''));
  return c[0] || null;
}
function cekReportLok(r, i, b) {
  let lz = String(r['kotak' + i + '_zona'] ?? '').trim(), lb = String(r['kotak' + i + '_bay'] ?? '').trim();
  if (!lz && !lb && b) { lz = b.lokZona || ''; lb = b.lokBay || ''; }
  if (!lz && !lb && b) { const aw = LOKASI_AWAL[normKoloni(b.koloni)]; if (aw) { lz = String(aw.zona); lb = String(aw.bay); } }
  return lokasiText({ zona: lz, bay: lb });
}

// ---- Model data laporan (dipakai versi HTML/PDF dan versi gambar) ----
function cekReportModel(dari, sampai, gh, withFoto) {
  const set = cekSettings();
  const rows = cekReportRows(dari, sampai, gh);
  const batches = buildBatches();
  const isHttp = u => /^https?:/.test(u);
  let nKotak = 0, nGula = 0, nFoto = 0, nVideo = 0;
  const pops = [], flagged = {}, sessions = [];

  rows.forEach(r => {
    const trs = [], photos = [], vids = [];
    for (let i = 1; i <= QC_MAX_KOTAK; i++) {
      const pop = cekPop(r['kotak' + i + '_pop']);
      const gula = cekIsGula(r['kotak' + i + '_gula']);
      const tanda = String(r['kotak' + i + '_tanda'] || '').split(',').map(x => x.trim()).filter(Boolean);
      const cat = String(r['kotak' + i + '_catatan'] || '').trim();
      const fotos = mediaParse(r['kotak' + i + '_foto']).filter(isHttp);
      const vds = mediaParse(r['kotak' + i + '_video']).filter(isHttp);
      if (pop === null && !gula && !tanda.length && !cat && !fotos.length && !vds.length) continue;

      const b = cekReportBatchAt(batches, r.gh, i, r.tanggal);
      const lok = cekReportLok(r, i, b);
      const koloni = b && b.koloni ? b.koloni : '';
      const batchTxt = b ? 'Batch ' + b.batch + (b.start ? ' · hari ke-' + daysBetween(b.start, r.tanggal) : '') : '';
      const buruk = tanda.filter(t => CEK_FLAGS_BURUK.includes(t));
      const pc = pop === null ? '' : (pop <= set.ganti ? 'p-bad' : (pop <= set.waspada ? 'p-warn' : 'p-ok'));

      nKotak++;
      if (gula) nGula++;
      if (pop !== null) pops.push(pop);
      nFoto += fotos.length; nVideo += vds.length;
      if ((pop !== null && pop <= set.waspada) || buruk.length) flagged[r.gh + '|' + i] = { tgl: r.tanggal, gh: r.gh, k: i, koloni, pop, buruk };

      trs.push({ k: i, koloni, batchTxt, lok, pop, pc, gula, tanda, buruk, cat });
      if (withFoto) {
        fotos.forEach((src, n) => photos.push({ src, cap: 'Kotak ' + i + (koloni ? ' · ' + koloni : '') + (lok ? ' · ' + lok : '') + (fotos.length > 1 ? ' (' + (n + 1) + '/' + fotos.length + ')' : '') }));
        vds.forEach(src => vids.push({ k: i, src }));
      }
    }
    if (!trs.length) return;
    sessions.push({ gh: r.gh, tanggal: r.tanggal, waktu: r.waktu || '', catatan: r.catatan || '', rows: trs, photos, vids });
  });

  const avg = pops.length ? Math.round(pops.reduce((a, b) => a + b, 0) / pops.length) : null;
  const flags = Object.values(flagged).map(f => {
    const why = [];
    if (f.pop !== null && f.pop <= set.waspada) why.push('populasi ' + f.pop + '%' + (f.pop <= set.ganti ? ' (di bawah ambang ganti)' : ''));
    if (f.buruk.length) why.push(f.buruk.join(', ').toLowerCase());
    return { lead: f.gh + ' K' + f.k, rest: (f.koloni ? ' (' + f.koloni + ')' : '') + ' · ' + repTgl(f.tgl) + ': ' + why.join('; ') };
  });
  const now = new Date();
  const stamp = repTgl(getLocalDate()) + ' ' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  return {
    set, gh, dari, sampai, sessions, flags, nKotak,
    periode: dari === sampai ? repTgl(dari, true) : repTgl(dari) + ' – ' + repTgl(sampai),
    sub: 'PT. Agri Wangi Berry · ' + (gh || 'GH 1 & GH 2') + ' · ' + (dari === sampai ? repTgl(dari, true) : repTgl(dari) + ' – ' + repTgl(sampai)),
    stats: [
      { n: String(rows.length), l: 'sesi cek' }, { n: String(nKotak), l: 'kotak tercatat' },
      { n: avg === null ? '-' : avg + '%', l: 'populasi rata²' }, { n: String(nGula), l: 'kotak diberi gula' },
      { n: String(nFoto), l: 'foto' }, { n: String(nVideo), l: 'video' }
    ],
    footer: 'Ambang populasi: waspada ≤ ' + set.waspada + '%, ganti ≤ ' + set.ganti + '%. Populasi 100% = sekuat saat koloni datang. Dibuat dari aplikasi bee-form · ' + stamp
  };
}

// ---- Versi HTML (pratinjau + cetak PDF) ----
function cekReportHtml(m, title) {
  const esc = qcEsc;
  const sess = m.sessions.map(s => {
    const trs = s.rows.map(r => {
      const chips = r.tanda.map(t => `<span class="chip${CEK_FLAGS_BURUK.includes(t) ? ' bad' : ''}">${esc(t)}</span>`).join(' ');
      return `<tr>
        <td><b>K${r.k}</b></td>
        <td>${esc(r.koloni || '-')}${r.batchTxt ? `<br><small>${esc(r.batchTxt)}</small>` : ''}</td>
        <td>${esc(r.lok || '-')}</td>
        <td class="pop ${r.pc}">${r.pop !== null ? r.pop + '%' : '-'}</td>
        <td>${r.gula ? '✓ Gula' : '-'}</td>
        <td>${chips}${r.cat ? `<div class="cat">${esc(r.cat)}</div>` : ''}${!chips && !r.cat ? '-' : ''}</td>
      </tr>`;
    }).join('');
    const figs = s.photos.map(p => `<figure><img src="${esc(repImgUrl(p.src))}" alt=""><figcaption>${esc(p.cap)}</figcaption></figure>`).join('');
    const vids = s.vids.map(v => `<li>Kotak ${v.k}: <a href="${esc(v.src)}">${esc(v.src)}</a></li>`).join('');
    return `<section class="sess">
      <h2>${esc(s.gh)} · ${esc(repTgl(s.tanggal, true))} · ${esc(s.waktu)}</h2>
      ${s.catatan ? `<div class="note">Catatan umum: ${esc(s.catatan)}</div>` : ''}
      <table><thead><tr><th>Kotak</th><th>Koloni / Batch</th><th>Lokasi</th><th>Populasi</th><th>Gula</th><th>Tanda &amp; catatan</th></tr></thead><tbody>${trs}</tbody></table>
      ${figs ? `<div class="figs">${figs}</div>` : ''}
      ${vids ? `<div class="vids"><b>Video:</b><ul>${vids}</ul></div>` : ''}
    </section>`;
  }).join('');
  const flagHtml = m.flags.map(f => `<li><b>${esc(f.lead)}</b>${esc(f.rest)}</li>`).join('');

  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>
@page { size: A4; margin: 12mm; }
* { box-sizing: border-box; }
body { font-family: Arial, Helvetica, sans-serif; color: #222; font-size: 12px; line-height: 1.4; margin: 0; padding: 14px; max-width: 820px; margin-left: auto; margin-right: auto; }
@media print { body { padding: 0; max-width: none; } }
.head { border-bottom: 3px solid #2d5016; padding-bottom: 8px; margin-bottom: 10px; }
.head h1 { margin: 0; font-size: 20px; color: #2d5016; }
.head .sub { color: #555; margin-top: 3px; }
.stats { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; margin: 10px 0; }
.stats div { border: 1px solid #d7e3c8; background: #f6faf0; border-radius: 6px; padding: 6px 4px; text-align: center; }
.stats b { display: block; font-size: 16px; color: #2d5016; }
.stats span { font-size: 10px; color: #555; }
.warn { border: 1px solid #f0b429; background: #fff8e1; border-radius: 6px; padding: 8px 10px; margin-bottom: 10px; }
.warn ul { margin: 4px 0 0 18px; padding: 0; }
.okbox { border: 1px solid #b7d9a0; background: #f1f8e9; border-radius: 6px; padding: 8px 10px; margin-bottom: 10px; }
.sess { margin-top: 14px; }
.sess h2 { font-size: 14px; margin: 0 0 6px; padding: 5px 8px; background: #2d5016; color: #fff; border-radius: 4px; page-break-after: avoid; }
.note { margin: 0 0 6px; color: #444; }
table { width: 100%; border-collapse: collapse; page-break-inside: avoid; }
th, td { border: 1px solid #ccc; padding: 4px 6px; text-align: left; vertical-align: top; }
th { background: #eef3e6; font-size: 10px; text-transform: uppercase; }
small { color: #666; }
.pop { font-weight: 700; text-align: center; white-space: nowrap; }
.p-ok { color: #2e7d32; } .p-warn { color: #e65100; } .p-bad { color: #c62828; }
.chip { display: inline-block; border: 1px solid #bbb; border-radius: 10px; padding: 0 6px; font-size: 10px; margin: 0 2px 2px 0; }
.chip.bad { border-color: #c62828; color: #c62828; background: #fdecea; }
.cat { margin-top: 2px; }
.figs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 8px; }
figure { margin: 0; page-break-inside: avoid; border: 1px solid #ddd; border-radius: 4px; overflow: hidden; }
figure img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; background: #eee; }
figcaption { font-size: 10px; padding: 3px 5px; color: #444; }
.vids { margin-top: 6px; font-size: 11px; word-break: break-all; }
.vids ul { margin: 2px 0 0 18px; padding: 0; }
.foot { margin-top: 18px; padding-top: 6px; border-top: 1px solid #ccc; color: #777; font-size: 10px; }
.empty { padding: 30px; text-align: center; color: #888; }
@media (max-width: 560px) { .stats { grid-template-columns: repeat(3, 1fr); } .figs { grid-template-columns: repeat(2, 1fr); } }
</style></head><body>
<div class="head">
  <h1>Laporan Cek Koloni Lebah</h1>
  <div class="sub">${esc(m.sub)}</div>
</div>
<div class="stats">${m.stats.map(x => `<div><b>${esc(x.n)}</b><span>${esc(x.l)}</span></div>`).join('')}</div>
${m.flags.length
    ? `<div class="warn"><b>Perlu perhatian</b><ul>${flagHtml}</ul></div>`
    : (m.nKotak ? `<div class="okbox">Semua kotak yang dicek masih dalam batas (populasi di atas ${m.set.waspada}%, tanpa tanda buruk).</div>` : '')}
${sess || '<div class="empty">Tidak ada data cek pada periode ini.</div>'}
<div class="foot">${esc(m.footer)}</div>
</body></html>`;
}

// ---- Versi gambar (JPG): digambar langsung di canvas, bisa jadi beberapa halaman ----
async function cekReportExport(m, title) {
  const W = 1080, PAD = 28, GAPB = 14, PAGE_MAX = 2800, CW = W - PAD * 2;
  const G = '#2d5016';
  const F = (px, bold) => (bold ? 'bold ' : '') + px + 'px Arial, sans-serif';
  const mc = document.createElement('canvas').getContext('2d');
  const wrap = (text, maxW, font) => {
    mc.font = font;
    const out = [];
    let cur = '';
    const pushLong = w => {
      let part = '';
      for (const ch of w) { if (mc.measureText(part + ch).width > maxW && part) { out.push(part); part = ch; } else part += ch; }
      return part;
    };
    String(text).split(/\s+/).filter(Boolean).forEach(w => {
      const t = cur ? cur + ' ' + w : w;
      if (mc.measureText(t).width <= maxW) { cur = t; return; }
      if (cur) { out.push(cur); cur = ''; }
      cur = mc.measureText(w).width <= maxW ? w : pushLong(w);
    });
    if (cur) out.push(cur);
    return out.length ? out : [''];
  };
  const fit = (ctx, text, maxW) => {
    if (ctx.measureText(text).width <= maxW) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  };

  // 1. muat semua foto (coba lh3 dulu, lalu thumbnail Drive; crossOrigin supaya canvas tidak "tainted")
  const photoList = [];
  m.sessions.forEach(s => s.photos.forEach(p => photoList.push(p)));
  const loadImg = p => new Promise(res => {
    const id = mediaDriveId(p.src);
    const urls = id ? [`https://lh3.googleusercontent.com/d/${id}=w700`, `https://drive.google.com/thumbnail?id=${id}&sz=w700`] : [p.src];
    let n = 0;
    const next = () => {
      if (n >= urls.length) return res(null);
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => res(im);
      im.onerror = next;
      im.src = urls[n++];
    };
    next();
  });
  for (let i = 0; i < photoList.length; i += 4) {
    const part = photoList.slice(i, i + 4);
    const ims = await Promise.all(part.map(loadImg));
    part.forEach((p, j) => { p.im = ims[j]; });
  }
  const failed = photoList.filter(p => !p.im).length;
  if (photoList.length && failed === photoList.length) throw new Error('foto-tidak-bisa-dimuat');

  // 2. susun blok
  const blocks = [];
  const info = { n: 1, total: 1 };
  blocks.push({ h: 112, draw(ctx, y) {
    ctx.fillStyle = G; ctx.font = F(38, true); ctx.fillText('Laporan Cek Koloni Lebah' + (info.total > 1 ? '  (' + info.n + '/' + info.total + ')' : ''), PAD, y + 40);
    ctx.fillStyle = '#555'; ctx.font = F(22); ctx.fillText(fit(ctx, m.sub, CW), PAD, y + 76);
    ctx.fillStyle = G; ctx.fillRect(PAD, y + 92, CW, 4);
  } });
  blocks.push({ h: 96, draw(ctx, y) {
    const gap = 10, bw = (CW - gap * 5) / 6;
    m.stats.forEach((st, i) => {
      const x = PAD + i * (bw + gap);
      ctx.fillStyle = '#f6faf0'; ctx.fillRect(x, y, bw, 88);
      ctx.strokeStyle = '#d7e3c8'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, 87);
      ctx.textAlign = 'center';
      ctx.fillStyle = G; ctx.font = F(30, true); ctx.fillText(st.n, x + bw / 2, y + 38);
      ctx.fillStyle = '#555'; ctx.font = F(15); ctx.fillText(fit(ctx, st.l, bw - 6), x + bw / 2, y + 66);
      ctx.textAlign = 'left';
    });
  } });
  if (m.flags.length) {
    const lines = m.flags.map(f => wrap('• ' + f.lead + f.rest, CW - 36, F(20)));
    const h = 20 + 32 + lines.reduce((a, l) => a + l.length * 27, 0) + 10;
    blocks.push({ h, draw(ctx, y) {
      ctx.fillStyle = '#fff8e1'; ctx.fillRect(PAD, y, CW, h);
      ctx.strokeStyle = '#f0b429'; ctx.lineWidth = 2; ctx.strokeRect(PAD + 1, y + 1, CW - 2, h - 2);
      ctx.fillStyle = '#222'; ctx.font = F(22, true); ctx.fillText('Perlu perhatian', PAD + 18, y + 36);
      let yy = y + 36 + 8;
      ctx.font = F(20);
      lines.forEach(l => l.forEach(t => { yy += 27; ctx.fillText(t, PAD + 18, yy - 4); }));
    } });
  } else if (m.nKotak) {
    blocks.push({ h: 54, draw(ctx, y) {
      ctx.fillStyle = '#f1f8e9'; ctx.fillRect(PAD, y, CW, 54);
      ctx.strokeStyle = '#b7d9a0'; ctx.lineWidth = 1; ctx.strokeRect(PAD + 0.5, y + 0.5, CW - 1, 53);
      ctx.fillStyle = '#222'; ctx.font = F(19); ctx.fillText(fit(ctx, 'Semua kotak yang dicek masih dalam batas (populasi di atas ' + m.set.waspada + '%, tanpa tanda buruk).', CW - 30), PAD + 15, y + 34);
    } });
  }

  const cols = [{ t: 'KOTAK', w: 80 }, { t: 'KOLONI / BATCH', w: 236 }, { t: 'LOKASI', w: 190 }, { t: 'POPULASI', w: 120 }, { t: 'GULA', w: 96 }, { t: 'TANDA & CATATAN', w: 302 }];
  const colX = []; cols.reduce((x, c) => { colX.push(x); return x + c.w; }, PAD);
  const CP = 9;

  m.sessions.forEach(s => {
    const noteLines = s.catatan ? wrap('Catatan umum: ' + s.catatan, CW, F(19)) : [];
    const rows = s.rows.map(r => {
      const kol = wrap(r.koloni || '-', cols[1].w - CP * 2, F(20));
      const bat = r.batchTxt ? wrap(r.batchTxt, cols[1].w - CP * 2, F(16)) : [];
      const lok = wrap(r.lok || '-', cols[2].w - CP * 2, F(20));
      const tg = r.tanda.length ? wrap(r.tanda.join(', '), cols[5].w - CP * 2, F(18, !!r.buruk.length)) : [];
      const ct = r.cat ? wrap(r.cat, cols[5].w - CP * 2, F(18)) : [];
      const ext = Math.max((kol.length - 1) * 26 + (bat.length ? 22 + (bat.length - 1) * 20 : 0), (lok.length - 1) * 26, Math.max(0, (tg.length + ct.length - 1) * 24 - 1));
      return { r, kol, bat, lok, tg, ct, h: Math.max(46, 20 + CP + ext + 6 + CP) };
    });
    const h = 46 + (noteLines.length ? noteLines.length * 25 + 8 : 0) + 38 + rows.reduce((a, x) => a + x.h, 0);
    blocks.push({ h, draw(ctx, y) {
      ctx.fillStyle = G; ctx.fillRect(PAD, y, CW, 42);
      ctx.fillStyle = '#fff'; ctx.font = F(24, true);
      ctx.fillText(fit(ctx, s.gh + ' · ' + repTgl(s.tanggal, true) + ' · ' + s.waktu, CW - 24), PAD + 14, y + 29);
      let yy = y + 46;
      if (noteLines.length) { ctx.fillStyle = '#444'; ctx.font = F(19); noteLines.forEach(t => { yy += 25; ctx.fillText(t, PAD, yy - 5); }); yy += 8; }
      // header tabel
      ctx.fillStyle = '#eef3e6'; ctx.fillRect(PAD, yy, CW, 36);
      ctx.strokeStyle = '#cccccc'; ctx.lineWidth = 1;
      cols.forEach((c, i) => { ctx.strokeRect(colX[i] + 0.5, yy + 0.5, c.w - 1, 35); ctx.fillStyle = '#222'; ctx.font = F(15, true); ctx.fillText(c.t, colX[i] + CP, yy + 24); });
      yy += 36;
      rows.forEach(x => {
        cols.forEach((c, i) => ctx.strokeRect(colX[i] + 0.5, yy + 0.5, c.w - 1, x.h - 1));
        const ty = yy + CP + 20;
        ctx.fillStyle = '#222'; ctx.font = F(20, true); ctx.fillText('K' + x.r.k, colX[0] + CP, ty);
        ctx.font = F(20); let ly = ty;
        x.kol.forEach(t => { ctx.fillText(t, colX[1] + CP, ly); ly += 26; });
        ctx.fillStyle = '#666'; ctx.font = F(16); ly = ty + (x.kol.length - 1) * 26; x.bat.forEach((t, bi) => { ly += bi === 0 ? 22 : 20; ctx.fillText(t, colX[1] + CP, ly); });
        ctx.fillStyle = '#222'; ctx.font = F(20); ly = ty; x.lok.forEach(t => { ctx.fillText(t, colX[2] + CP, ly); ly += 26; });
        ctx.textAlign = 'center';
        ctx.fillStyle = x.r.pc === 'p-bad' ? '#c62828' : (x.r.pc === 'p-warn' ? '#e65100' : (x.r.pc === 'p-ok' ? '#2e7d32' : '#222'));
        ctx.font = F(21, true); ctx.fillText(x.r.pop !== null ? x.r.pop + '%' : '-', colX[3] + cols[3].w / 2, ty);
        ctx.fillStyle = '#222'; ctx.font = F(19); ctx.fillText(x.r.gula ? '✓ Gula' : '-', colX[4] + cols[4].w / 2, ty);
        ctx.textAlign = 'left';
        ly = ty - 1;
        if (!x.tg.length && !x.ct.length) { ctx.fillStyle = '#222'; ctx.font = F(20); ctx.fillText('-', colX[5] + CP, ty); }
        ctx.fillStyle = x.r.buruk.length ? '#c62828' : '#222'; ctx.font = F(18, !!x.r.buruk.length);
        x.tg.forEach(t => { ctx.fillText(t, colX[5] + CP, ly); ly += 24; });
        ctx.fillStyle = '#333'; ctx.font = F(18);
        x.ct.forEach(t => { ctx.fillText(t, colX[5] + CP, ly); ly += 24; });
        yy += x.h;
      });
    } });

    // foto: 3 kolom
    const pgap = 12, pw = Math.floor((CW - pgap * 2) / 3), pih = Math.round(pw * 3 / 4), pcap = 40;
    for (let i = 0; i < s.photos.length; i += 3) {
      const row = s.photos.slice(i, i + 3);
      blocks.push({ h: pih + pcap, draw(ctx, y) {
        row.forEach((p, j) => {
          const x = PAD + j * (pw + pgap);
          if (p.im) {
            const ar = pw / pih, iar = p.im.width / p.im.height;
            let sx = 0, sy = 0, sw = p.im.width, sh = p.im.height;
            if (iar > ar) { sw = p.im.height * ar; sx = (p.im.width - sw) / 2; } else { sh = p.im.width / ar; sy = (p.im.height - sh) / 2; }
            ctx.drawImage(p.im, sx, sy, sw, sh, x, y, pw, pih);
          } else {
            ctx.fillStyle = '#eeeeee'; ctx.fillRect(x, y, pw, pih);
            ctx.fillStyle = '#888'; ctx.font = F(17); ctx.textAlign = 'center'; ctx.fillText('Foto tidak bisa dimuat', x + pw / 2, y + pih / 2); ctx.textAlign = 'left';
          }
          ctx.strokeStyle = '#dddddd'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, pw - 1, pih + pcap - 1);
          ctx.fillStyle = '#444'; ctx.font = F(16); ctx.fillText(fit(ctx, p.cap, pw - 14), x + 7, y + pih + 26);
        });
      } });
    }
    if (s.vids.length) {
      const vl = s.vids.map(v => wrap('Video Kotak ' + v.k + ': ' + v.src, CW, F(16)));
      const vh = 26 + vl.reduce((a, l) => a + l.length * 22, 0);
      blocks.push({ h: vh, draw(ctx, y) {
        ctx.fillStyle = '#444'; ctx.font = F(16); let yy = y + 4;
        vl.forEach(l => l.forEach(t => { yy += 22; ctx.fillText(t, PAD, yy); }));
      } });
    }
  });

  const fl = wrap(m.footer, CW, F(16));
  blocks.push({ h: 20 + fl.length * 22, draw(ctx, y) {
    ctx.fillStyle = '#cccccc'; ctx.fillRect(PAD, y, CW, 1);
    ctx.fillStyle = '#777'; ctx.font = F(16); fl.forEach((t, i) => ctx.fillText(t, PAD, y + 24 + i * 22));
  } });

  // 3. bagi per halaman
  const TOP = 6 + 20;
  const mini = () => ({ h: 40, draw(ctx, y) {
    ctx.fillStyle = G; ctx.font = F(20, true);
    ctx.fillText(fit(ctx, 'Laporan Cek Koloni Lebah · ' + m.sub.replace('PT. Agri Wangi Berry · ', '') + '  (' + info.n + '/' + info.total + ')', CW), PAD, y + 26);
  } });
  const pages = [];
  let page = [], ph = TOP, content = false;
  const startPage = () => { page = []; ph = TOP; content = false; if (pages.length) { const b = mini(); page.push(b); ph += b.h + GAPB; } };
  startPage();
  blocks.forEach(b => {
    if (content && ph + b.h > PAGE_MAX) { pages.push(page); startPage(); }
    page.push(b); ph += b.h + GAPB; content = true;
  });
  pages.push(page);
  info.total = pages.length;

  // 4. gambar tiap halaman
  const files = [];
  for (let pg = 0; pg < pages.length; pg++) {
    info.n = pg + 1;
    const hh = pages[pg].reduce((a, b) => a + b.h + GAPB, TOP) + 8;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = hh;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, hh);
    ctx.fillStyle = G; ctx.fillRect(0, 0, W, 6);
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    let y = TOP;
    pages[pg].forEach(b => { ctx.save(); b.draw(ctx, y); ctx.restore(); y += b.h + GAPB; });
    const blob = await new Promise((resolve, reject) => canvas.toBlob(x => x ? resolve(x) : reject(new Error('toBlob')), 'image/jpeg', 0.9));
    const name = title.replace(/\s+/g, '_') + (pages.length > 1 ? '_' + (pg + 1) : '') + '.jpg';
    files.push({ name, url: URL.createObjectURL(blob), file: new File([blob], name, { type: 'image/jpeg' }) });
  }
  photoList.forEach(p => { p.im = null; });
  return { files, failed };
}

function cekReportClose() {
  const ov = document.getElementById('cekReportOv');
  if (ov) ov.remove();
  document.body.style.overflow = '';
}

function cekReportShowImages(files, title) {
  const ov = document.getElementById('cekReportOv');
  const fr = document.getElementById('cekReportFrame');
  if (!ov) return;
  const old = document.getElementById('cekReportImgs'); if (old) old.remove();
  const box = document.createElement('div');
  box.id = 'cekReportImgs';
  box.style.cssText = 'flex:1;overflow:auto;padding:10px;background:#e5e7eb;';
  const btn = 'border:none;border-radius:6px;padding:10px 12px;font-weight:700;font-size:14px;cursor:pointer;';
  box.innerHTML = `<div style="display:flex;gap:8px;margin-bottom:8px;">
      <button type="button" id="repShare" style="${btn}background:#2d5016;color:#fff;flex:1;">📤 Bagikan</button>
      <button type="button" id="repDl" style="${btn}background:#fff;color:#2d5016;flex:1;">⬇ Unduh${files.length > 1 ? ' (' + files.length + ')' : ''}</button>
      <button type="button" id="repBack" style="${btn}background:#fff;color:#555;">← Pratinjau</button>
    </div>
    <div style="font-size:12px;color:#555;text-align:center;margin-bottom:8px;">Atau tekan-tahan gambar untuk menyimpan.</div>` +
    files.map(f => `<img src="${f.url}" alt="" style="width:100%;max-width:640px;display:block;margin:0 auto 10px;border-radius:6px;background:#fff;">`).join('');
  if (fr) fr.style.display = 'none';
  ov.appendChild(box);
  document.getElementById('repShare').onclick = () => {
    const fl = files.map(f => f.file);
    if (navigator.canShare && navigator.canShare({ files: fl })) navigator.share({ files: fl, title }).catch(() => {});
    else showToast('Tidak Bisa Bagikan', 'Perangkat belum mendukung. Pakai Unduh atau tekan-tahan gambar.', 'error', 4000);
  };
  document.getElementById('repDl').onclick = () => files.forEach((f, i) => setTimeout(() => {
    const a = document.createElement('a'); a.href = f.url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
  }, i * 400));
  document.getElementById('repBack').onclick = () => { box.remove(); if (fr) fr.style.display = ''; };
}

function cekReportOpen() {
  let dari = document.getElementById('repDari').value;
  let sampai = document.getElementById('repSampai').value;
  const gh = document.getElementById('repGh').value;
  const withFoto = document.getElementById('repFoto').checked;
  if (!dari && !sampai) { showToast('Pilih Tanggal', 'Isi tanggal laporan dulu.', 'error', 3000); return; }
  if (!dari) dari = sampai;
  if (!sampai) sampai = dari;
  if (dari > sampai) { const t = dari; dari = sampai; sampai = t; }

  if (!cekReportRows(dari, sampai, gh).length) { showToast('Tidak Ada Data', 'Belum ada data cek di tanggal itu.', 'error', 3000); return; }

  const title = 'Laporan Cek Lebah ' + (gh ? gh.replace(' ', '') + ' ' : '') + (dari === sampai ? dari : dari + '_' + sampai);
  const html = cekReportHtml(cekReportModel(dari, sampai, gh, withFoto), title);

  cekReportClose();
  const ov = document.createElement('div');
  ov.id = 'cekReportOv';
  ov.style.cssText = 'position:fixed;inset:0;z-index:10001;background:#e5e7eb;display:flex;flex-direction:column;';
  const btn = 'border:none;border-radius:6px;padding:8px 9px;font-weight:700;font-size:12px;cursor:pointer;white-space:nowrap;';
  ov.innerHTML = `<div style="display:flex;gap:5px;align-items:center;padding:8px;background:#2d5016;color:#fff;">
      <button type="button" id="repBtnClose" style="${btn}background:#fff;color:#2d5016;">← Tutup</button>
      <div style="flex:1;"></div>
      <button type="button" id="repBtnTab" style="${btn}background:#e0f2fe;color:#0369a1;">↗ Tab baru</button>
      <button type="button" id="repBtnImg" style="${btn}background:#fbbf24;color:#222;">🖼️ Gambar</button>
      <button type="button" id="repBtnPdf" style="${btn}background:#fbbf24;color:#222;">🖨️ PDF</button>
    </div>
    <iframe id="cekReportFrame" style="flex:1;border:0;width:100%;background:#fff;"></iframe>`;
  document.body.appendChild(ov);
  document.body.style.overflow = 'hidden';
  document.getElementById('cekReportFrame').srcdoc = html;

  document.getElementById('repBtnClose').onclick = cekReportClose;
  document.getElementById('repBtnTab').onclick = () => {
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    window.open(url, '_blank');
  };
  document.getElementById('repBtnImg').onclick = async function () {
    const b = this;
    b.disabled = true; const label = b.textContent; b.textContent = 'Menyiapkan…';
    try {
      const res = await cekReportExport(cekReportModel(dari, sampai, gh, withFoto), title);
      cekReportShowImages(res.files, title);
      if (res.failed) showToast('Sebagian Foto Gagal', res.failed + ' foto tidak bisa dimuat dan diganti kotak abu-abu.', 'error', 5000);
    } catch (e) {
      console.warn('Export gambar gagal:', e);
      showToast('Gagal Jadi Gambar', 'Foto Drive tidak bisa dimuat langsung. Pakai "Tab baru" lalu screenshot, atau simpan PDF.', 'error', 6000);
    } finally { b.disabled = false; b.textContent = label; }
  };
  document.getElementById('repBtnPdf').onclick = () => {
    const fr = document.getElementById('cekReportFrame');
    if (!fr || !fr.contentWindow) return;
    const old = document.title;
    document.title = title; // jadi nama file PDF
    const restore = () => { document.title = old; window.removeEventListener('afterprint', restore); };
    window.addEventListener('afterprint', restore);
    setTimeout(restore, 90000);
    fr.contentWindow.focus();
    fr.contentWindow.print();
  };
}

function cekReportQuick(tgl, gh) {
  document.getElementById('repDari').value = tgl;
  document.getElementById('repSampai').value = tgl;
  document.getElementById('repGh').value = gh || '';
  cekReportOpen();
}
