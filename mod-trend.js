// mod-trend.js — dashboard Trend + Trend by cuaca

// ============================================
// TREND DASHBOARD
// ============================================

let trendChartInstance = null;
let barChartInstance = null;
let hourChartInstance = null;
let weatherChartInstance = null;

const WEATHER_ORDER = ['cerah', 'berawan', 'mendung', 'hujan', 'gerimis'];
const WEATHER_LABEL = {
  cerah: 'Cerah',
  berawan: 'Berawan',
  mendung: 'Mendung',
  hujan: 'Hujan',
  gerimis: 'Gerimis'
};
const WEATHER_COLOR = {
  cerah: '#f59e0b',
  berawan: '#64748b',
  mendung: '#475569',
  hujan: '#0284c7',
  gerimis: '#0891b2'
};

function getFilteredKunjungan() {
  const fromDate = document.getElementById('trendFromDate').value;
  const toDate = document.getElementById('trendToDate').value;
  const ghFilter = document.getElementById('trendGhFilter').value;

  return (localHistory.kunjungan || []).filter(item => {
    const matchDate = (!fromDate || item.tanggal >= fromDate) &&
                      (!toDate || item.tanggal <= toDate);
    const matchGh = !ghFilter || item.gh === ghFilter;
    return matchDate && matchGh;
  });
}

// Nilai bay hanya angka 0-999; teks lain (mis. data sheet geser kolom) dianggap 0 supaya total tidak ngawur
function bayNum(v) { const t = String(v === undefined || v === null ? '' : v).trim(); return /^\d{1,3}$/.test(t) ? parseInt(t, 10) : 0; }

function getTotalPerItem(item) {
  let total = 0;
  for (let i = 1; i <= BAY_MAX; i++) total += bayNum(item['bay' + i]);
  return total;
}

