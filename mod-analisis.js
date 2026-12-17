// mod-analisis.js — analisis Polinasi (per minggu, suhu)

// ============================================
// ANALISIS
// ============================================
function polShortWeek(w) {
  const a = w.from, b = w.to || w.from, ma = REP_BULAN[+a.slice(5, 7) - 1], mb = REP_BULAN[+b.slice(5, 7) - 1];
  return (+a.slice(8)) + (ma === mb ? '' : ' ' + ma) + '–' + (+b.slice(8)) + ' ' + mb;
}
function polMean(a) { return a.reduce((x, y) => x + y, 0) / a.length; }
function polPearson(xs, ys) {
  const n = xs.length; if (n < 3) return null;
  const mx = polMean(xs), my = polMean(ys); let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); }
  return (sxx < 1e-12 || syy < 1e-12) ? null : sxy / Math.sqrt(sxx * syy);
}
function polRanks(a) {
  const idx = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]); const r = new Array(a.length);
  for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; const avg = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[idx[k][1]] = avg; i = j + 1; }
  return r;
}
const POL_T95 = [0, 12.71, 4.30, 3.18, 2.78, 2.57, 2.45, 2.36, 2.31, 2.26, 2.23, 2.20, 2.18, 2.16, 2.14, 2.13, 2.12, 2.11, 2.10, 2.09, 2.09];
function polSig(r, n) { if (r === null || n < 4) return false; const df = n - 2, t = Math.abs(r) * Math.sqrt(df / Math.max(1e-9, 1 - r * r)); return t > (df <= 20 ? POL_T95[df] : (df <= 30 ? 2.04 : 1.98)); }
function polCorr(pairs) {
  const xs = pairs.map(p => p[0]), ys = pairs.map(p => p[1]), n = pairs.length, r = polPearson(xs, ys);
  return { n, r, rho: n >= 3 ? polPearson(polRanks(xs), polRanks(ys)) : null, sig: polSig(r, n) };
}

// per minggu: flowering per bay, kunjungan per bay, dan ukuran-ukuran GH
function polWeeks(gh, mode) {
  const L = floList(gh), n = floBayN(gh);
  return L.map((w, i) => {
    const visEnd = L[i + 1] ? trepAdd(L[i + 1].from, -1) : w.to;   // hari Minggu/celah ikut minggu sebelumnya
    const items = trepKunjungan(w.from, visEnd < w.to ? w.to : visEnd, gh);
    const sums = Array(n).fill(0), cnt = Array(n).fill(0); let totSum = 0;
    items.forEach(it => { for (let b = 1; b <= n; b++) { if (b > (GH_BAY_COUNT[it.gh] || 10)) continue; sums[b - 1] += bayNum(it['bay' + b]); cnt[b - 1]++; } totSum += getTotalPerItem(it); });
    const vb = sums.map((sm, k) => cnt[k] ? sm / cnt[k] : null);   // kunjungan per sesi di tiap bay
    const sess = items.length, vv = vb.filter(x => x !== null);
    const F = floAgg(w, mode);
    const V = sess ? (mode === 'sum' ? totSum / sess : (vv.length ? polMean(vv) : null)) : null;
    const pairs = []; let num = 0, den = 0;
    for (let b = 0; b < n; b++) if (w.bays[b] !== null && vb[b] !== null) { pairs.push([w.bays[b], vb[b], b + 1]); num += w.bays[b] * vb[b]; den += w.bays[b]; }
    const visW = den > 0 ? num / den : null;   // kunjungan rata² yang "dirasakan" bunga (dibobot flowering)
    const match = pairs.length >= 5 ? polPearson(pairs.map(p => p[0]), pairs.map(p => p[1])) : null;   // kecocokan sebaran bunga-kunjungan antar bay
    let weak = [];
    if (pairs.length >= 5) { const mf = polMean(pairs.map(p => p[0])), mv = polMean(pairs.map(p => p[1])); weak = pairs.filter(p => p[0] >= mf && mv > 0 && p[1] < 0.5 * mv).map(p => ({ bay: p[2], f: p[0], v: p[1] })); }
    return { ...w, sess, vb, F, V, visW, match, weak, nPairs: pairs.length };
  });
}
function polUseRate(W) { const r = W.filter(x => x.reject !== null); return r.length > 0 && r.every(x => x.panen > 0); }
function polRejVal(x, useRate) { return x.reject === null ? null : (useRate ? x.reject / x.panen * 100 : x.reject); }
function polNearest(W, i, lag, ok) {
  let best = null, bd = 99;
  W.forEach(x => { const d = Math.abs(daysBetween(W[i].from, x.from) - lag * 7); if (d <= 3 && d < bd && ok(x)) { best = x; bd = d; } });
  return best;
}
function polRejAt(W, i, lag, useRate) { return polNearest(W, i, lag, x => x.reject !== null && (!useRate || x.panen > 0)); }
function polPanenAt(W, i, lag) { return polNearest(W, i, lag, x => x.panen !== null); }

function polBayCorr(W, n) {
  const pts = [];
  W.forEach((w, wi) => w.bays.forEach((f, b) => { const v = w.vb[b]; if (f !== null && v !== null && w.sess) pts.push([f, v, wi, b]); }));
  const demean = keyFn => { const g = {}; pts.forEach(p => { const k = keyFn(p); (g[k] = g[k] || []).push(p); }); const out = []; Object.values(g).forEach(arr => { const mf = polMean(arr.map(p => p[0])), mv = polMean(arr.map(p => p[1])); arr.forEach(p => out.push([p[0] - mf, p[1] - mv])); }); return out; };
  const perBay = Array.from({ length: n }, (_, b) => {
    const arr = pts.filter(p => p[3] === b);
    return { bay: b + 1, f: arr.length ? polMean(arr.map(p => p[0])) : null, v: arr.length ? polMean(arr.map(p => p[1])) : null, ...polCorr(arr.map(p => [p[0], p[1]])) };
  });
  return { pooled: polCorr(pts.map(p => [p[0], p[1]])), spatial: polCorr(demean(p => p[2])), temporal: polCorr(demean(p => p[3])), perBay, npts: pts.length };
}

function polAnalyze(gh, lag, mode) {
  const W = polWeeks(gh, mode), useRate = polUseRate(W), n = floBayN(gh);
  const rows = W.map((w, i) => {
    const y = polRejAt(W, i, lag, useRate), p = polPanenAt(W, i, lag);
    return { ...w, rej: y ? polRejVal(y, useRate) : null, rejWeek: y ? y.from : null, panenAt: p ? p.panen : null, panenWeek: p ? p.from : null };
  });
  const pr = (key, out) => { const o = []; rows.forEach(r => { const x = r[key], y = out === 'rej' ? r.rej : r.panenAt; if (x !== null && x !== undefined && y !== null) o.push([x, y]); }); return o; };
  const c = {
    fp: polCorr(pr('F', 'panen')), fr: polCorr(pr('F', 'rej')), vr: polCorr(pr('V', 'rej')), wr: polCorr(pr('visW', 'rej')), mr: polCorr(pr('match', 'rej')),
    vf: polCorr(W.filter(w => w.F !== null && w.V !== null).map(w => [w.F, w.V]))
  };
  const scanFor = (key, out) => [0, 1, 2, 3, 4, 5, 6].map(L => {
    const o = [];
    W.forEach((w, i) => { const x = w[key]; let y = null; if (out === 'rej') { const t = polRejAt(W, i, L, useRate); y = t ? polRejVal(t, useRate) : null; } else { const t = polPanenAt(W, i, L); y = t ? t.panen : null; } if (x !== null && x !== undefined && y !== null) o.push([x, y]); });
    return { lag: L, ...polCorr(o) };
  });
  return { gh, lag, mode, n, W, rows, useRate, c, bay: polBayCorr(W, n), scanVR: scanFor('V', 'rej'), scanFP: scanFor('F', 'panen'), unit: useRate ? '%' : '' };
}
function polStrength(r) { const a = Math.abs(r); return a < 0.3 ? 'lemah / hampir tidak ada' : (a < 0.6 ? 'sedang' : 'kuat'); }
function polCaveat(c) { return c.n < 6 ? 'n=' + c.n + ' masih kecil, anggap petunjuk' : (c.sig ? 'signifikan (95%)' : 'belum signifikan'); }
function polFmtR(v) { return v === null || v === undefined ? '-' : (v > 0 ? '+' : '') + v.toFixed(2); }
function polF1(n) { return n === null || n === undefined ? '-' : (Math.abs(n) >= 100 ? String(Math.round(n)) : String(parseFloat(n.toFixed(1)))); }

