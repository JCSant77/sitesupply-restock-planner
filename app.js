/* =========================================================================
   SiteSupply Restock Run Planner
   Plain JS, no build step. All site/crew/item data below is simulated.
   ========================================================================= */

/* ---------- Static data ---------- */

const SITES = [
  { id: 'PBT', name: 'Palm Bay Tower', city: 'Palm Bay, FL', crew: 85, lat: 28.0345, lon: -80.5887 },
  { id: 'JBD', name: 'Jupiter Bridge Deck', city: 'Jupiter, FL', crew: 40, lat: 26.9342, lon: -80.0942 },
  { id: 'WCR', name: 'Wellington Clinic Reno', city: 'Wellington, FL', crew: 22, lat: 26.6617, lon: -80.2415 },
];

// ratePer25 = par units per 25 crew members (rounded up). AED pads use a
// fixed per-site count instead, since they are not scaled to crew size.
// heatBoost items get their par raised 50% on a heat advisory day.
const ITEMS = [
  { id: 'bandages', label: 'Adhesive bandages', unit: 'boxes', ratePer25: 2 },
  { id: 'gauze', label: 'Gauze pads', unit: 'packs', ratePer25: 2 },
  { id: 'traumaKits', label: 'Trauma kits', unit: 'kits', ratePer25: 1 },
  { id: 'burnGel', label: 'Burn gel', unit: 'tubes', ratePer25: 2 },
  { id: 'eyewash', label: 'Eyewash bottles', unit: 'bottles', ratePer25: 2 },
  { id: 'electrolyte', label: 'Electrolyte packets', unit: 'boxes', ratePer25: 3, heatBoost: true },
  { id: 'coolingTowels', label: 'Cooling towels', unit: 'towels', ratePer25: 10, heatBoost: true },
  { id: 'gloves', label: 'Nitrile gloves', unit: 'boxes', ratePer25: 2 },
  { id: 'aedPads', label: 'AED pads', unit: 'sets', fixedPerSite: 1 },
  { id: 'coldPacks', label: 'Cold packs', unit: 'packs', ratePer25: 6 },
];

// Simulated "on hand" counts, deliberately below par for several items so
// Low/Critical statuses and the heat/AED bonuses are visible on first load.
const SAMPLE_ON_HAND = {
  PBT: { bandages: 6, gauze: 8, traumaKits: 0, burnGel: 8, eyewash: 3, electrolyte: 10, coolingTowels: 35, gloves: 8, aedPads: 1, coldPacks: 5 },
  JBD: { bandages: 0, gauze: 4, traumaKits: 2, burnGel: 0, eyewash: 4, electrolyte: 1, coolingTowels: 15, gloves: 4, aedPads: 0, coldPacks: 10 },
  WCR: { bandages: 2, gauze: 1, traumaKits: 0, burnGel: 2, eyewash: 0, electrolyte: 3, coolingTowels: 8, gloves: 2, aedPads: 1, coldPacks: 6 },
};

const ONHAND_STORAGE_KEY = 'ssrp_onhand_v1';
const THEME_STORAGE_KEY = 'ssrp_theme';
const HEAT_ADVISORY_THRESHOLD_F = 95;

/* ---------- App state ---------- */

const state = {
  onHand: {},
  heat: {}, // siteId -> { status: 'loading' | 'ok' | 'error', advisory, today, tomorrow, error }
};

/* ---------- Par / status calculations ---------- */

function basePar(item, crew) {
  if (item.fixedPerSite) return item.fixedPerSite;
  return Math.ceil(crew / 25) * item.ratePer25;
}

function parFor(item, crew, heatAdvisory) {
  const base = basePar(item, crew);
  if (heatAdvisory && item.heatBoost) return Math.ceil(base * 1.5);
  return base;
}

function statusFor(onHand, par) {
  if (par <= 0) return 'ok';
  if (onHand < par * 0.25) return 'critical';
  if (onHand < par) return 'low';
  return 'ok';
}

