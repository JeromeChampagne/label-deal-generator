/* ═══════════════════════════════════════════════════════════════════════════════
   LABEL DEAL GENERATOR — app.js
   ═══════════════════════════════════════════════════════════════════════════════ */

// ─── State ────────────────────────────────────────────────────────────────────
const state = {
  currentStep: 1,
  images: [],           // { platform, filename, mediaType, base64, previewUrl }
  aiAnalysis: null,
  scenario: 'flat',
  chartView: 'p1',
  recoupChart: null,
  selectedArtist: null, // Spotify artist object
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const fmt = (n, decimals = 0) => n == null ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: decimals, minimumFractionDigits: decimals });
const fmtCur = (n) => n == null || isNaN(n) ? '—' : '$' + fmt(n);
const fmtPct = (n) => n == null ? '—' : Number(n).toFixed(1) + '%';
const numVal = id => parseFloat($(id)?.value) || 0;

// ─── Step Navigation ──────────────────────────────────────────────────────────
function showStep(n) {
  document.querySelectorAll('.step-panel').forEach(p => p.classList.remove('active'));
  $(`step-${n}`).classList.add('active');

  document.querySelectorAll('.step-item').forEach(item => {
    const s = parseInt(item.dataset.step);
    item.classList.remove('active', 'completed');
    if (s === n) item.classList.add('active');
    else if (s < n) item.classList.add('completed');
  });

  state.currentStep = n;
  $('btnBack').style.display = n > 1 ? 'inline-flex' : 'none';
  $('btnNext').style.display = n === 5 ? 'none' : 'inline-flex';
  $('btnNext').textContent = n === 4 ? 'Generate Proposal →' : 'Continue →';

  if (n === 4) initCalculator();
  if (n === 5) generateProposal();

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function nextStep() {
  if (state.currentStep < 5) showStep(state.currentStep + 1);
}
function prevStep() {
  if (state.currentStep > 1) showStep(state.currentStep - 1);
}

// ─── Artist Search ─────────────────────────────────────────────────────────────
async function searchArtist() {
  const query = $('artistSearchInput').value.trim();
  if (!query) return;

  const btn = $('searchBtn');
  btn.disabled = true;
  btn.textContent = 'Searching…';
  $('searchStatus').style.display = 'block';
  $('searchStatus').textContent = 'Searching Spotify…';
  $('searchResults').style.display = 'none';

  try {
    const res = await fetch(`/api/search-artist?q=${encodeURIComponent(query)}`);
    const data = await res.json();

    if (data.noSpotify) {
      $('searchStatus').innerHTML = '⚠ Spotify credentials not configured — enter stats manually below. <a href="#" style="color:var(--accent)" onclick="document.getElementById(\'searchStatus\').style.display=\'none\';return false">Dismiss</a>';
      return;
    }

    if (!data.results || data.results.length === 0) {
      $('searchStatus').textContent = 'No artists found. Try a different spelling.';
      return;
    }

    $('searchStatus').style.display = 'none';
    renderSearchResults(data.results);

  } catch (err) {
    $('searchStatus').textContent = 'Search error: ' + err.message;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Search';
  }
}

function renderSearchResults(results) {
  const container = $('searchResults');
  container.innerHTML = results.map((a, i) => `
    <div class="search-result-card" id="result-${i}" onclick="selectArtist(${i})">
      ${a.image
        ? `<img class="result-img" src="${a.image}" alt="${a.name}" />`
        : `<div class="result-img-placeholder">♪</div>`
      }
      <div class="result-info">
        <div class="result-name">${a.name}</div>
        <div class="result-meta">
          <span>🎧 ${fmt(a.followers)} followers</span>
          <span>Popularity ${a.popularity}/100</span>
        </div>
        ${a.genres.length ? `<div class="result-genres">${a.genres.join(' · ')}</div>` : ''}
      </div>
      <button class="result-select-btn">Select</button>
    </div>
  `).join('');
  container.style.display = 'flex';
  container._results = results;
}

function selectArtist(idx) {
  const container = $('searchResults');
  const results = container._results;
  const artist = results[idx];
  state.selectedArtist = artist;

  // Highlight selection
  document.querySelectorAll('.search-result-card').forEach((el, i) => {
    el.classList.toggle('selected', i === idx);
    el.querySelector('.result-select-btn').textContent = i === idx ? '✓ Selected' : 'Select';
  });

  // Auto-fill name field
  $('artistName').value = artist.name;

  // Spotify followers → use as a reference point in additional context
  // Note: Spotify monthly listeners is NOT available via public API (only in Spotify for Artists)
  // We show what we have and hint to add monthly listeners manually
  const contextNote = [
    artist.genres.length ? `Genres: ${artist.genres.join(', ')}` : '',
    `Spotify Followers: ${fmt(artist.followers)}`,
    `Spotify Popularity Score: ${artist.popularity}/100`,
    artist.spotifyUrl ? `Spotify: ${artist.spotifyUrl}` : '',
  ].filter(Boolean).join('\n');

  if (!$('additionalContext').value.trim()) {
    $('additionalContext').value = contextNote;
  }

  // Show banner
  const banner = $('selectedArtistBanner');
  banner.innerHTML = `
    ${artist.image ? `<img src="${artist.image}" alt="${artist.name}" />` : ''}
    <div class="selected-banner-info">
      <div class="selected-banner-name">${artist.name}</div>
      <div class="selected-banner-meta">
        ${fmt(artist.followers)} Spotify followers · Popularity ${artist.popularity}/100
        ${artist.genres.length ? ` · ${artist.genres.slice(0,2).join(', ')}` : ''}
        <br><span style="color:var(--amber)">↳ Add Monthly Listeners &amp; social stats below (not in public API)</span>
      </div>
    </div>
    <button class="selected-banner-clear" title="Clear selection" onclick="clearArtistSelection()">✕</button>
  `;
  banner.style.display = 'flex';
  container.style.display = 'none';
}

function clearArtistSelection() {
  state.selectedArtist = null;
  $('selectedArtistBanner').style.display = 'none';
  $('searchResults').style.display = 'none';
  $('searchStatus').style.display = 'none';
  $('artistSearchInput').value = '';
  $('artistName').value = '';
}

// Allow hitting Enter to search
function initSearch() {
  $('artistSearchInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') searchArtist();
  });
}