function polBayCountVaries(W) {
  const c = W.filter(w => w.bays.some(x => x !== null)).map(w => w.bays.filter(x => x !== null).length);
  return new Set(c).size > 1;
}
function polPairedWeeks(A) { return A.W.filter(w => w.sess > 0 && w.nPairs > 0).length; }

function polInsights(A) {
  const out = [], L = A.lag, W = A.W, b = A.bay, c = A.c;
  const nB = W.filter(w => w.bays.some(x => x !== null)).length;
  out.push(`${W.length} minggu data (${nB} dengan flowering per bay). Nilai GH = ${A.mode === 'sum' ? 'jumlah semua bay' : 'rata² per bay'}.`);
  if (polPairedWeeks(A) < 3) out.push(`Baru ${polPairedWeeks(A)} minggu yang punya pasangan flowering + kunjungan. Korelasi per bay butuh minimal 3 minggu (idealnya 6–8).`);
  if (A.mode === 'sum' && polBayCountVaries(W)) out.push('Jumlah bay yang terisi berbeda antar minggu, jadi mode "jumlah" tidak sebanding. Pakai "rata² per bay" atau lengkapi semua bay.');
  if (b.spatial.r !== null) out.push(`Antar bay di minggu yang sama: r=${polFmtR(b.spatial.r)}, hubungan ${polStrength(b.spatial.r)} (${b.npts} titik bay-minggu). ` + (b.spatial.r >= 0.3 ? 'Bay yang bunganya lebih banyak cenderung lebih sering dikunjungi lebah.' : (b.spatial.r <= -0.3 ? 'Bay dengan bunga banyak justru lebih sepi kunjungan: sebaran koloni mungkin tidak sesuai sebaran bunga.' : 'Sebaran kunjungan tidak mengikuti sebaran bunga antar bay.')));
  if (b.temporal.r !== null) out.push(`Dalam bay yang sama antar minggu: r=${polFmtR(b.temporal.r)}, hubungan ${polStrength(b.temporal.r)}. ` + (b.temporal.r >= 0.3 ? 'Saat bunga di suatu bay naik, kunjungan ke bay itu ikut naik.' : (b.temporal.r <= -0.3 ? 'Saat bunga di suatu bay naik, kunjungan ke bay itu justru turun.' : 'Perubahan bunga di bay tidak diikuti perubahan kunjungan yang jelas.')));
  const pb = b.perBay.filter(x => x.r !== null && x.n >= 4);
  if (pb.length >= 3) { const hi = pb.reduce((a, x) => x.r > a.r ? x : a), lo = pb.reduce((a, x) => x.r < a.r ? x : a); out.push(`Kunjungan paling mengikuti bunga di Bay ${hi.bay} (r=${polFmtR(hi.r)}); paling tidak di Bay ${lo.bay} (r=${polFmtR(lo.r)}). Tiap bay hanya ${hi.n} minggu, jadi indikatif.`); }
  const latest = [...W].reverse().find(w => w.sess > 0 && w.nPairs >= 5);
  if (latest) out.push(latest.weak.length
    ? `Minggu ${polShortWeek(latest)}: bay dengan bunga banyak tapi kunjungan sepi: ` + latest.weak.map(x => `Bay ${x.bay} (bunga ${polF1(x.f)}, ${polF1(x.v)}/sesi)`).join(', ') + '. Cek posisi koloni atau akses lebah ke bay itu.'
    : `Minggu ${polShortWeek(latest)}: tidak ada bay dengan bunga banyak tapi kunjungan sepi.`);
  if (!W.some(w => w.reject !== null || w.panen !== null)) out.push(`Total panen & reject polinasi belum diisi. Isi lewat ✏️ pada minggu panen (sekitar ${L} minggu setelah flowering) untuk melihat hubungannya.`);
  else out.push(`${c.fp.n} minggu punya pasangan panen +${L} minggu, ${c.vr.n} minggu punya pasangan reject +${L} minggu` + (Math.max(c.fp.n, c.vr.n) < 6 ? '. Butuh minimal 6–8 minggu agar hasilnya bisa dipercaya.' : '.'));
  if (c.fp.r !== null) out.push(`Flowering minggu t vs total panen minggu t+${L}: r=${polFmtR(c.fp.r)}, hubungan ${polStrength(c.fp.r)} (${polCaveat(c.fp)}). ` + (c.fp.r >= 0.3 ? 'Bunga lebih banyak diikuti panen lebih banyak, sesuai harapan.' : 'Belum terlihat bunga banyak → panen banyak.'));
  if (c.vr.r !== null) out.push(`Kunjungan minggu t vs reject minggu t+${L}: r=${polFmtR(c.vr.r)}, hubungan ${polStrength(c.vr.r)} (${polCaveat(c.vr)}). ` + (c.vr.r <= -0.3 ? 'Arah sesuai harapan: kunjungan lebih tinggi cenderung diikuti reject polinasi lebih rendah.' : (c.vr.r >= 0.3 ? 'Arah berlawanan dari harapan; cek faktor lain.' : 'Belum terlihat pengaruh kunjungan terhadap reject.')));
  if (c.wr.r !== null) out.push(`Kunjungan di area bunga (dibobot flowering per bay) vs reject +${L}: r=${polFmtR(c.wr.r)} (${polCaveat(c.wr)}).`);
  if (c.mr.r !== null) out.push(`Kecocokan sebaran bunga–kunjungan antar bay vs reject +${L}: r=${polFmtR(c.mr.r)} (${polCaveat(c.mr)}). ` + (c.mr.r <= -0.3 ? 'Makin cocok sebarannya, reject cenderung makin rendah.' : (c.mr.r >= 0.3 ? 'Arah berlawanan dari harapan.' : 'Belum terlihat hubungan yang jelas.')));
  const sc = A.scanVR.filter(x => x.r !== null && x.n >= 4);
  if (sc.length >= 2) { const bb = sc.reduce((a, x) => Math.abs(x.r) > Math.abs(a.r) ? x : a); out.push(`Jeda dengan hubungan terkuat (kunjungan → reject): ${bb.lag} minggu (r=${polFmtR(bb.r)}, n=${bb.n}), indikatif.`); }
  out.push('Korelasi bukan bukti sebab-akibat; titik antar-bay dalam satu minggu tidak sepenuhnya independen, dan cuaca, hama, serta perawatan juga memengaruhi reject.');
  return out;
}

// ---------- tampilan di layar ----------
function polHeatHtml(A, kind) {
  const Ws = A.W.slice(-8), n = A.n;
  const get = (w, b) => kind === 'F' ? w.bays[b] : w.vb[b];
  let max = 0; Ws.forEach(w => { for (let b = 0; b < n; b++) { const v = get(w, b); if (v !== null && v > max) max = v; } });
  const color = v => { if (v === null || !max) return ''; const t = v / max; return `background:rgb(${Math.round(246 - t * 172)},${Math.round(250 - t * 126)},${Math.round(240 - t * 196)});color:${t > 0.6 ? '#fff' : '#222'};`; };
  let h = '<table class="weather-table" style="text-align:center;"><thead><tr><th>Bay</th>' + Ws.map(w => `<th style="font-size:10px;">${qcEsc(polShortWeek(w))}</th>`).join('') + '<th>Rata²</th></tr></thead><tbody>';
  for (let b = 0; b < n; b++) {
    const arr = Ws.map(w => get(w, b)).filter(v => v !== null);
    h += `<tr><td><b>${b + 1}</b></td>` + Ws.map(w => { const v = get(w, b); return `<td style="${color(v)}">${v === null ? '-' : polF1(v)}</td>`; }).join('') + `<td><b>${arr.length ? polF1(polMean(arr)) : '-'}</b></td></tr>`;
  }
  h += `<tr style="background:#eef3e6;"><td><b>${A.mode === 'sum' ? 'Jumlah' : 'Rata²'}</b></td>` + Ws.map(w => `<td><b>${polF1(kind === 'F' ? w.F : w.V)}</b></td>`).join('') + '<td></td></tr></tbody></table>';
  return h;
}