// Computes par/on-hand/restock/status for every item at a site, plus the
// site's priority score, using current state (on-hand counts + heat data).
function computeSiteMetrics(site) {
  const heat = state.heat[site.id] || { status: 'loading', advisory: false };
  const advisory = heat.status === 'ok' && heat.advisory;
  const onHandMap = state.onHand[site.id];

  let criticalCount = 0;
  let lowCount = 0;
  let aedBelowPar = false;

  const items = ITEMS.map((item) => {
    const par = parFor(item, site.crew, advisory);
    const onHand = onHandMap[item.id] ?? 0;
    const restock = Math.max(0, par - onHand);
    const status = statusFor(onHand, par);

    if (status === 'critical') criticalCount++;
    if (status === 'low') lowCount++;
    if (item.id === 'aedPads' && onHand < par) aedBelowPar = true;

    return { ...item, par, onHand, restock, status };
  });

  const priorityScore =
    criticalCount * 3 + lowCount * 1 + (advisory ? 4 : 0) + (aedBelowPar ? 5 : 0);

  return { site, items, criticalCount, lowCount, advisory, aedBelowPar, priorityScore, heat };
}

function computeAllMetrics() {
  return SITES.map((site) => computeSiteMetrics(site));
}

/* ---------- Local storage ---------- */

function sampleOnHand() {
  return JSON.parse(JSON.stringify(SAMPLE_ON_HAND));
}

function loadOnHand() {
  try {
    const raw = localStorage.getItem(ONHAND_STORAGE_KEY);
    if (!raw) return sampleOnHand();
    const saved = JSON.parse(raw);
    const merged = sampleOnHand();
    SITES.forEach((site) => {
      if (saved[site.id]) Object.assign(merged[site.id], saved[site.id]);
    });
    return merged;
  } catch {
    return sampleOnHand();
  }
}

function saveOnHand() {
  localStorage.setItem(ONHAND_STORAGE_KEY, JSON.stringify(state.onHand));
}

/* ---------- Heat check (Open-Meteo) ---------- */

async function fetchHeatForSite(site) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${site.lat}&longitude=${site.lon}` +
    `&daily=temperature_2m_max,apparent_temperature_max&temperature_unit=fahrenheit` +
    `&timezone=America%2FNew_York&forecast_days=2`;

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Weather request failed (${res.status})`);
    const data = await res.json();
    const { time, temperature_2m_max, apparent_temperature_max } = data.daily;

    const today = { date: time[0], high: temperature_2m_max[0], apparent: apparent_temperature_max[0] };
    const tomorrow = { date: time[1], high: temperature_2m_max[1], apparent: apparent_temperature_max[1] };
    const advisory = Math.max(today.apparent, tomorrow.apparent) >= HEAT_ADVISORY_THRESHOLD_F;

    return { status: 'ok', advisory, today, tomorrow };
  } catch (err) {
    return { status: 'error', advisory: false, error: err.message };
  }
}

async function loadAllHeat() {
  const results = await Promise.all(SITES.map(fetchHeatForSite));
  SITES.forEach((site, i) => {
    state.heat[site.id] = results[i];
  });
}

/* ---------- Rendering helpers ---------- */

function statusBadge(status) {
  const map = {
    ok: ['badge-ok', 'OK'],
    low: ['badge-low', 'Low'],
    critical: ['badge-critical', 'Critical'],
  };
  const [cls, label] = map[status];
  return `<span class="badge ${cls}">${label}</span>`;
}

function heatLine(heat) {
  if (heat.status === 'loading') return 'Checking today’s heat forecast…';
  if (heat.status === 'error') return 'Heat forecast unavailable — continuing without heat adjustment.';
  const t = heat.today;
  const tm = heat.tomorrow;
  const advisoryNote = heat.advisory ? ' — Heat advisory: electrolyte and cooling towel par raised 50%.' : '';
  return `Today ${Math.round(t.high)}°F (feels ${Math.round(t.apparent)}°F) · Tomorrow ${Math.round(tm.high)}°F (feels ${Math.round(tm.apparent)}°F)${advisoryNote}`;
}

/* ---------- Site cards ---------- */

function renderSiteCards() {
  const container = document.getElementById('siteCards');
  const metricsBySite = {};
  SITES.forEach((site) => {
    metricsBySite[site.id] = computeSiteMetrics(site);
  });

  container.innerHTML = SITES.map((site) => siteCardHtml(metricsBySite[site.id])).join('');
}