// ─── Step 1: Image Uploads ────────────────────────────────────────────────────
function initUploads() {
  document.querySelectorAll('.upload-input').forEach(input => {
    input.addEventListener('change', e => {
      const zone = input.closest('.upload-zone');
      const platform = zone.dataset.platform;
      const prevId = 'prev-' + zone.id.replace('uz-', '');
      const preview = document.getElementById(prevId);

      Array.from(e.target.files).forEach(file => {
        const reader = new FileReader();
        reader.onload = evt => {
          const b64 = evt.target.result.split(',')[1];
          const mediaType = file.type || 'image/jpeg';
          state.images.push({ platform, filename: file.name, mediaType, base64: b64, previewUrl: evt.target.result });

          // Show thumb
          const img = document.createElement('img');
          img.src = evt.target.result;
          img.className = 'preview-thumb';
          img.title = file.name;
          preview.appendChild(img);

          zone.classList.add('has-files');

          // Update count label
          let count = zone.querySelector('.upload-count');
          if (!count) { count = document.createElement('div'); count.className = 'upload-count'; zone.appendChild(count); }
          const zoneImgs = state.images.filter(i => i.platform === platform).length;
          count.textContent = zoneImgs + ' file' + (zoneImgs > 1 ? 's' : '');
        };
        reader.readAsDataURL(file);
      });
    });
  });
}

// ─── Collect Form Data ────────────────────────────────────────────────────────
function collectArtistData() {
  return {
    artistName: $('artistName').value.trim(),
    labelName: $('labelName').value.trim(),
    monthlyListeners: numVal('monthlyListeners') || null,
    monthlyStreams: numVal('monthlyStreams') || null,
    tiktokFollowers: numVal('tiktokFollowers') || null,
    igFollowers: numVal('igFollowers') || null,
    youtubeSubscribers: numVal('youtubeSubscribers') || null,
    playlistAdds: numVal('playlistAdds') || null,
    savesRate: numVal('savesRate') || null,
    additionalContext: $('additionalContext').value.trim(),
  };
}

function collectDealData() {
  return {
    numMasters: numVal('numMasters') || 1,
    p1Advance: numVal('p1Advance') || 0,
    p1Recording: numVal('p1Recording') || 0,
    p1Marketing: numVal('p1Marketing') || 0,
    catalogueIncluded: $('catalogueToggle').checked,
    numCatalogueTitles: numVal('numCatalogueTitles') || 0,
    catAdvance: numVal('catAdvance') || 0,
    catMarketing: numVal('catMarketing') || 0,
    catRoyalty: numVal('catRoyalty') || 50,
    catCrossCol: $('catCrossCol').checked,
    optionIncluded: $('optionToggle').checked,
    numOptionMasters: numVal('optNumMasters') || 1,
    optAdvance: numVal('optAdvance') || 0,
    optRecording: numVal('optRecording') || 0,
    optMarketing: numVal('optMarketing') || 0,
    optTrigger: $('optTrigger').value,
    optWindow: numVal('optWindow') || 60,
    optNotes: $('optNotes').value.trim(),
    distroFee: numVal('distroFee') / 100,
    splitPercent: numVal('splitPercent') / 100,
    allRecoupable: $('allRecoupable').checked,
    crossCollateralized: $('crossCollateralized').checked,
  };
}