function renderTrendDashboard() {
  const metric = document.getElementById('trendMetric').value;
  const ghFilter = document.getElementById('trendGhFilter').value;
  const filteredData = getFilteredKunjungan();

  const groupedByDate = {};
  filteredData.forEach(item => {
    if (!groupedByDate[item.tanggal]) groupedByDate[item.tanggal] = [];
    groupedByDate[item.tanggal].push(item);
  });

  const sortedDates = Object.keys(groupedByDate).sort();
  const chartData = [], sessN = [], dayTot = [];
  let grandTotal = 0;
  let maxVal = 0;
  let maxDate = '-';

  sortedDates.forEach(date => {
    const dayItems = groupedByDate[date];
    let dailyTotal = 0;
    dayItems.forEach(item => {
      if (metric === 'total') dailyTotal += getTotalPerItem(item);
      else dailyTotal += bayNum(item[metric]);
    });
    chartData.push(+(dailyTotal / dayItems.length).toFixed(1)); sessN.push(dayItems.length); dayTot.push(dailyTotal);
    grandTotal += dailyTotal;
    const mean = dailyTotal / dayItems.length;
    if (mean > maxVal) { maxVal = +mean.toFixed(1); maxDate = date; }
  });

  const totalSessions = filteredData.length;
  const avgPerDay = totalSessions > 0 ? (grandTotal / totalSessions).toFixed(1) : 0;

  document.getElementById('trendSummary').innerHTML = `
    <div class="summary-card">
      <div class="header">📊 Total Kunjungan</div>
      <div class="value">${grandTotal}</div>
      <div class="sub">Selama periode terpilih</div>
    </div>
    <div class="summary-card">
      <div class="header">📈 Rata-rata / Sesi</div>
      <div class="value">${avgPerDay}</div>
      <div class="sub">Kunjungan per sesi</div>
    </div>
    <div class="summary-card">
      <div class="header">🏆 Tertinggi</div>
      <div class="value">${maxVal}</div>
      <div class="sub">Rata²/sesi · ${maxDate}</div>
    </div>
    <div class="summary-card">
      <div class="header">🕒 Sesi Pengamatan</div>
      <div class="value">${totalSessions}</div>
      <div class="sub">Total sesi tercatat</div>
    </div>
  `;

  const sessByDate = {}, totByDate = {};
  sortedDates.forEach((d, i) => { sessByDate[d] = sessN[i]; totByDate[d] = dayTot[i]; });
  let allDates = sortedDates;
  if (sortedDates.length && sortedDates.every(d => /^\d{4}-\d{2}-\d{2}$/.test(d))) {
    allDates = [];
    let d = new Date(sortedDates[0] + 'T00:00:00Z'); const end = new Date(sortedDates[sortedDates.length - 1] + 'T00:00:00Z');
    while (d <= end) { allDates.push(d.toISOString().slice(0, 10)); d = new Date(d.getTime() + 86400000); }
  }
  const allData = allDates.map(d => d in sessByDate ? chartData[sortedDates.indexOf(d)] : null);
  const metricLabel = metric === 'total' ? 'Rata² Kunjungan/Sesi' : `Rata² Kunjungan/Sesi ${metric.toUpperCase()}`;

  const ctx = document.getElementById('trendChart').getContext('2d');
  if (trendChartInstance) trendChartInstance.destroy();

  trendChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: allDates,
      datasets: [{
        label: metricLabel,
        data: allData,
        borderColor: '#2d5016',
        backgroundColor: 'rgba(45, 80, 22, 0.1)',
        fill: true,
        tension: 0.3,
        pointRadius: 4,
        pointBackgroundColor: '#2d5016',
        pointBorderColor: '#fff',
        pointBorderWidth: 2
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        title: {
          display: true,
          text: `Trend ${metricLabel} - ${ghFilter || 'Semua GH'}`,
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
        x: {
          title: { display: true, text: 'Tanggal', font: { weight: 'bold' } },
          grid: { display: false }
        }
      }
    }
  });

  const popBy = {};
  (localHistory.cek || []).forEach(r => {
    if (!r.tanggal || (ghFilter && r.gh !== ghFilter)) return;
    for (let i = 1; i <= QC_MAX_KOTAK; i++) { const pv = cekPop(r['kotak' + i + '_pop']); if (pv !== null) (popBy[r.tanggal] = popBy[r.tanggal] || []).push(pv); }
  });
  const popData = allDates.map(dt => popBy[dt] ? Math.round(popBy[dt].reduce((a, b) => a + b, 0) / popBy[dt].length) : null);
  if (popData.some(v => v !== null)) {
    trendChartInstance.data.datasets.push({ label: 'Populasi koloni rata² (%)', data: popData, yAxisID: 'y2', borderColor: '#f59e0b', backgroundColor: '#f59e0b', borderDash: [6, 4], spanGaps: true, pointRadius: 4, pointStyle: 'rectRot', borderWidth: 2, tension: 0 });
    trendChartInstance.options.scales.y2 = { position: 'right', beginAtZero: true, suggestedMax: 100, title: { display: true, text: 'Populasi koloni (%)', font: { weight: 'bold' } }, grid: { drawOnChartArea: false } };
    trendChartInstance.options.plugins.legend = { display: true, position: 'bottom' };
  }
  trendChartInstance.options.plugins.tooltip = { callbacks: { label: c => c.dataset.label.startsWith('Kejadian') ? (evByDate[allDates[c.dataIndex]] || '') : (c.dataset.label + ': ' + c.formattedValue), afterLabel: c => (c.datasetIndex === 0 && sessByDate[allDates[c.dataIndex]]) ? `Sesi: ${sessByDate[allDates[c.dataIndex]]} · Total: ${totByDate[allDates[c.dataIndex]]}` : '' } };
  trendChartInstance.update();
  renderBarChart(filteredData, ghFilter);
  renderHourChart(filteredData, ghFilter, metric);
  renderWeatherDashboard(filteredData, ghFilter);
  renderSuhuBins(filteredData);
  trepInit();
}

// ============================================
// TREND BY CUACA
// ============================================