function siteCardHtml(metrics) {
  const { site, items, heat } = metrics;

  const rows = items
    .map((item) => {
      const inputId = `onhand-${site.id}-${item.id}`;
      return `
        <tr>
          <th scope="row" data-label="Item">${item.label} <span class="muted">(${item.unit})</span></th>
          <td data-label="Par level" id="par-${site.id}-${item.id}">${item.par}</td>
          <td data-label="On hand">
            <label for="${inputId}" class="visually-hidden">On hand: ${item.label} at ${site.name}</label>
            <input
              class="onhand-input"
              type="number"
              min="0"
              step="1"
              inputmode="numeric"
              id="${inputId}"
              data-site="${site.id}"
              data-item="${item.id}"
              value="${item.onHand}"
            />
          </td>
          <td class="restock-cell" data-label="Restock qty" id="restock-${site.id}-${item.id}">${item.restock}</td>
          <td data-label="Status" id="status-${site.id}-${item.id}">${statusBadge(item.status)}</td>
        </tr>`;
    })
    .join('');

  return `
    <article class="site-card" data-site-card="${site.id}">
      <div class="site-card-header">
        <div class="site-card-title">
          <h3>${site.id} — ${site.name}</h3>
          <p class="muted">${site.city} · Crew of ${site.crew}</p>
        </div>
        <div class="site-card-badges" id="summary-${site.id}">${siteSummaryHtml(metrics)}</div>
      </div>
      <p class="heat-line" id="heat-${site.id}">${heatLine(heat)}</p>
      <div class="site-card-body">
        <table class="site-table">
          <caption class="visually-hidden">Supply inventory for ${site.name}</caption>
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Par level</th>
              <th scope="col">On hand</th>
              <th scope="col">Restock qty</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </article>`;
}

function siteSummaryHtml(metrics) {
  const badges = [];
  if (metrics.criticalCount > 0) badges.push(`<span class="badge badge-critical">${metrics.criticalCount} Critical</span>`);
  if (metrics.lowCount > 0) badges.push(`<span class="badge badge-low">${metrics.lowCount} Low</span>`);
  if (metrics.criticalCount === 0 && metrics.lowCount === 0) badges.push(`<span class="badge badge-ok">All OK</span>`);
  if (metrics.advisory) badges.push(`<span class="badge badge-heat">Heat advisory</span>`);
  if (metrics.aedBelowPar) badges.push(`<span class="badge badge-critical">AED below par</span>`);
  badges.push(`<span class="badge badge-neutral">Priority ${metrics.priorityScore}</span>`);
  return badges.join('');
}

// Updates just one site's derived cells (par/restock/status/summary) without
// rebuilding the inputs, so the field the user is typing in keeps focus.
function updateSiteDerived(siteId) {
  const metrics = computeSiteMetrics(SITES.find((s) => s.id === siteId));

  metrics.items.forEach((item) => {
    const parCell = document.getElementById(`par-${siteId}-${item.id}`);
    const restockCell = document.getElementById(`restock-${siteId}-${item.id}`);
    const statusCell = document.getElementById(`status-${siteId}-${item.id}`);
    if (parCell) parCell.textContent = item.par;
    if (restockCell) restockCell.textContent = item.restock;
    if (statusCell) statusCell.innerHTML = statusBadge(item.status);
  });

  const summaryEl = document.getElementById(`summary-${siteId}`);
  if (summaryEl) summaryEl.innerHTML = siteSummaryHtml(metrics);

  const heatEl = document.getElementById(`heat-${siteId}`);
  if (heatEl) heatEl.textContent = heatLine(metrics.heat);
}

/* ---------- Ranking ---------- */