// ─── Step 2: Toggles ──────────────────────────────────────────────────────────
function initToggles() {
  $('catalogueToggle').addEventListener('change', e => {
    $('catalogueFields').style.display = e.target.checked ? 'block' : 'none';
  });
  $('optionToggle').addEventListener('change', e => {
    $('optionFields').style.display = e.target.checked ? 'block' : 'none';
  });
}

// ─── Step 3: AI Analysis ──────────────────────────────────────────────────────
async function runAnalysis() {
  $('analyzePrompt').style.display = 'none';
  $('analyzeLoading').style.display = 'flex';
  $('analyzeResults').style.display = 'none';

  try {
    const artistData = collectArtistData();
    const dealData = collectDealData();
    const images = state.images.map(({ platform, filename, mediaType, base64 }) => ({ platform, filename, mediaType, base64 }));

    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ artistData, dealData, images }),
    });

    if (!res.ok) throw new Error(`Server error: ${res.status}`);
    const { success, analysis, error } = await res.json();
    if (!success) throw new Error(error);

    state.aiAnalysis = analysis;
    displayAnalysis(analysis);

  } catch (err) {
    $('analyzeLoading').style.display = 'none';
    $('analyzePrompt').style.display = 'block';
    alert('Analysis failed: ' + err.message + '\n\nCheck that your ANTHROPIC_API_KEY is set in .env');
  }
}

function displayAnalysis(a) {
  $('analyzeLoading').style.display = 'none';
  $('analyzeResults').style.display = 'block';

  // Extracted metrics
  const em = a.extracted_metrics || {};
  const hasExtracted = em.confirmed_monthly_listeners || em.confirmed_monthly_streams ||
    em.confirmed_tiktok_followers || em.confirmed_ig_followers || em.confirmed_youtube_subscribers;

  if (hasExtracted || (em.notable_data_points && em.notable_data_points.length)) {
    $('metricsCard').style.display = 'block';
    let html = '<div class="metric-extracted-grid">';
    if (em.confirmed_monthly_listeners) html += metricBox('Monthly Listeners', fmt(em.confirmed_monthly_listeners));
    if (em.confirmed_monthly_streams) html += metricBox('Monthly Streams', fmt(em.confirmed_monthly_streams));
    if (em.confirmed_tiktok_followers) html += metricBox('TikTok Followers', fmt(em.confirmed_tiktok_followers));
    if (em.confirmed_ig_followers) html += metricBox('Instagram Followers', fmt(em.confirmed_ig_followers));
    if (em.confirmed_youtube_subscribers) html += metricBox('YouTube Subs', fmt(em.confirmed_youtube_subscribers));
    html += '</div>';
    if (em.notable_data_points && em.notable_data_points.length) {
      html += '<ul class="notable-list">' + em.notable_data_points.map(p => `<li>${p}</li>`).join('') + '</ul>';
    }
    $('metricsContent').innerHTML = html;
  } else {
    $('metricsCard').style.display = 'none';
  }

  // Recommendations
  const r = a.recommendations || {};
  const dealData = collectDealData();
  const recItems = [
    { key: 'period1_advance', label: 'Period 1 Advance' },
    { key: 'period1_recording', label: 'Recording Budget' },
    { key: 'period1_marketing', label: 'Marketing Budget' },
  ];
  if (dealData.catalogueIncluded) {
    recItems.push({ key: 'catalogue_advance', label: 'Catalogue Advance' });
    recItems.push({ key: 'catalogue_marketing', label: 'Catalogue Marketing' });
  }
  if (dealData.optionIncluded) {
    recItems.push({ key: 'option_advance', label: 'Option Advance' });
    recItems.push({ key: 'option_recording', label: 'Option Recording' });
    recItems.push({ key: 'option_marketing', label: 'Option Marketing' });
  }

  let recHtml = '<div class="rec-grid">';
  recItems.forEach(({ key, label }) => {
    const rec = r[key];
    if (!rec) return;
    recHtml += `
      <div class="rec-card">
        <div class="rec-label">${label}</div>
        <div class="rec-value">${fmtCur(rec.suggested)}</div>
        <div class="rec-range">Range: ${fmtCur(rec.min)} – ${fmtCur(rec.max)}</div>
        <div class="rec-rationale">${rec.rationale || ''}</div>
      </div>`;
  });
  recHtml += '</div>';
  $('recommendationsContent').innerHTML = recHtml;

  // Red flags
  const flags = (a.red_flags || []).filter(f => f.flag);
  if (flags.length) {
    $('redFlagsCard').style.display = 'block';
    $('redFlagsContent').innerHTML = flags.map(f => `
      <div class="flag-item ${f.severity || 'low'}">
        <span class="flag-sev">${f.severity || 'low'}</span>
        <div class="flag-text"><strong>${f.flag}</strong><span>${f.detail || ''}</span></div>
      </div>`).join('');
  } else {
    $('redFlagsCard').style.display = 'none';
  }

  $('overallAssessment').textContent = a.overall_assessment || '';
  $('marketContext').textContent = a.market_context || '';

  $('estAnnualRevenue').textContent = a.estimated_annual_revenue ? fmtCur(a.estimated_annual_revenue) : '—';
  $('estRecoupFlat').textContent = a.estimated_recoupment_months_flat ? a.estimated_recoupment_months_flat + ' mo.' : '—';
  $('estRecoupRealistic').textContent = a.estimated_recoupment_months_realistic ? a.estimated_recoupment_months_realistic + ' mo.' : '—';
}