function polDetailHtml(A, gh, lag) {
  const head = t => `<div style="font-size:12px;font-weight:700;color:#2d5016;margin:14px 0 6px;text-transform:uppercase;">${t}</div>`;
  const rejAvg = A.rows.filter(r => r.rej !== null).map(r => r.rej), mean = rejAvg.length ? polMean(rejAvg) : null;
  const wk = A.rows.slice().reverse().slice(0, 12).map(r => {
    const col = (r.rej !== null && mean !== null && rejAvg.length >= 3) ? (r.rej > mean * 1.2 ? '#c62828' : (r.rej < mean * 0.8 ? '#2e7d32' : '#222')) : '#222';
    return `<tr><td>${qcEsc(polShortWeek(r))}</td><td><b>${polF1(r.F)}</b></td><td>${r.sess}${r.sess && r.sess < 3 ? ' ⚠️' : ''}</td><td>${polF1(r.V)}</td><td>${polF1(r.visW)}</td><td>${r.match === null ? '-' : polFmtR(r.match)}</td>` +
      `<td>${r.panenAt === null ? '<span style="color:#aaa;">-</span>' : polF1(r.panenAt)}</td><td style="color:${col};font-weight:700;">${r.rej === null ? '<span style="color:#aaa;font-weight:400;">-</span>' : polF1(r.rej) + A.unit}</td></tr>`;
  }).join('');
  const cr = (label, c) => `<tr><td>${label}</td><td>${c.n}</td><td><b>${polFmtR(c.r)}</b></td><td>${polFmtR(c.rho)}</td><td style="font-size:11px;">${c.r === null ? 'data belum cukup' : polStrength(c.r) + '<br>' + polCaveat(c)}</td></tr>`;
  const b = A.bay;
  const warn = [];
  if (polPairedWeeks(A) < 3) warn.push(`Baru <b>${polPairedWeeks(A)} minggu</b> yang punya pasangan flowering + kunjungan. Korelasi per bay (kolom r) baru muncul setelah <b>minimal 3 minggu</b>, dan baru bisa dipercaya sekitar 6–8 minggu.`);
  if (A.mode === 'sum' && polBayCountVaries(A.W)) warn.push('Jumlah bay yang terisi <b>berbeda antar minggu</b>, jadi mode "jumlah" tidak sebanding. Pakai "rata² per bay" atau lengkapi semua bay.');
  const html =
    (warn.length ? '<div style="background:#fff3e0;border:1px solid #fb8c00;border-radius:8px;padding:8px 10px;font-size:12px;margin-bottom:6px;">⚠️ ' + warn.join('<br>⚠️ ') + '</div>' : '') +
    head('Ringkasan GH per minggu · ' + gh) +
    '<table class="weather-table"><thead><tr><th>Minggu</th><th>Flower</th><th>Sesi</th><th>Kunj</th><th>Dibobot</th><th>Cocok</th><th>Panen +' + lag + '</th><th>Reject +' + lag + '</th></tr></thead><tbody>' + wk + '</tbody></table>' +
    `<div style="font-size:11px;color:#888;margin:4px 0;">Flower &amp; Kunj = ${A.mode === 'sum' ? 'jumlah semua bay' : 'rata² per bay'} (kunjungan per sesi). <b>Dibobot</b> = kunjungan yang dirasakan bunga (dibobot flowering tiap bay). <b>Cocok</b> = korelasi sebaran bunga vs kunjungan antar bay. Panen/Reject = di minggu +${lag} (reject ${A.useRate ? 'dalam % dari panen' : 'dalam jumlah; isi total panen supaya jadi %'}). ⚠️ = kurang dari 3 sesi.</div>` +
    head('Flowering per bay (minggu × bay)') + polHeatHtml(A, 'F') +
    head('Kunjungan lebah per bay (rata² per sesi)') + polHeatHtml(A, 'V') +
    head('Per bay: kunjungan vs flowering antar minggu') +
    `<table class="weather-table"><thead><tr><th>Bay</th><th>Bunga rata²</th><th>Kunj rata²</th><th>n</th><th>r</th></tr></thead><tbody>` +
    b.perBay.filter(x => x.n > 0).map(x => `<tr><td><b>${x.bay}</b></td><td>${polF1(x.f)}</td><td>${polF1(x.v)}</td><td>${x.n}${x.n < 6 ? ' ⚠️' : ''}</td><td><b>${polFmtR(x.r)}</b></td></tr>`).join('') + '</tbody></table>' +
    '<div style="font-size:11px;color:#888;margin:4px 0;">n = jumlah minggu yang punya bunga + kunjungan di bay itu. r muncul kalau n ≥ 3. Bay tanpa data bunga disembunyikan.</div>' +
    `<table class="weather-table" style="margin-top:8px;"><thead><tr><th>Seluruh bay</th><th>n</th><th>r</th><th>ρ</th><th>Arti</th></tr></thead><tbody>` +
    cr('Semua titik bay-minggu', b.pooled) + cr('Antar bay (minggu sama)', b.spatial) + cr('Dalam bay (antar minggu)', b.temporal) + '</tbody></table>' +
    head('Hubungan dengan panen & reject GH (jeda ' + lag + ' minggu)') +
    '<table class="weather-table"><thead><tr><th>Hubungan</th><th>n</th><th>r</th><th>ρ</th><th>Arti</th></tr></thead><tbody>' +
    cr('Flowering ↔ kunjungan (minggu sama)', A.c.vf) + cr('Flowering → panen +' + lag, A.c.fp) + cr('Flowering → reject +' + lag, A.c.fr) + cr('Kunjungan → reject +' + lag, A.c.vr) + cr('Kunj dibobot → reject +' + lag, A.c.wr) + cr('Kecocokan bay → reject +' + lag, A.c.mr) + '</tbody></table>' +
    head('Menurut jeda (r)') +
    '<table class="weather-table"><thead><tr><th>Jeda</th>' + A.scanVR.map(x => `<th>${x.lag} mgg</th>`).join('') + '</tr></thead><tbody>' +
    '<tr><td>Kunj → reject</td>' + A.scanVR.map(x => `<td>${x.n >= 3 ? polFmtR(x.r) : '-'}</td>`).join('') + '</tr>' +
    '<tr><td>Flower → panen</td>' + A.scanFP.map(x => `<td>${x.n >= 3 ? polFmtR(x.r) : '-'}</td>`).join('') + '</tr></tbody></table>' +
    '<div style="background:#fff8e1;border:1px solid #f0b429;border-radius:8px;padding:10px 12px;margin-top:14px;font-size:13px;"><b>Kesimpulan otomatis</b><ul style="margin:6px 0 0 18px;padding:0;">' + polInsights(A).map(t => `<li style="margin-bottom:4px;">${qcEsc(t)}</li>`).join('') + '</ul></div>';
  return html;
}