function renderRanking() {
  const list = document.getElementById('rankingList');
  const ranked = computeAllMetrics().sort((a, b) => b.priorityScore - a.priorityScore);

  list.innerHTML = ranked
    .map((metrics, index) => {
      const { site } = metrics;
      const flags = [];
      if (metrics.criticalCount) flags.push(`${metrics.criticalCount} critical`);
      if (metrics.lowCount) flags.push(`${metrics.lowCount} low`);
      if (metrics.advisory) flags.push('heat advisory');
      if (metrics.aedBelowPar) flags.push('AED below par');
      const metaText = flags.length ? flags.join(' · ') : 'all items at or above par';

      return `
        <li class="rank-item">
          <span class="rank-position">${index + 1}</span>
          <div class="rank-body">
            <div class="rank-name">${site.id} — ${site.name}</div>
            <div class="rank-meta">${metaText}</div>
          </div>
          <span class="rank-score">${metrics.priorityScore}</span>
        </li>`;
    })
    .join('');
}

/* ---------- Truck run builder ---------- */

function buildPickList(runEntries) {
  return ITEMS.map((item) => {
    const perSite = {};
    let total = 0;
    runEntries.forEach((entry) => {
      const found = entry.items.find((i) => i.id === item.id);
      perSite[entry.site.id] = found.restock;
      total += found.restock;
    });
    return { item, perSite, total };
  }).filter((row) => row.total > 0);
}

function pickListText(runLabel, runEntries, rows) {
  const lines = [];
  lines.push(`${runLabel} — SiteSupply Pick List`);
  lines.push(`Stops: ${runEntries.map((e) => `${e.site.id} ${e.site.name}`).join(', ')}`);
  lines.push('');

  if (runEntries.length > 1) {
    lines.push(`Item | ${runEntries.map((e) => e.site.id).join(' | ')} | Total`);
    rows.forEach((row) => {
      const perSiteText = runEntries.map((e) => row.perSite[e.site.id]).join(' | ');
      lines.push(`${row.item.label} (${row.item.unit}) | ${perSiteText} | ${row.total}`);
    });
  } else {
    lines.push('Item | Qty');
    rows.forEach((row) => {
      lines.push(`${row.item.label} (${row.item.unit}) | ${row.total}`);
    });
  }

  if (rows.length === 0) lines.push('No restock needed — all items at or above par.');

  return lines.join('\n');
}

function pickTableHtml(runEntries, rows) {
  if (rows.length === 0) {
    return `<p class="empty-note">No restock needed for this run — all items are at or above par.</p>`;
  }

  const headCols = runEntries.length > 1
    ? `${runEntries.map((e) => `<th scope="col">${e.site.id}</th>`).join('')}<th scope="col">Total</th>`
    : `<th scope="col">Qty</th>`;

  const bodyRows = rows
    .map((row) => {
      const cells = runEntries.length > 1
        ? `${runEntries.map((e) => `<td data-label="${e.site.id}">${row.perSite[e.site.id]}</td>`).join('')}<td data-label="Total"><strong>${row.total}</strong></td>`
        : `<td data-label="Qty"><strong>${row.total}</strong></td>`;
      return `<tr><th scope="row" data-label="Item">${row.item.label} <span class="muted">(${row.item.unit})</span></th>${cells}</tr>`;
    })
    .join('');

  return `
    <table class="pick-table">
      <thead><tr><th scope="col">Item</th>${headCols}</tr></thead>
      <tbody>${bodyRows}</tbody>
    </table>`;
}

function renderTruckRuns() {
  const container = document.getElementById('truckRuns');
  const ranked = computeAllMetrics().sort((a, b) => b.priorityScore - a.priorityScore);

  const run1Entries = ranked.slice(0, 2);
  const run2Entries = ranked.slice(2);

  container.innerHTML = [
    truckRunHtml('1', 'Run 1', run1Entries),
    truckRunHtml('2', 'Run 2', run2Entries),
  ].join('');
}

function truckRunHtml(runId, runLabel, runEntries) {
  const rows = buildPickList(runEntries);
  const stopsText = runEntries.map((e) => `${e.site.id} ${e.site.name} (priority ${e.priorityScore})`).join(', ');

  return `
    <div class="truck-run" data-run="${runId}">
      <h3>${runLabel} <span class="muted">(${runEntries.length} stop${runEntries.length === 1 ? '' : 's'})</span></h3>
      <p class="run-sites">Stops: ${stopsText}</p>
      ${pickTableHtml(runEntries, rows)}
      <div class="run-actions no-print">
        <button class="btn btn-secondary btn-small copy-btn" type="button" data-run="${runId}">Copy pick list</button>
        <button class="btn btn-secondary btn-small print-btn" type="button" data-run="${runId}">Print pick list</button>
      </div>
    </div>`;
}