function metricBox(label, value) {
  return `<div class="metric-extracted"><div class="me-label">${label}</div><div class="me-value">${value}</div></div>`;
}

function applyAndContinue() {
  if (!state.aiAnalysis) return nextStep();
  const r = state.aiAnalysis.recommendations || {};
  const em = state.aiAnalysis.extracted_metrics || {};

  // Pre-fill deal structure inputs
  if (r.period1_advance?.suggested) { $('p1Advance').value = r.period1_advance.suggested; }
  if (r.period1_recording?.suggested) { $('p1Recording').value = r.period1_recording.suggested; }
  if (r.period1_marketing?.suggested) { $('p1Marketing').value = r.period1_marketing.suggested; }
  if (r.catalogue_advance?.suggested) { $('catAdvance').value = r.catalogue_advance.suggested; }
  if (r.catalogue_marketing?.suggested) { $('catMarketing').value = r.catalogue_marketing.suggested; }
  if (r.option_advance?.suggested) { $('optAdvance').value = r.option_advance.suggested; }
  if (r.option_recording?.suggested) { $('optRecording').value = r.option_recording.suggested; }
  if (r.option_marketing?.suggested) { $('optMarketing').value = r.option_marketing.suggested; }

  // Apply confirmed metrics
  if (em.confirmed_monthly_listeners && !$('monthlyListeners').value) {
    $('monthlyListeners').value = em.confirmed_monthly_listeners;
  }

  showStep(4);
}

// ─── Step 4: Calculator ───────────────────────────────────────────────────────
function initCalculator() {
  const artist = collectArtistData();
  const deal = collectDealData();

  // Show/hide catalogue and option cards
  $('calcCatalogueCard').style.display = deal.catalogueIncluded ? 'block' : 'none';
  $('calcOptionCard').style.display = deal.optionIncluded ? 'block' : 'none';
  $('view-combined').style.display = (deal.catalogueIncluded || deal.optionIncluded) ? 'inline-flex' : 'none';

  // Default calculator values from form or AI recommendations
  const listeners = artist.monthlyListeners || 100000;
  const advance = deal.p1Advance || 0;
  const recording = deal.p1Recording || 0;
  const marketing = deal.p1Marketing || 0;
  const distro = (deal.distroFee || 0.2) * 100;
  const split = (deal.splitPercent || 0.5) * 100;

  const pairs = [
    ['listeners', 's_listeners', listeners, 'c_listeners'],
    ['streamsPerListener', 's_streamsPerListener', 3.5, 'c_streamsPerListener'],
    ['streamRate', 's_streamRate', 0.004, 'c_streamRate'],
    ['advance', 's_advance', advance, 'c_advance'],
    ['recording', 's_recording', recording, 'c_recording'],
    ['marketing', 's_marketing', marketing, 'c_marketing'],
    ['distroFee', 's_distroFee', distro, 'c_distroFee'],
    ['split', 's_split', split, 'c_split'],
    ['mktgMonths', 's_mktgMonths', 12, 'c_mktgMonths'],
    ['catAdvance', 's_catAdvance', deal.catAdvance || 0, 'c_catAdvance'],
    ['catMarketing', 's_catMarketing', deal.catMarketing || 0, 'c_catMarketing'],
    ['optAdvance', 's_optAdvance', deal.optAdvance || 0, 'c_optAdvance'],
    ['optRecording', 's_optRecording', deal.optRecording || 0, 'c_optRecording'],
    ['optMarketing', 's_optMarketing', deal.optMarketing || 0, 'c_optMarketing'],
  ];

  pairs.forEach(([, sliderId, val, numId]) => {
    const slider = $(sliderId);
    const num = $(numId);
    if (!slider || !num) return;
    slider.value = val;
    num.value = val;

    slider.addEventListener('input', () => { num.value = slider.value; refreshCalc(); });
    num.addEventListener('input', () => { slider.value = num.value; refreshCalc(); });
  });

  initChart();
  refreshCalc();
}