// ---------- tampilan ringkas: verdict + grafik ----------
function polBest(scan, dir) {
  const ok = scan.filter(x => x.r !== null && x.n >= 4);
  return ok.length ? ok.reduce((a, x) => x.r * dir > a.r * dir ? x : a) : null;
}
function polResolveLag(gh, mode, sel) {
  if (sel !== 'auto') return parseInt(sel, 10);
  const b = polBest(polAnalyze(gh, 4, mode).scanVR, -1);
  return b ? b.lag : 4;
}
function polVerdict(A) {
  const c = A.c.vr, few = c.n < 6;
  if (c.r === null) return { ic: '⏳', t: 'Data belum cukup', s: A.W.some(w => w.reject !== null || w.panen !== null) ? 'Baru ' + c.n + ' minggu berpasangan, butuh minimal 4.' : 'Isi total panen & reject polinasi (✏️) di minggu panen.', col: '#616161', bg: '#f5f5f5' };
  if (c.r <= -0.3) return { ic: few ? '🟡' : '✅', t: few ? 'Condong membantu' : 'Lebah membantu', s: 'Kunjungan naik → reject turun (r ' + polFmtR(c.r) + ', ' + c.n + ' minggu)' + (few ? ' · data masih sedikit' : ''), col: '#2e7d32', bg: '#e8f5e9' };
  if (c.r >= 0.3) return { ic: '🔴', t: 'Belum sesuai harapan', s: 'Kunjungan naik tapi reject ikut naik (r ' + polFmtR(c.r) + '). Cek hama, suhu, perawatan.', col: '#c62828', bg: '#ffebee' };
  return { ic: '⚪', t: 'Belum terlihat pengaruh', s: 'r ' + polFmtR(c.r) + ' (' + c.n + ' minggu)', col: '#616161', bg: '#f5f5f5' };
}
// grafik batang r per jeda; hijau = searah harapan, oranye = berlawanan, ★ = paling cocok
function polLagChart(scan, dir, best) {
  const W = 320, H = 150, z = 66, amp = 46, bw = 26, step = 42, x0 = 12;
  let s = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:440px;display:block;margin:auto;font-family:sans-serif;"><line x1="4" x2="${W - 4}" y1="${z}" y2="${z}" stroke="#bbb"/>`;
  scan.forEach((x, i) => {
    const cx = x0 + i * step, mid = cx + bw / 2, ok = x.r !== null && x.n >= 4;
    if (ok) {
      const h = Math.max(2, Math.abs(x.r) * amp), good = x.r * dir > 0, isB = best && best.lag === x.lag, y = x.r >= 0 ? z - h : z;
      const col = good ? (isB ? '#2e7d32' : '#a5d6a7') : (isB ? '#e65100' : '#ffcc80');
      s += `<rect x="${cx}" y="${y}" width="${bw}" height="${h}" rx="3" fill="${col}"${isB ? ' stroke="#1b1b1b" stroke-width="1.5"' : ''}/>`;
      s += `<text x="${mid}" y="${x.r >= 0 ? y - 4 : y + h + 11}" font-size="10" text-anchor="middle" ${isB ? 'font-weight="700"' : ''} fill="#333">${polFmtR(x.r)}</text>`;
      if (isB) s += `<text x="${mid}" y="${x.r >= 0 ? y - 16 : y + h + 23}" font-size="11" text-anchor="middle" fill="#f9a825">★</text>`;
    } else s += `<text x="${mid}" y="${z - 5}" font-size="9" text-anchor="middle" fill="#bbb">–</text>`;
    s += `<text x="${mid}" y="${H - 20}" font-size="11" text-anchor="middle" font-weight="700" fill="#333">${x.lag}</text><text x="${mid}" y="${H - 8}" font-size="8" text-anchor="middle" fill="#999">n=${x.n}</text>`;
  });
  return s + '</svg><div style="font-size:11px;color:#888;text-align:center;">jeda (minggu)</div>';
}
function polLagLine(best, dir, goodTxt) {
  if (!best) return 'Belum cukup data (butuh ≥4 minggu berpasangan per jeda).';
  const good = best.r * dir > 0, weak = Math.abs(best.r) < 0.3;
  return `<b>Paling cocok: ${best.lag} minggu</b> (r ${polFmtR(best.r)}${best.n < 6 ? ', n=' + best.n + ' masih sedikit' : ''}). ` + (!good || weak ? 'Hubungannya lemah / belum sesuai harapan.' : goodTxt);
}
function polWeekChart(A) {
  const R = A.rows.slice(-12); if (R.length < 2) return '';
  const W = 320, H = 150, L = 8, T = 10, B = 24, cw = W - 16, ch = H - T - B;
  const X = i => L + i * cw / (R.length - 1);
  const ser = [{ k: 'F', c: '#e91e63' }, { k: 'V', c: '#f9a825' }, { k: 'rej', c: '#c62828', d: '4 3' }];
  let s = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:440px;display:block;margin:auto;font-family:sans-serif;"><line x1="${L}" x2="${W - 8}" y1="${T + ch}" y2="${T + ch}" stroke="#ccc"/>`;
  ser.forEach(se => {
    const v = R.map(r => r[se.k]), mx = Math.max(0, ...v.filter(x => x !== null && x !== undefined)); if (!mx) return;
    let d = '', pen = false, dots = '';
    v.forEach((x, i) => { if (x === null || x === undefined) { pen = false; return; } const px = X(i), py = T + ch - x / mx * ch; d += (pen ? 'L' : 'M') + px.toFixed(1) + ' ' + py.toFixed(1); pen = true; dots += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="2.6" fill="${se.c}"/>`; });
    s += `<path d="${d}" fill="none" stroke="${se.c}" stroke-width="2"${se.d ? ' stroke-dasharray="' + se.d + '"' : ''}/>` + dots;
  });
  [0, Math.floor((R.length - 1) / 2), R.length - 1].filter((v, i, a) => a.indexOf(v) === i).forEach(i => { s += `<text x="${X(i)}" y="${H - 8}" font-size="9" text-anchor="${i === 0 ? 'start' : (i === R.length - 1 ? 'end' : 'middle')}" fill="#888">${qcEsc(polShortWeek(R[i]))}</text>`; });
  return s + `</svg><div style="font-size:11px;color:#555;text-align:center;margin-top:2px;"><span style="color:#e91e63;">●</span> Bunga &nbsp;<span style="color:#f9a825;">●</span> Kunjungan &nbsp;<span style="color:#c62828;">┅</span> Reject (+${A.lag} mgg)</div>`;
}
function polRender() {
  const box = document.getElementById('polOut'); if (!box) return;
  const gh = document.getElementById('polGh').value, mode = document.getElementById('polMode').value, sel = document.getElementById('polLag').value;
  const lag = polResolveLag(gh, mode, sel), A = polAnalyze(gh, lag, mode);
  if (!A.W.length) { box.innerHTML = '<div style="text-align:center;color:#999;padding:16px 0;font-size:13px;">Belum ada data flowering untuk ' + gh + '. Isi di kotak input di atas atau impor dari Excel.</div>'; return; }
  const card = (t, inner) => `<div style="border:1px solid #e0e0e0;border-radius:10px;padding:10px;margin-top:10px;background:#fff;"><div style="font-size:12px;font-weight:700;color:#2d5016;margin-bottom:6px;">${t}</div>${inner}</div>`;
  const line = t => `<div style="font-size:12.5px;margin-top:6px;color:#333;">${t}</div>`;
  const v = polVerdict(A), bVR = polBest(A.scanVR, -1), bFP = polBest(A.scanFP, 1);
  const latest = [...A.W].reverse().find(w => w.sess > 0 && w.nPairs >= 5);
  const weak = latest ? (latest.weak.length ? latest.weak.map(x => `<span style="display:inline-block;background:#ffebee;color:#c62828;border-radius:12px;padding:3px 9px;margin:2px 4px 2px 0;font-size:12px;"><b>Bay ${x.bay}</b> · bunga ${polF1(x.f)} · ${polF1(x.v)}/sesi</span>`).join('') + line('Bunga banyak tapi kunjungan sepi → geser / cek koloni.') : '<span style="color:#2e7d32;font-size:13px;">✅ Semua bay berbunga banyak sudah dikunjungi.</span>') : '<span style="color:#999;font-size:12px;">Butuh data kunjungan + flowering ≥5 bay.</span>';
  box.innerHTML =
    `<div style="background:${v.bg};border-left:5px solid ${v.col};border-radius:8px;padding:10px 12px;"><div style="font-size:17px;font-weight:700;color:${v.col};">${v.ic} ${v.t}</div><div style="font-size:12.5px;margin-top:3px;color:#333;">${qcEsc(v.s)}</div><div style="font-size:11px;color:#888;margin-top:3px;">Jeda dipakai: ${lag} minggu${sel === 'auto' ? ' (otomatis)' : ''}</div></div>` +
    card('Kunjungan lebah → Reject polinasi: jeda mana paling cocok?', polLagChart(A.scanVR, -1, bVR) + line(polLagLine(bVR, -1, 'Kunjungan tinggi diikuti reject lebih rendah.'))) +
    card('Bunga → Panen: jeda mana paling cocok?', polLagChart(A.scanFP, 1, bFP) + line(polLagLine(bFP, 1, 'Bunga banyak diikuti panen lebih banyak.'))) +
    card('Per minggu (skala relatif)', polWeekChart(A)) +
    card('Bay yang perlu dicek' + (latest ? ' · minggu ' + qcEsc(polShortWeek(latest)) : ''), weak) +
    `<details style="margin-top:12px;"><summary style="cursor:pointer;font-size:13px;color:#2d5016;font-weight:700;">📋 Detail angka (tabel, peta panas, korelasi)</summary>${polDetailHtml(A, gh, lag)}</details>`;
}

function renderPolinasiTab() {
  const $ = x => document.getElementById(x);
  if (!renderPolinasiTab._i) {
    renderPolinasiTab._i = true;
    const g = floRows('GH 1').length > floRows('GH 2').length ? 'GH 1' : 'GH 2';
    $('polGh').value = g; $('floGh').value = g; $('floImpGh').value = g; floBuildBayInputs(false); floDefaults();
  }
  floRender();
  polRender();
}

// ---------- laporan gambar / PDF ----------
function polModel(gh, lag, mode) {
  const A = polAnalyze(gh, lag, mode), now = new Date();
  const first = A.W.length ? A.W[0].from : null, last = A.W.length ? A.W[A.W.length - 1].to : null;
  return {
    A, gh, lag, mode, label: 'Polinasi · ' + gh + ' · jeda ' + lag + ' minggu',
    sub: 'PT. Agri Wangi Berry · ' + gh + (first ? ' · ' + repTgl(first) + ' – ' + repTgl(last) : ''),
    stamp: repTgl(getLocalDate()) + ' ' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0')
  };
}
function polReportOpen() {
  const gh = document.getElementById('polGh').value, mode = document.getElementById('polMode').value, lag = polResolveLag(gh, mode, document.getElementById('polLag').value);
  const m = polModel(gh, lag, mode);
  if (!m.A.W.length) { showToast('Belum Ada Data', 'Isi flowering untuk ' + gh + ' dulu.', 'error', 3500); return; }
  const last = m.A.W[m.A.W.length - 1];
  return trepShow(m, 'Laporan Polinasi ' + gh.replace(' ', '') + ' ' + last.to, polBlocks);
}

function polBlocks(m, ck) {
  const { F, wrap, fit } = ck, A = m.A;
  const W = 1080, PAD = 28, CW = W - PAD * 2, G = '#2d5016', blocks = [], info = ck.info, n = A.n;
  const section = t => blocks.push({ h: 44, keep: true, draw(ctx, y) { ctx.fillStyle = G; ctx.fillRect(PAD, y + 4, 7, 30); ctx.font = F(26, true); ctx.fillText(t, PAD + 18, y + 29); } });
  const modeTxt = A.mode === 'sum' ? 'jumlah semua bay' : 'rata² per bay';

  blocks.push({ h: 118, draw(ctx, y) {
    ctx.fillStyle = G; ctx.font = F(38, true); ctx.fillText('Laporan Analisis Polinasi' + (info.total > 1 ? '  (' + info.n + '/' + info.total + ')' : ''), PAD, y + 40);
    ctx.fillStyle = '#222'; ctx.font = F(24, true); ctx.fillText(fit(ctx, m.label, CW), PAD, y + 74);
    ctx.fillStyle = '#555'; ctx.font = F(20); ctx.fillText(fit(ctx, m.sub, CW), PAD, y + 100);
    ctx.fillStyle = G; ctx.fillRect(PAD, y + 110, CW, 4);
  } });

  const lastW = A.W[A.W.length - 1], lastV = [...A.W].reverse().find(w => w.sess > 0 && w.V !== null), withVis = [...A.W].reverse().find(w => w.sess > 0 && w.nPairs >= 5);
  const cards = [
    { n: String(A.W.length), l: 'minggu data' }, { n: polF1(lastW.F), l: 'flowering terakhir' }, { n: polF1(lastV ? lastV.V : null), l: 'kunjungan terakhir' },
    { n: polFmtR(A.bay.spatial.r), l: 'r bunga↔kunj antar bay' }, { n: polFmtR(A.c.vr.r), l: 'r kunj → reject' }, { n: withVis ? String(withVis.weak.length) : '-', l: 'bay rawan terakhir' }
  ];
  blocks.push({ h: 96, draw(ctx, y) {
    const gap = 10, bw = (CW - gap * 5) / 6;
    cards.forEach((c, i) => {
      const x = PAD + i * (bw + gap);
      ctx.fillStyle = '#f6faf0'; ctx.fillRect(x, y, bw, 88); ctx.strokeStyle = '#d7e3c8'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, 87);
      ctx.textAlign = 'center'; ctx.fillStyle = G; ctx.font = F(30, true); ctx.fillText(fit(ctx, c.n, bw - 8), x + bw / 2, y + 38);
      ctx.fillStyle = '#555'; ctx.font = F(14); ctx.fillText(fit(ctx, c.l, bw - 6), x + bw / 2, y + 66); ctx.textAlign = 'left';
    });
  } });

  { const ins = polInsights(A).map(t => wrap('• ' + t, CW - 40, F(19))), hh = 20 + 34 + ins.reduce((a, l) => a + l.length * 26, 0) + 10;
    blocks.push({ h: hh, draw(ctx, y) {
      ctx.fillStyle = '#fff8e1'; ctx.fillRect(PAD, y, CW, hh); ctx.strokeStyle = '#f0b429'; ctx.lineWidth = 2; ctx.strokeRect(PAD + 1, y + 1, CW - 2, hh - 2);
      ctx.fillStyle = '#222'; ctx.font = F(22, true); ctx.fillText('Kesimpulan otomatis', PAD + 18, y + 34);
      ctx.font = F(19); let yy = y + 40; ins.forEach(l => l.forEach(t => { yy += 26; ctx.fillText(t, PAD + 18, yy - 4); }));
    } }); }

  // grafik mingguan: flowering (kiri) vs kunjungan (kanan)
  const Wk = A.W.slice(-10);
  if (Wk.length >= 2) {
    section('Flowering vs kunjungan per minggu');
    const maxV = Math.max(1, ...Wk.map(w => w.V || 0));
    const series = [{ name: 'Flowering (' + modeTxt + ')', color: '#e11d48', data: Wk.map(w => w.F) }, { name: 'Kunjungan / sesi (sumbu kanan)', color: '#2d5016', data: Wk.map(w => w.V === null ? null : w.V), axis: 'r', dash: true }];
    blocks.push({ h: 340, draw(ctx, y) { trepChart(ctx, F, PAD, y, CW, 340, { labels: Wk.map(w => w.from.slice(8) + '/' + w.from.slice(5, 7)), series, right: true, rmax: trepNice(maxV * 1.1) }); } });
  }

  // peta panas bay × minggu
  const heat = (kind, title) => {
    const Ws = A.W.slice(-9), nc = Ws.length, firstW = 96, lastWd = 110, cwid = (CW - firstW - lastWd) / Math.max(1, nc), rowH = 38, headH = 56;
    const get = (w, b) => kind === 'F' ? w.bays[b] : w.vb[b];
    let max = 0; Ws.forEach(w => { for (let b = 0; b < n; b++) { const v = get(w, b); if (v !== null && v > max) max = v; } });
    section(title);
    blocks.push({ h: headH + n * rowH + rowH + 4, draw(ctx, y) {
      ctx.strokeStyle = '#cccccc'; ctx.lineWidth = 1;
      const box = (x, yy, w, h, fill) => { if (fill) { ctx.fillStyle = fill; ctx.fillRect(x, yy, w, h); } ctx.strokeRect(x + 0.5, yy + 0.5, w - 1, h - 1); };
      ctx.textAlign = 'center';
      box(PAD, y, firstW, headH, '#eef3e6'); ctx.fillStyle = '#222'; ctx.font = F(16, true); ctx.fillText('BAY', PAD + firstW / 2, y + 34);
      Ws.forEach((w, j) => { const x = PAD + firstW + j * cwid; box(x, y, cwid, headH, '#eef3e6'); ctx.fillStyle = '#222'; ctx.font = F(nc > 7 ? 15 : 17, true); ctx.fillText((+w.from.slice(8)) + '–' + (+w.to.slice(8)), x + cwid / 2, y + 24); ctx.fillStyle = '#666'; ctx.font = F(14); ctx.fillText(REP_BULAN[+w.to.slice(5, 7) - 1], x + cwid / 2, y + 44); });
      const xl = PAD + firstW + nc * cwid; box(xl, y, lastWd, headH, '#eef3e6'); ctx.fillStyle = '#222'; ctx.font = F(16, true); ctx.fillText('RATA²', xl + lastWd / 2, y + 34);
      for (let b = 0; b < n; b++) {
        const yy = y + headH + b * rowH, arr = Ws.map(w => get(w, b)).filter(v => v !== null);
        box(PAD, yy, firstW, rowH, '#fff'); ctx.fillStyle = '#222'; ctx.font = F(19, true); ctx.fillText('Bay ' + (b + 1), PAD + firstW / 2, yy + 27);
        Ws.forEach((w, j) => {
          const x = PAD + firstW + j * cwid, v = get(w, b);
          if (v !== null) { const t = max ? v / max : 0; box(x, yy, cwid, rowH, `rgb(${Math.round(246 - t * 172)},${Math.round(250 - t * 126)},${Math.round(240 - t * 196)})`); ctx.fillStyle = t > 0.6 ? '#fff' : '#222'; ctx.font = F(nc > 7 ? 17 : 19); ctx.fillText(polF1(v), x + cwid / 2, yy + 27); }
          else { box(x, yy, cwid, rowH, '#fafafa'); ctx.fillStyle = '#aaa'; ctx.font = F(19); ctx.fillText('-', x + cwid / 2, yy + 27); }
        });
        box(xl, yy, lastWd, rowH, '#f6faf0'); ctx.fillStyle = G; ctx.font = F(20, true); ctx.fillText(arr.length ? polF1(polMean(arr)) : '-', xl + lastWd / 2, yy + 27);
      }
      const fy = y + headH + n * rowH;
      box(PAD, fy, firstW, rowH, '#eef3e6'); ctx.fillStyle = '#222'; ctx.font = F(15, true); ctx.fillText(A.mode === 'sum' ? 'Jumlah' : 'Rata²', PAD + firstW / 2, fy + 26);
      Ws.forEach((w, j) => { const x = PAD + firstW + j * cwid; box(x, fy, cwid, rowH, '#eef3e6'); ctx.fillStyle = G; ctx.font = F(18, true); ctx.fillText(polF1(kind === 'F' ? w.F : w.V), x + cwid / 2, fy + 27); });
      box(xl, fy, lastWd, rowH, '#eef3e6'); ctx.textAlign = 'left';
    } });
  };
  heat('F', 'Flowering per bay (minggu × bay)');
  heat('V', 'Kunjungan lebah per bay (rata² per sesi)');

  // ringkasan GH per minggu
  { section('Ringkasan GH per minggu');
    const rows = A.rows.slice(-12), cw = [196, 120, 100, 120, 130, 110, 120, 128], rowH = 44;
    blocks.push({ h: 38 + rows.length * rowH + 50, draw(ctx, y) {
      const heads = ['MINGGU', 'FLOWER', 'SESI', 'KUNJ', 'DIBOBOT', 'COCOK', 'PANEN +' + A.lag, 'REJECT +' + A.lag + (A.useRate ? ' %' : '')]; let x = PAD;
      ctx.strokeStyle = '#cccccc'; ctx.lineWidth = 1;
      heads.forEach((t, i) => { ctx.fillStyle = '#eef3e6'; ctx.fillRect(x, y, cw[i], 36); ctx.strokeRect(x + 0.5, y + 0.5, cw[i] - 1, 35); ctx.fillStyle = '#222'; ctx.font = F(13, true); ctx.fillText(t, x + 8, y + 24); x += cw[i]; });
      const rv = rows.filter(r => r.rej !== null).map(r => r.rej), mean = rv.length ? polMean(rv) : null;
      rows.forEach((r, k) => {
        const yy = y + 36 + k * rowH; x = PAD;
        cw.forEach(c => { ctx.strokeStyle = '#cccccc'; ctx.strokeRect(x + 0.5, yy + 0.5, c - 1, rowH - 1); x += c; });
        const vals = [polShortWeek(r), polF1(r.F), r.sess + (r.sess && r.sess < 3 ? ' ⚠' : ''), polF1(r.V), polF1(r.visW), r.match === null ? '-' : polFmtR(r.match), r.panenAt === null ? '-' : polF1(r.panenAt), r.rej === null ? '-' : polF1(r.rej) + (A.useRate ? '%' : '')];
        x = PAD;
        vals.forEach((v, i) => {
          ctx.fillStyle = i === 7 && r.rej !== null && mean !== null && rv.length >= 3 ? (r.rej > mean * 1.2 ? '#c62828' : (r.rej < mean * 0.8 ? '#2e7d32' : '#222')) : (i === 1 ? '#e11d48' : (i === 3 ? G : '#222'));
          ctx.font = F(i === 0 ? 18 : 19, i === 1 || i === 3 || i === 7); ctx.fillText(fit(ctx, String(v), cw[i] - 14), x + 8, yy + 29); x += cw[i];
        });
      });
      ctx.fillStyle = '#888'; ctx.font = F(14);
      ctx.fillText('Flower & Kunj = ' + modeTxt + '. Dibobot = kunjungan yang dirasakan bunga. Cocok = r sebaran bunga vs kunjungan antar bay. ⚠ = kurang dari 3 sesi.', PAD, y + 36 + rows.length * rowH + 22);
      ctx.fillText('Reject ' + (A.useRate ? 'dalam % dari total panen' : 'dalam jumlah') + '; merah/hijau = di atas/bawah rata² reject.', PAD, y + 36 + rows.length * rowH + 42);
    } }); }

  // korelasi per bay
  { section('Per bay: kunjungan vs flowering antar minggu');
    const cw = [100, 160, 160, 90, 130, 384], rowH = 40, pb = A.bay.perBay.filter(x => x.n > 0);
    blocks.push({ h: 38 + pb.length * rowH + 4, draw(ctx, y) {
      const heads = ['BAY', 'BUNGA RATA²', 'KUNJ RATA²', 'n', 'r', 'ARTI']; let x = PAD;
      ctx.strokeStyle = '#cccccc'; ctx.lineWidth = 1;
      heads.forEach((t, i) => { ctx.fillStyle = '#eef3e6'; ctx.fillRect(x, y, cw[i], 36); ctx.strokeRect(x + 0.5, y + 0.5, cw[i] - 1, 35); ctx.fillStyle = '#222'; ctx.font = F(14, true); ctx.fillText(t, x + 9, y + 24); x += cw[i]; });
      pb.forEach((r, k) => {
        const yy = y + 36 + k * rowH; x = PAD;
        cw.forEach(c => { ctx.strokeStyle = '#cccccc'; ctx.strokeRect(x + 0.5, yy + 0.5, c - 1, rowH - 1); x += c; });
        const arti = r.r === null ? 'data belum cukup' : polStrength(r.r) + (r.n < 6 ? ' · n kecil' : '');
        const vals = ['Bay ' + r.bay, polF1(r.f), polF1(r.v), r.n + (r.n < 6 ? ' ⚠' : ''), polFmtR(r.r), arti]; x = PAD;
        vals.forEach((v, i) => { ctx.fillStyle = i === 4 && r.r !== null ? (r.r >= 0.3 ? '#2e7d32' : (r.r <= -0.3 ? '#c62828' : '#222')) : '#222'; ctx.font = F(19, i === 0 || i === 4); ctx.fillText(fit(ctx, String(v), cw[i] - 16), x + 9, yy + 27); x += cw[i]; });
      });
    } });
    const b = A.bay, lines = [['Semua titik bay-minggu', b.pooled], ['Antar bay (minggu sama)', b.spatial], ['Dalam bay (antar minggu)', b.temporal]].map(([l, c]) => wrap(l + ': r=' + polFmtR(c.r) + ', ρ=' + polFmtR(c.rho) + ' (n=' + c.n + (c.r !== null ? ', ' + polStrength(c.r) : '') + ')', CW - 30, F(19)));
    const hh = 16 + lines.reduce((a, l) => a + l.length * 26, 0);
    blocks.push({ h: hh, draw(ctx, y) { ctx.fillStyle = '#f6faf0'; ctx.fillRect(PAD, y, CW, hh); ctx.strokeStyle = '#d7e3c8'; ctx.strokeRect(PAD + 0.5, y + 0.5, CW - 1, hh - 1); ctx.fillStyle = '#222'; ctx.font = F(19); let yy = y + 6; lines.forEach(l => l.forEach(t => { yy += 26; ctx.fillText(t, PAD + 15, yy - 4); })); } }); }

  // hubungan dengan panen & reject GH
  { section('Hubungan dengan panen & reject GH (jeda ' + A.lag + ' minggu)');
    const cw = [470, 80, 110, 110, 254], rowH = 50, c = A.c;
    const rowsC = [['Flowering ↔ kunjungan (minggu sama)', c.vf], ['Flowering → panen +' + A.lag, c.fp], ['Flowering → reject +' + A.lag, c.fr], ['Kunjungan → reject +' + A.lag, c.vr], ['Kunj dibobot flowering → reject +' + A.lag, c.wr], ['Kecocokan bay → reject +' + A.lag, c.mr]];
    blocks.push({ h: 38 + rowsC.length * rowH + 8, draw(ctx, y) {
      const heads = ['HUBUNGAN', 'n', 'r', 'ρ', 'ARTI']; let x = PAD;
      ctx.strokeStyle = '#cccccc'; ctx.lineWidth = 1;
      heads.forEach((t, i) => { ctx.fillStyle = '#eef3e6'; ctx.fillRect(x, y, cw[i], 36); ctx.strokeRect(x + 0.5, y + 0.5, cw[i] - 1, 35); ctx.fillStyle = '#222'; ctx.font = F(14, true); ctx.fillText(t, x + 9, y + 24); x += cw[i]; });
      rowsC.forEach(([l, r], k) => {
        const yy = y + 36 + k * rowH; x = PAD;
        cw.forEach(w => { ctx.strokeStyle = '#cccccc'; ctx.strokeRect(x + 0.5, yy + 0.5, w - 1, rowH - 1); x += w; });
        x = PAD; ctx.fillStyle = '#222'; ctx.font = F(19); ctx.fillText(fit(ctx, l, cw[0] - 16), x + 9, yy + 31); x += cw[0];
        ctx.fillText(String(r.n), x + 9, yy + 31); x += cw[1];
        ctx.font = F(20, true); ctx.fillStyle = r.r === null ? '#888' : '#222'; ctx.fillText(polFmtR(r.r), x + 9, yy + 31); x += cw[2];
        ctx.font = F(19); ctx.fillStyle = '#444'; ctx.fillText(polFmtR(r.rho), x + 9, yy + 31); x += cw[3];
        ctx.font = F(15); ctx.fillStyle = '#555';
        if (r.r === null) ctx.fillText('data belum cukup', x + 9, yy + 31); else { ctx.fillText(polStrength(r.r), x + 9, yy + 22); ctx.fillText(polCaveat(r), x + 9, yy + 41); }
      });
    } });
    const sc = [['Kunj → reject', A.scanVR], ['Flower → panen', A.scanFP]];
    blocks.push({ h: 36 + 2 * 40 + 28, draw(ctx, y) {
      const w0 = 220, wc = (CW - w0) / 6; ctx.strokeStyle = '#cccccc'; ctx.lineWidth = 1; ctx.textAlign = 'left';
      ctx.fillStyle = '#eef3e6'; ctx.fillRect(PAD, y, CW, 36); ctx.strokeRect(PAD + 0.5, y + 0.5, CW - 1, 35); ctx.fillStyle = '#222'; ctx.font = F(14, true); ctx.fillText('r MENURUT JEDA', PAD + 9, y + 24);
      for (let i = 0; i < 6; i++) { ctx.textAlign = 'center'; ctx.fillText(i + ' mgg', PAD + w0 + i * wc + wc / 2, y + 24); }
      sc.forEach(([l, arr], k) => {
        const yy = y + 36 + k * 40; ctx.textAlign = 'left'; ctx.strokeRect(PAD + 0.5, yy + 0.5, w0 - 1, 39); ctx.fillStyle = '#222'; ctx.font = F(18, true); ctx.fillText(l, PAD + 9, yy + 27);
        arr.forEach((x, i) => { ctx.strokeRect(PAD + w0 + i * wc + 0.5, yy + 0.5, wc - 1, 39); ctx.textAlign = 'center'; ctx.font = F(19); ctx.fillStyle = x.n >= 3 ? '#222' : '#aaa'; ctx.fillText(x.n >= 3 ? polFmtR(x.r) : '-', PAD + w0 + i * wc + wc / 2, yy + 27); });
      });
      ctx.textAlign = 'left'; ctx.fillStyle = '#888'; ctx.font = F(14); ctx.fillText('Jeda yang paling kuat belum tentu benar kalau n kecil; baca sebagai petunjuk.', PAD, y + 36 + 2 * 40 + 20);
    } }); }

  const fl = wrap('Catatan: flowering per bay dari tim fertigasi; kunjungan = rata² kunjungan per sesi pengamatan di bay itu (hari Minggu ikut minggu sebelumnya). Korelasi bukan bukti sebab-akibat. Dibuat dari aplikasi bee-form · ' + m.stamp, CW, F(15));
  blocks.push({ h: 18 + fl.length * 21, draw(ctx, y) { ctx.fillStyle = '#cccccc'; ctx.fillRect(PAD, y, CW, 1); ctx.fillStyle = '#777'; ctx.font = F(15); fl.forEach((t, i) => ctx.fillText(t, PAD, y + 22 + i * 21)); } });
  return blocks;
}


// ===== Kunjungan per rentang suhu =====
const SUHU_BINS = [{ l: '≤ 24°C', ok: v => v < 25 }, { l: '25–28°C', ok: v => v >= 25 && v < 29 }, { l: '29–32°C', ok: v => v >= 29 && v < 33 }, { l: '≥ 33°C', ok: v => v >= 33 }];
function suhuBinsOf(items) {
  return SUHU_BINS.map(b => {
    const a = [];
    items.forEach(it => { const sv = parseFloat(normalizeSuhu(it.suhu)); if (!isNaN(sv) && b.ok(sv)) a.push(getTotalPerItem(it)); });
    const sum = a.reduce((x, y) => x + y, 0);
    return { label: b.l, n: a.length, sum, avg: a.length ? +(sum / a.length).toFixed(1) : null, sd: sdOf(a) };
  }).filter(b => b.n > 0);
}
function renderSuhuBins(data) {
  const card = document.getElementById('weatherTableBody').closest('.chart-card');
  let box = document.getElementById('suhuBinBox');
  if (!box) { box = document.createElement('div'); box.id = 'suhuBinBox'; box.style.cssText = 'margin-top:14px;overflow-x:auto;'; card.appendChild(box); }
  const bins = suhuBinsOf(data);
  box.innerHTML = '<div style="font-size:12px;font-weight:700;color:#2d5016;margin-bottom:8px;text-transform:uppercase;">🌡️ Kunjungan per rentang suhu (rata²/sesi)</div><table class="weather-table"><thead><tr><th>Suhu</th><th>Sesi</th><th>Total</th><th>Rata²/Sesi</th></tr></thead><tbody>' +
    (bins.length ? bins.map(b => `<tr><td>${b.label}</td><td>${b.n}${b.n < 5 ? ' ⚠️' : ''}</td><td>${b.sum}</td><td><b>${b.avg}</b> <small style="color:#888">±${b.sd}</small></td></tr>`).join('') : '<tr><td colspan="4" style="text-align:center;color:#999;">Belum ada data suhu</td></tr>') +
    '</tbody></table><div style="font-size:11px;color:#888;margin-top:6px;">⚠️ n &lt; 5 sesi: belum cukup untuk disimpulkan.</div>';
}

function renderWeatherTime(data) {
  const card = document.getElementById('weatherTableBody').closest('.chart-card');
  let box = document.getElementById('weatherTimeBox');
  if (!box) { box = document.createElement('div'); box.id = 'weatherTimeBox'; box.style.cssText = 'margin-top:14px;overflow-x:auto;'; card.appendChild(box); }
  const B = ['≤10', '11–12', '13–14', '≥15'];
  const bi = t => { const h = parseInt(String(t || '').split(':')[0], 10); return isNaN(h) ? -1 : h <= 10 ? 0 : h <= 12 ? 1 : h <= 14 ? 2 : 3; };
  const g = {};
  data.forEach(it => { const w = (it.cuaca || '').toLowerCase().trim(), b = bi(it.waktu); if (!w || b < 0) return; (g[w] = g[w] || [[], [], [], []])[b].push(getTotalPerItem(it)); });
  const rows = WEATHER_ORDER.filter(w => g[w]).map(w => `<tr><td class="w-${w}">${WEATHER_LABEL[w] || w}</td>` + g[w].map(a => a.length ? `<td><b>${(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1)}</b> <small style="color:#888">n=${a.length}</small></td>` : '<td>-</td>').join('') + '</tr>').join('');
  box.innerHTML = '<div style="font-size:12px;font-weight:700;color:#2d5016;margin-bottom:8px;text-transform:uppercase;">🕒 Cuaca × Jam (rata²/sesi)</div><table class="weather-table"><thead><tr><th>Cuaca</th>' + B.map(x => `<th>${x}</th>`).join('') + '</tr></thead><tbody>' + (rows || '<tr><td colspan="5" style="text-align:center;color:#999;">Belum ada data</td></tr>') + '</tbody></table><div style="font-size:11px;color:#888;margin-top:6px;">⚠️ n &lt; 5 sesi: belum cukup untuk disimpulkan.</div>';
}

function renderHourChart(filteredData, ghFilter, metric) {
  const val = it => metric === 'total' ? getTotalPerItem(it) : (parseInt(it[metric]) || 0);
  const byHour = {};
  filteredData.forEach(it => {
    const h = parseInt(String(it.waktu || '').split(':')[0], 10);
    if (isNaN(h) || h < 0 || h > 23) return;
    (byHour[h] = byHour[h] || []).push(val(it));
  });
  const hrs = Object.keys(byHour).map(Number).sort((a, b) => a - b);
  const note = document.getElementById('hourPeakNote');
  if (hourChartInstance) { hourChartInstance.destroy(); hourChartInstance = null; }
  if (!hrs.length) { note.textContent = 'Belum ada data jam kunjungan.'; return; }

  const labels = [], avgs = [], ns = [];
  for (let h = hrs[0]; h <= hrs[hrs.length - 1]; h++) {
    const a = byHour[h];
    labels.push(String(h).padStart(2, '0') + '–' + String((h + 1) % 24).padStart(2, '0'));
    ns.push(a ? a.length : 0);
    avgs.push(a ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : null);
  }
  const maxAvg = Math.max(...avgs.filter(v => v !== null));
  const peakIdx = avgs.indexOf(maxAvg);
  const colors = avgs.map((v, i) => i === peakIdx ? '#f59e0b' : (ns[i] < 5 ? 'rgba(74,124,44,0.45)' : '#4a7c2c'));
  const metricLabel = metric === 'total' ? 'Kunjungan' : metric.toUpperCase().replace('BAY', 'Bay ');

  note.innerHTML = `🔥 Paling aktif: <b>jam ${labels[peakIdx]}</b> (rata² ${maxAvg}/sesi, n=${ns[peakIdx]} sesi)` +
    (ns.some(n => n > 0 && n < 5) ? '<br><span style="color:#888;">Bar pudar: n &lt; 5 sesi, belum cukup untuk disimpulkan.</span>' : '');

  hourChartInstance = new Chart(document.getElementById('hourChart').getContext('2d'), {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Rata² ' + metricLabel + ' / Sesi',
        data: avgs,
        backgroundColor: colors,
        borderColor: '#2d5016',
        borderWidth: 1,
        borderRadius: 6
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        title: {
          display: true,
          text: `Rata² ${metricLabel} per Jam - ${ghFilter || 'Semua GH'}`,
          font: { weight: 'bold', size: 14, family: 'sans-serif' },
          color: '#2d5016'
        },
        legend: { display: false },
        tooltip: { callbacks: { label: c => `Rata²: ${c.formattedValue} / sesi`, afterLabel: c => `Jumlah sesi: ${ns[c.dataIndex]}` } }
      },
      scales: {
        y: { beginAtZero: true, title: { display: true, text: 'Kunjungan / sesi', font: { weight: 'bold' } }, grid: { color: '#f0f0f0' } },
        x: { title: { display: true, text: 'Jam', font: { weight: 'bold' } }, grid: { display: false } }
      }
    }
  });
}

function renderBarChart(filteredData, ghFilter) {
  const nBay = ghFilter === 'GH 1' ? 10 : BAY_MAX;
  const bayTotals = Array(BAY_MAX).fill(0);
  const bayN = Array(BAY_MAX).fill(0);   // jumlah sesi yang punya bay itu (bay 11 hanya GH 2)

  filteredData.forEach(item => {
    for (let i = 1; i <= BAY_MAX; i++) {
      if (i > (GH_BAY_COUNT[item.gh] || 10)) continue;
      bayTotals[i - 1] += bayNum(item['bay' + i]);
      bayN[i - 1]++;
    }
  });

  const ctx2 = document.getElementById('barChart').getContext('2d');
  if (barChartInstance) barChartInstance.destroy();

  barChartInstance = new Chart(ctx2, {
    type: 'bar',
    data: {
      labels: Array.from({ length: nBay }, (_, i) => 'Bay ' + (i + 1)),
      datasets: [{
        label: 'Rata² / Sesi',
        data: bayTotals.slice(0, nBay).map((v, i) => +(v / (bayN[i] || 1)).toFixed(1)),
        backgroundColor: '#4a7c2c',
        borderColor: '#2d5016',
        borderWidth: 1,
        borderRadius: 6
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        title: {
          display: true,
          text: `Rata² Kunjungan per Bay per Sesi - ${ghFilter || 'Semua GH'}`,
          font: { weight: 'bold', size: 14, family: 'sans-serif' },
          color: '#2d5016'
        },
        legend: { display: false }
      },
      scales: {
        y: {
          beginAtZero: true,
          title: { display: true, text: 'Kunjungan / sesi', font: { weight: 'bold' } },
          grid: { color: '#f0f0f0' }
        },
        x: { grid: { display: false } }
      }
    }
  });
}