/* ---------- Full render ---------- */

function renderAll() {
  renderSiteCards();
  renderRanking();
  renderTruckRuns();
}

/* ---------- Theme ---------- */

function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(THEME_STORAGE_KEY, theme);
  const btn = document.getElementById('themeToggle');
  if (btn) btn.textContent = theme === 'dark' ? '☀️ Light' : '🌙 Dark';
}

function initTheme() {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  setTheme(saved || (prefersDark ? 'dark' : 'light'));
}

/* ---------- Event wiring ---------- */

function attachListeners() {
  document.getElementById('themeToggle').addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    setTheme(current === 'dark' ? 'light' : 'dark');
  });

  document.getElementById('startPlanningBtn').addEventListener('click', () => {
    document.getElementById('sitesSection').scrollIntoView({ behavior: 'smooth' });
  });

  document.getElementById('resetDataBtn').addEventListener('click', () => {
    state.onHand = sampleOnHand();
    saveOnHand();
    renderAll();
  });

  // Delegated listener so typing in an on-hand field updates derived values
  // without rebuilding the inputs (which would steal focus mid-keystroke).
  document.getElementById('siteCards').addEventListener('input', (e) => {
    const input = e.target;
    if (!input.matches('input[data-site][data-item]')) return;

    const siteId = input.dataset.site;
    const itemId = input.dataset.item;
    let value = parseInt(input.value, 10);
    if (Number.isNaN(value) || value < 0) value = 0;

    state.onHand[siteId][itemId] = value;
    saveOnHand();

    updateSiteDerived(siteId);
    renderRanking();
    renderTruckRuns();
  });

  // Normalize the visible input value (e.g. blank or negative entries) once
  // the user leaves the field.
  document.getElementById('siteCards').addEventListener('focusout', (e) => {
    const input = e.target;
    if (!input.matches('input[data-site][data-item]')) return;
    const siteId = input.dataset.site;
    const itemId = input.dataset.item;
    input.value = state.onHand[siteId][itemId];
  });

  document.getElementById('truckRuns').addEventListener('click', (e) => {
    const copyBtn = e.target.closest('.copy-btn');
    const printBtn = e.target.closest('.print-btn');

    if (copyBtn) {
      const runId = copyBtn.dataset.run;
      handleCopyPickList(runId, copyBtn);
    }

    if (printBtn) {
      const runId = printBtn.dataset.run;
      handlePrintPickList(runId);
    }
  });
}

function handleCopyPickList(runId, buttonEl) {
  const ranked = computeAllMetrics().sort((a, b) => b.priorityScore - a.priorityScore);
  const runEntries = runId === '1' ? ranked.slice(0, 2) : ranked.slice(2);
  const runLabel = runId === '1' ? 'Run 1' : 'Run 2';
  const rows = buildPickList(runEntries);
  const text = pickListText(runLabel, runEntries, rows);

  const showCopied = () => {
    const original = buttonEl.textContent;
    buttonEl.textContent = 'Copied!';
    setTimeout(() => { buttonEl.textContent = original; }, 1500);
  };

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(showCopied).catch(() => {
      window.prompt('Copy pick list:', text);
    });
  } else {
    window.prompt('Copy pick list:', text);
  }
}

function handlePrintPickList(runId) {
  document.body.setAttribute('data-print-target', `run${runId}`);
  window.print();
}

window.addEventListener('afterprint', () => {
  document.body.removeAttribute('data-print-target');
});

/* ---------- Init ---------- */

function init() {
  initTheme();
  state.onHand = loadOnHand();
  SITES.forEach((site) => {
    state.heat[site.id] = { status: 'loading', advisory: false };
  });

  renderAll();
  attachListeners();

  loadAllHeat().then(() => {
    renderAll();
  });
}

document.addEventListener('DOMContentLoaded', init);