// ─── Financial Model ──────────────────────────────────────────────────────────
const GROWTH = {
  flat:      { monthly: 0,      label: '0% growth — streams hold constant' },
  realistic: { monthly: 0.012,  label: '~15% annual growth — steady trajectory' },
  breakout:  { monthly: 0.04,   label: '~60% annual growth — breakout trajectory' },
};

function getCalcParams() {
  const listeners       = numVal('c_listeners');
  const streamsPerL     = parseFloat($('c_streamsPerListener')?.value) || 3.5;
  const streamRate      = parseFloat($('c_streamRate')?.value) || 0.004;
  const advance         = numVal('c_advance');
  const recording       = numVal('c_recording');
  const marketing       = numVal('c_marketing');
  const distroFee       = numVal('c_distroFee') / 100;
  const artistSplit     = numVal('c_split') / 100;
  const mktgMonths      = numVal('c_mktgMonths') || 12;
  const catAdvance      = numVal('c_catAdvance');
  const catMarketing    = numVal('c_catMarketing');
  const optAdvance      = numVal('c_optAdvance');
  const optRecording    = numVal('c_optRecording');
  const optMarketing    = numVal('c_optMarketing');

  const monthlyStreams   = listeners * streamsPerL;
  const monthlyGross    = monthlyStreams * streamRate;
  const monthlyNet      = monthlyGross * (1 - distroFee);
  const mktgPerMonth    = marketing / mktgMonths;

  return { listeners, streamsPerL, streamRate, advance, recording, marketing, distroFee, artistSplit,
    mktgMonths, catAdvance, catMarketing, optAdvance, optRecording, optMarketing,
    monthlyStreams, monthlyGross, monthlyNet, mktgPerMonth };
}

function computeProjection(p, scenarioKey, opts = {}) {
  const { advance = p.advance, recording = p.recording, mktgPerMonth = p.mktgPerMonth } = opts;
  const growthRate = GROWTH[scenarioKey].monthly;
  const totalRecoupable = advance + recording;

  let unrecouped = totalRecoupable;
  let artistCum = 0;
  let labelCum = 0;
  const months = [];
  let recoupMonth = null;

  for (let m = 1; m <= 36; m++) {
    const currentNet = p.monthlyNet * Math.pow(1 + growthRate, m - 1);
    const pool = Math.max(0, currentNet - mktgPerMonth);

    let artistM = 0, labelM = 0;
    if (unrecouped > 0) {
      const payment = Math.min(pool, unrecouped);
      unrecouped -= payment;
      labelM = pool; // label keeps everything until recouped
      if (unrecouped <= 0 && recoupMonth === null) recoupMonth = m;
    } else {
      artistM = pool * p.artistSplit;
      labelM  = pool * (1 - p.artistSplit);
    }

    artistCum += artistM;
    labelCum  += labelM;

    months.push({
      month: m,
      pool: pool,
      unrecouped: Math.max(0, unrecouped),
      artistMonth: artistM,
      labelMonth: labelM,
      artistCum,
      labelCum,
      recouped: unrecouped <= 0,
    });
  }

  return { months, recoupMonth, totalRecoupable };
}

function setScenario(s) {
  state.scenario = s;
  document.querySelectorAll('.scenario-btn').forEach(b => b.classList.remove('active'));
  $(`scen-${s}`).classList.add('active');
  $('scenarioDesc').textContent = GROWTH[s].label;
  refreshCalc();
}

function setChartView(v) {
  state.chartView = v;
  document.querySelectorAll('.view-btn').forEach(b => b.classList.remove('active'));
  $(`view-${v}`).classList.add('active');
  refreshCalc();
}

function refreshCalc() {
  const p = getCalcParams();
  const deal = collectDealData();
  const proj = computeProjection(p, state.scenario);

  updateChartData(p, proj);
  updateMetricsSnapshot(p, proj, deal);
  updateMonthlyTable(proj.months);
}