function renderWeatherDashboard(filteredData, ghFilter) {
  const byWeather = {};
  WEATHER_ORDER.forEach(w => {
    byWeather[w] = { sessions: 0, totalKunjungan: 0, totalSuhu: 0, suhuCount: 0, list: [] };
  });

  filteredData.forEach(item => {
    const w = (item.cuaca || '').toLowerCase().trim();
    if (!byWeather[w]) {
      byWeather[w] = { sessions: 0, totalKunjungan: 0, totalSuhu: 0, suhuCount: 0, list: [] };
    }
    const total = getTotalPerItem(item);
    byWeather[w].sessions += 1;
    byWeather[w].totalKunjungan += total;
    byWeather[w].list.push(total);

    const suhu = parseFloat(normalizeSuhu(item.suhu));
    if (!isNaN(suhu)) {
      byWeather[w].totalSuhu += suhu;
      byWeather[w].suhuCount += 1;
    }
  });

  const activeWeather = Object.keys(byWeather).filter(w => byWeather[w].sessions > 0);

  const labels = activeWeather.map(w => WEATHER_LABEL[w] || w);
  const avgPerSession = activeWeather.map(w => {
    const d = byWeather[w];
    return d.sessions > 0 ? +(d.totalKunjungan / d.sessions).toFixed(2) : 0;
  });
  const colors = activeWeather.map(w => WEATHER_COLOR[w] || '#2d5016');

  const wctx = document.getElementById('weatherChart').getContext('2d');
  if (weatherChartInstance) weatherChartInstance.destroy();

  weatherChartInstance = new Chart(wctx, {
    type: 'bar',
    data: {
      labels: labels.length ? labels : ['Belum ada data'],
      datasets: [{
        label: 'Rata-rata Kunjungan / Sesi',
        data: avgPerSession.length ? avgPerSession : [0],
        backgroundColor: colors.length ? colors : ['#e0e0e0'],
        borderColor: '#2d5016',
        borderWidth: 1,
        borderRadius: 8
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        title: {
          display: true,
          text: `🌤️ Rata-rata Kunjungan per Sesi berdasarkan Cuaca - ${ghFilter || 'Semua GH'}`,
          font: { weight: 'bold', size: 13, family: 'sans-serif' },
          color: '#2d5016'
        },
        legend: { display: false },
        tooltip: {
          callbacks: {
            afterLabel: function(context) {
              const w = activeWeather[context.dataIndex];
              if (!w) return '';
              const d = byWeather[w];
              return [
                'Total: ' + d.totalKunjungan + ' kunjungan',
                'Sesi: ' + d.sessions
              ];
            }
          }
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          title: { display: true, text: 'Kunjungan / Sesi', font: { weight: 'bold' } },
          grid: { color: '#f0f0f0' }
        },
        x: { grid: { display: false } }
      }
    }
  });

  if (activeWeather.length === 0) {
    document.getElementById('weatherSummary').innerHTML =
      `<div class="summary-card"><div class="header">🌤️ Belum ada data cuaca</div><div class="value">-</div></div>`;
    document.getElementById('weatherTableBody').innerHTML =
      `<tr><td colspan="5" style="text-align:center;color:#999;">Belum ada data</td></tr>`;
    return;
  }

  let bestWeather = activeWeather[0];
  let worstWeather = activeWeather[0];
  activeWeather.forEach(w => {
    const avg = byWeather[w].sessions > 0 ? byWeather[w].totalKunjungan / byWeather[w].sessions : 0;
    const bestAvg = byWeather[bestWeather].sessions > 0 ? byWeather[bestWeather].totalKunjungan / byWeather[bestWeather].sessions : 0;
    const worstAvg = byWeather[worstWeather].sessions > 0 ? byWeather[worstWeather].totalKunjungan / byWeather[worstWeather].sessions : 0;
    if (avg > bestAvg) bestWeather = w;
    if (avg < worstAvg) worstWeather = w;
  });

  const bestAvg = byWeather[bestWeather].sessions > 0
    ? (byWeather[bestWeather].totalKunjungan / byWeather[bestWeather].sessions).toFixed(1) : 0;
  const worstAvg = byWeather[worstWeather].sessions > 0
    ? (byWeather[worstWeather].totalKunjungan / byWeather[worstWeather].sessions).toFixed(1) : 0;

  document.getElementById('weatherSummary').innerHTML = `
    <div class="summary-card weather-${bestWeather}">
      <div class="header">🌞 Cuaca Terbaik</div>
      <div class="value">${WEATHER_LABEL[bestWeather] || bestWeather}</div>
      <div class="sub">Rata² ${bestAvg} kunjungan/sesi</div>
    </div>
    <div class="summary-card weather-${worstWeather}">
      <div class="header">🌧️ Cuaca Terendah</div>
      <div class="value">${WEATHER_LABEL[worstWeather] || worstWeather}</div>
      <div class="sub">Rata² ${worstAvg} kunjungan/sesi</div>
    </div>
    <div class="summary-card">
      <div class="header">📅 Jenis Cuaca</div>
      <div class="value">${activeWeather.length}</div>
      <div class="sub">Jenis cuaca tercatat</div>
    </div>
  `;

  let tableHtml = '';
  WEATHER_ORDER.forEach(w => {
    const d = byWeather[w];
    if (!d || d.sessions === 0) return;
    const avgPerSesi = d.sessions > 0 ? (d.totalKunjungan / d.sessions).toFixed(1) : 0;
    const avgSuhu = d.suhuCount > 0 ? (d.totalSuhu / d.suhuCount).toFixed(1) + '°C' : '-';
    tableHtml += `
      <tr>
        <td class="w-${w}">${WEATHER_LABEL[w] || w}</td>
        <td>${d.sessions}${d.sessions < 5 ? ' ⚠️' : ''}</td>
        <td>${d.totalKunjungan}</td>
        <td><b>${avgPerSesi}</b> <small style="color:#888">±${sdOf(d.list)}</small></td>
        <td>${avgSuhu}</td>
      </tr>
    `;
  });
  renderWeatherTime(filteredData);
  document.getElementById('weatherTableBody').innerHTML =
    tableHtml || `<tr><td colspan="5" style="text-align:center;color:#999;">Belum ada data</td></tr>`;
}

function sdOf(a) { if (a.length < 2) return '–'; const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((t, v) => t + (v - m) * (v - m), 0) / (a.length - 1)).toFixed(1); }