// ─── Chart ────────────────────────────────────────────────────────────────────
function initChart() {
  const ctx = $('recoupmentChart').getContext('2d');
  if (state.recoupChart) { state.recoupChart.destroy(); }

  state.recoupChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: Array.from({ length: 36 }, (_, i) => `M${i + 1}`),
      datasets: [
        {
          label: 'Unrecouped Balance',
          data: [],
          borderColor: '#ef4444',
          backgroundColor: 'rgba(239,68,68,0.06)',
          fill: true,
          tension: 0.3,
          borderWidth: 2,
          pointRadius: 0,
        },
        {
          label: 'Artist Cumulative Earnings',
          data: [],
          borderColor: '#c9a84c',
          backgroundColor: 'rgba(201,168,76,0.08)',
          fill: true,
          tension: 0.3,
          borderWidth: 2,
          pointRadius: 0,
        },
        {
          label: 'Label Cumulative Earnings',
          data: [],
          borderColor: '#6366f1',
          backgroundColor: 'transparent',
          borderDash: [6, 3],
          tension: 0.3,
          borderWidth: 2,
          pointRadius: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      animation: { duration: 300 },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          labels: { color: '#888', font: { size: 11 }, boxWidth: 20 },
        },
        tooltip: {
          backgroundColor: '#1a1a1a',
          borderColor: '#333',
          borderWidth: 1,
          titleColor: '#e8e8e8',
          bodyColor: '#888',
          callbacks: {
            label: ctx => `${ctx.dataset.label}: ${fmtCur(ctx.raw)}`,
          },
        },
      },
      scales: {
        x: {
          ticks: { color: '#555', font: { size: 10 }, maxTicksLimit: 12 },
          grid: { color: '#1e1e1e' },
        },
        y: {
          ticks: {
            color: '#555',
            font: { size: 10 },
            callback: v => v >= 1000 || v <= -1000 ? '$' + (v / 1000).toFixed(0) + 'k' : '$' + v,
          },
          grid: { color: '#1e1e1e' },
        },
      },
    },
  });
}

function updateChartData(p, proj) {
  if (!state.recoupChart) return;
  const m = proj.months;
  state.recoupChart.data.datasets[0].data = m.map(r => r.unrecouped);
  state.recoupChart.data.datasets[1].data = m.map(r => r.artistCum);
  state.recoupChart.data.datasets[2].data = m.map(r => r.labelCum);
  state.recoupChart.update();
}

// ─── Metrics Snapshot ────────────────────────────────────────────────────────
function updateMetricsSnapshot(p, proj, deal) {
  const m = proj.months;
  const recoupMo = proj.recoupMonth;
  const at12 = m[11];
  const at24 = m[23];
  const at36 = m[35];
  const annualGross = p.monthlyGross * 12;
  const annualNet = p.monthlyNet * 12;

  const recoupClass = recoupMo ? (recoupMo <= 12 ? 'good' : recoupMo <= 24 ? 'neutral' : 'warn') : 'warn';

  $('metricsSnapshot').innerHTML = `
    <div class="snap-item"><div class="snap-label">Annual Gross Revenue</div><div class="snap-value neutral">${fmtCur(annualGross)}</div></div>
    <div class="snap-item"><div class="snap-label">Annual Net (after distro)</div><div class="snap-value neutral">${fmtCur(annualNet)}</div></div>
    <div class="snap-item"><div class="snap-label">Total Recoupable</div><div class="snap-value neutral">${fmtCur(proj.totalRecoupable)}</div></div>
    <div class="snap-item"><div class="snap-label">Recoupment Month</div><div class="snap-value ${recoupClass}">${recoupMo ? 'Month ' + recoupMo : 'Unrecouped (36mo)'}</div></div>
    <div class="snap-item"><div class="snap-label">Artist Earnings @ 12mo</div><div class="snap-value">${fmtCur(at12?.artistCum)}</div></div>
    <div class="snap-item"><div class="snap-label">Artist Earnings @ 24mo</div><div class="snap-value">${fmtCur(at24?.artistCum)}</div></div>
    <div class="snap-item"><div class="snap-label">Artist Earnings @ 36mo</div><div class="snap-value">${fmtCur(at36?.artistCum)}</div></div>
    <div class="snap-item"><div class="snap-label">Label Earnings @ 36mo</div><div class="snap-value">${fmtCur(at36?.labelCum)}</div></div>
  `;
}

// ─── Monthly Table ────────────────────────────────────────────────────────────
function updateMonthlyTable(months) {
  const tbody = $('monthlyTableBody');
  tbody.innerHTML = months.slice(0, 24).map(r => `
    <tr class="${r.recouped && r.artistCum > 0 ? 'recouped' : ''}">
      <td>Month ${r.month}${r.month === 12 ? ' · Year 1' : r.month === 24 ? ' · Year 2' : ''}</td>
      <td>${fmtCur(r.pool)}</td>
      <td>${r.unrecouped > 0 ? fmtCur(r.unrecouped) : '—'}</td>
      <td>${fmtCur(r.artistCum)}</td>
      <td>${fmtCur(r.labelCum)}</td>
    </tr>`).join('');
}

// ─── Step 5: Proposal Generation ──────────────────────────────────────────────
function generateProposal() {
  const artist = collectArtistData();
  const deal = collectDealData();
  const p = getCalcParams();
  const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

  // Compute all three scenarios
  const projFlat      = computeProjection(p, 'flat');
  const projRealistic = computeProjection(p, 'realistic');
  const projBreakout  = computeProjection(p, 'breakout');

  const artistName = artist.artistName || 'Artist';
  const labelName  = artist.labelName  || 'Label';

  function scenRow(label, flat, realistic, breakout) {
    return `<div class="scen-row"><span class="scen-row-label">${label}</span>
      <span class="scen-row-val">${flat}</span></div>
      <div class="scen-row"><span class="scen-row-label"></span><span class="scen-row-val">${realistic}</span></div>
      <div class="scen-row"><span class="scen-row-label"></span><span class="scen-row-val">${breakout}</span></div>`;
  }

  function snapshotCol(proj, title) {
    const m = proj.months;
    return `<div class="scen-col">
      <div class="scen-col-title">${title}</div>
      <div class="scen-row"><span class="scen-row-label">Recoupment</span><span class="scen-row-val">${proj.recoupMonth ? 'Month ' + proj.recoupMonth : '36mo+'}</span></div>
      <div class="scen-row"><span class="scen-row-label">Artist @ 12mo</span><span class="scen-row-val">${fmtCur(m[11]?.artistCum)}</span></div>
      <div class="scen-row"><span class="scen-row-label">Artist @ 24mo</span><span class="scen-row-val">${fmtCur(m[23]?.artistCum)}</span></div>
      <div class="scen-row"><span class="scen-row-label">Artist @ 36mo</span><span class="scen-row-val">${fmtCur(m[35]?.artistCum)}</span></div>
      <div class="scen-row"><span class="scen-row-label">Label @ 36mo</span><span class="scen-row-val">${fmtCur(m[35]?.labelCum)}</span></div>
    </div>`;
  }

  // AI rationale per line item
  const r = state.aiAnalysis?.recommendations || {};
  function rationaleRow(label, key, val) {
    const rat = r[key]?.rationale;
    return `<tr><td>${label}</td><td>${fmtCur(val)}${rat ? `<br><span style="font-size:0.75rem;color:var(--text3);font-weight:400">${rat}</span>` : ''}</td></tr>`;
  }

  // Summary in plain English
  const dealSummary = `This is a ${deal.numMasters}-master deal${deal.optionIncluded ? ` with a ${deal.numOptionMasters}-master option period` : ''}. Revenue flows as follows: gross streaming income is reduced by a ${(deal.distroFee * 100).toFixed(0)}% distribution fee, a marketing budget of ${fmtCur(deal.p1Marketing)} comes off the top before any split, and the remaining distributable income is applied toward recouping the combined advance (${fmtCur(deal.p1Advance)}) and recording budget (${fmtCur(deal.p1Recording)}). Once recouped, net income is split ${(deal.splitPercent * 100).toFixed(0)}% to the artist and ${((1 - deal.splitPercent) * 100).toFixed(0)}% to the label.${deal.catalogueIncluded ? ` Catalogue (${deal.numCatalogueTitles} titles) is included under a separate ${fmtCur(deal.catAdvance)} advance.` : ''}${deal.crossCollateralized ? ' All periods are cross-collateralized.' : ''}`;

  const html = `
    <div class="proposal-header-bar">
      <div>
        <div class="prop-label-name">${labelName}</div>
        <div class="prop-doc-title">Deal Proposal — Confidential</div>
      </div>
      <div class="prop-meta">
        <div class="prop-date">${today}</div>
        <div class="prop-confidential">Private & Confidential</div>
      </div>
    </div>

    <div class="proposal-body">

      <!-- Artist Overview -->
      <div class="prop-section">
        <div class="prop-section-title">Artist Overview</div>
        <div class="prop-artist-name">${artistName}</div>
        <div class="prop-metrics-bar">
          ${artist.monthlyListeners ? `<div class="prop-metric"><div class="prop-metric-label">Monthly Listeners</div><div class="prop-metric-value">${fmt(artist.monthlyListeners)}</div></div>` : ''}
          ${artist.monthlyStreams ? `<div class="prop-metric"><div class="prop-metric-label">Monthly Streams</div><div class="prop-metric-value">${fmt(artist.monthlyStreams)}</div></div>` : ''}
          ${artist.tiktokFollowers ? `<div class="prop-metric"><div class="prop-metric-label">TikTok</div><div class="prop-metric-value">${fmt(artist.tiktokFollowers)}</div></div>` : ''}
          ${artist.igFollowers ? `<div class="prop-metric"><div class="prop-metric-label">Instagram</div><div class="prop-metric-value">${fmt(artist.igFollowers)}</div></div>` : ''}
          ${artist.youtubeSubscribers ? `<div class="prop-metric"><div class="prop-metric-label">YouTube</div><div class="prop-metric-value">${fmt(artist.youtubeSubscribers)}</div></div>` : ''}
          <div class="prop-metric"><div class="prop-metric-label">Est. Annual Revenue</div><div class="prop-metric-value">${fmtCur(p.monthlyGross * 12)}</div></div>
        </div>
        ${artist.additionalContext ? `<p style="margin-top:16px;font-size:0.88rem;color:var(--text2);line-height:1.7">${artist.additionalContext}</p>` : ''}
      </div>

      <!-- Deal Structure Summary -->
      <div class="prop-section">
        <div class="prop-section-title">Deal Structure Summary</div>
        <p>${dealSummary}</p>
      </div>

      <!-- Period 1 Terms -->
      <div class="prop-section">
        <div class="prop-section-title">Period 1 — New Masters</div>
        <table class="terms-table">
          ${rationaleRow('Masters Committed', null, deal.numMasters)}
          ${rationaleRow('Advance', 'period1_advance', deal.p1Advance)}
          ${rationaleRow('Recording Budget', 'period1_recording', deal.p1Recording)}
          ${rationaleRow('Marketing Budget', 'period1_marketing', deal.p1Marketing)}
          <tr><td>Distribution Fee</td><td>${(deal.distroFee * 100).toFixed(0)}%</td></tr>
          <tr><td>Artist / Label Split</td><td>${(deal.splitPercent * 100).toFixed(0)} / ${((1 - deal.splitPercent) * 100).toFixed(0)}</td></tr>
          <tr><td>Total Recoupable</td><td>${fmtCur(deal.p1Advance + deal.p1Recording)}</td></tr>
        </table>
      </div>

      <!-- Catalogue -->
      ${deal.catalogueIncluded ? `
      <div class="prop-section">
        <div class="prop-section-title">Catalogue Terms</div>
        <table class="terms-table">
          <tr><td>Number of Titles</td><td>${deal.numCatalogueTitles}</td></tr>
          ${rationaleRow('Catalogue Advance', 'catalogue_advance', deal.catAdvance)}
          ${rationaleRow('Catalogue Marketing', 'catalogue_marketing', deal.catMarketing)}
          <tr><td>Catalogue Royalty Rate</td><td>${deal.catRoyalty}% to artist</td></tr>
          <tr><td>Cross-Collateralized with New Masters</td><td>${deal.catCrossCol ? 'Yes' : 'No'}</td></tr>
        </table>
      </div>` : ''}

      <!-- Option Period -->
      ${deal.optionIncluded ? `
      <div class="prop-section">
        <div class="prop-section-title">Option Period</div>
        <table class="terms-table">
          <tr><td>Masters Committed</td><td>${deal.numOptionMasters}</td></tr>
          ${rationaleRow('Option Advance', 'option_advance', deal.optAdvance)}
          ${rationaleRow('Option Recording Budget', 'option_recording', deal.optRecording)}
          ${rationaleRow('Option Marketing Budget', 'option_marketing', deal.optMarketing)}
          <tr><td>Option Trigger</td><td>${deal.optTrigger === 'label' ? 'Label Option Only' : deal.optTrigger === 'mutual' ? 'Mutual Option' : 'Artist Option Only'}</td></tr>
          <tr><td>Exercise Window</td><td>${deal.optWindow} days after Period 1 delivery</td></tr>
          ${deal.optNotes ? `<tr><td>Notes</td><td style="font-size:0.82rem;color:var(--text2)">${deal.optNotes}</td></tr>` : ''}
        </table>
      </div>` : ''}

      <!-- Financial Projections -->
      <div class="prop-section">
        <div class="prop-section-title">Financial Projections — Scenario Comparison</div>
        <div class="scenario-compare">
          ${snapshotCol(projFlat, 'Flat (Conservative)')}
          ${snapshotCol(projRealistic, 'Realistic')}
          ${snapshotCol(projBreakout, 'Breakout')}
        </div>
        <p style="margin-top:16px;font-size:0.78rem;color:var(--text3)">
          Projections based on ${fmt(p.listeners)} monthly listeners at $${p.streamRate.toFixed(4)}/stream blended rate.
          Realistic = ~15% annual stream growth. Breakout = ~60% annual stream growth.
          All figures are estimates and do not constitute financial guarantees.
        </p>
      </div>

      <!-- AI Assessment -->
      ${state.aiAnalysis ? `
      <div class="prop-section">
        <div class="prop-section-title">Market Analysis</div>
        <p>${state.aiAnalysis.overall_assessment || ''}</p>
        ${state.aiAnalysis.market_context ? `<p style="margin-top:10px;font-size:0.85rem;color:var(--text2)">${state.aiAnalysis.market_context}</p>` : ''}
      </div>` : ''}

    </div>
  `;

  $('proposalDoc').innerHTML = html;
}

function regenerateProposal() { generateProposal(); }

// ─── Boot ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  showStep(1);
  initSearch();
  initUploads();
  initToggles();
});
