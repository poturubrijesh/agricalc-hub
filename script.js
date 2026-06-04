/* ============================================================
   AgriCalc Hub – script.js  (v3 – Complete Validation Audit)
   
   Changes from v2:
   - Removed silent default value="50" logic (spec: no silent corrections)
   - All inputs validated strictly — never silently replaced
   - calcFertReq: N/P/K now allow 0 (user may only need one nutrient)
   - calcCOC: clearer empty-vs-zero handling, at-least-one check
   - HTML min attributes removed from validation chain (JS owns it all)
   - Added CSS .field-error rule via JS injection for portability
   - Profit margin: guard against rev=0 division (belt-and-suspenders)
   - All 'required: false' fields that are empty treated as 0 with neg guard
   - safeCalc applied to every arithmetic expression including additions
   ============================================================ */

'use strict';

/* ─────────────────────────────────────────────
   INJECT VALIDATION CSS (keeps style.css clean)
───────────────────────────────────────────── */
(function injectValidationStyles() {
  const style = document.createElement('style');
  style.textContent = `
    .field-error {
      color: #e53935;
      font-size: .75rem;
      margin-top: 4px;
      font-weight: 600;
      display: block;
      animation: errIn .2s ease;
    }
    @keyframes errIn {
      from { opacity: 0; transform: translateY(-4px); }
      to   { opacity: 1; transform: translateY(0); }
    }
    input.input-invalid, select.input-invalid {
      border-color: #e53935 !important;
      box-shadow: 0 0 0 3px rgba(229,57,53,.12) !important;
    }
  `;
  document.head.appendChild(style);
})();

/* ─────────────────────────────────────────────
   DARK MODE
───────────────────────────────────────────── */
const html       = document.documentElement;
const darkToggle = document.getElementById('darkToggle');
const toggleIcon = document.getElementById('toggleIcon');

function applyTheme(dark) {
  html.dataset.theme  = dark ? 'dark' : 'light';
  toggleIcon.textContent = dark ? '☀️' : '🌙';
}
applyTheme(localStorage.getItem('agriCalcDark') === 'true');
darkToggle.addEventListener('click', () => {
  const isDark = html.dataset.theme === 'dark';
  applyTheme(!isDark);
  localStorage.setItem('agriCalcDark', String(!isDark));
});

/* ─────────────────────────────────────────────
   MOBILE NAV
───────────────────────────────────────────── */
const navHamburger = document.getElementById('navHamburger');
const mobileNav    = document.getElementById('mobileNav');
navHamburger.addEventListener('click', () => mobileNav.classList.toggle('open'));
function closeMobileNav() { mobileNav.classList.remove('open'); }

/* ─────────────────────────────────────────────
   TOOLTIP
───────────────────────────────────────────── */
const tooltipEl = document.getElementById('tooltipPopup');
document.querySelectorAll('.info-btn[data-tooltip]').forEach(btn => {
  btn.addEventListener('mouseenter', () => {
    tooltipEl.textContent = btn.dataset.tooltip;
    tooltipEl.classList.add('show');
  });
  btn.addEventListener('mousemove', e => {
    const x = e.clientX + 14, y = e.clientY + 14;
    tooltipEl.style.left = Math.min(x, window.innerWidth - 280) + 'px';
    tooltipEl.style.top  = y + 'px';
  });
  btn.addEventListener('mouseleave', () => tooltipEl.classList.remove('show'));
});

/* ─────────────────────────────────────────────
   TOAST
───────────────────────────────────────────── */
function showToast(msg, icon = '⚠️') {
  const tc = document.getElementById('toastContainer');
  const t  = document.createElement('div');
  t.className   = 'toast';
  t.textContent = `${icon} ${msg}`;
  tc.appendChild(t);
  setTimeout(() => t.remove(), 3000);
}

/* ─────────────────────────────────────────────
   CALCULATION HISTORY
───────────────────────────────────────────── */
let calcHistory = [];
try {
  calcHistory = JSON.parse(localStorage.getItem('agriCalcHistory') || '[]');
  if (!Array.isArray(calcHistory)) calcHistory = [];
} catch { calcHistory = []; }

function saveHistory(title, data) {
  const entry = {
    id:   Date.now(), title, data,
    time: new Date().toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })
  };
  calcHistory.unshift(entry);
  if (calcHistory.length > 50) calcHistory.pop();
  try { localStorage.setItem('agriCalcHistory', JSON.stringify(calcHistory)); } catch {}
  renderHistory();
  updateHistoryBadge();
}

function renderHistory() {
  const list = document.getElementById('historyList');
  if (!list) return;
  if (!calcHistory.length) {
    list.innerHTML = '<div class="history-empty">No calculations yet. Start using a calculator above!</div>';
    return;
  }
  list.innerHTML = calcHistory.map(e => `
    <div class="history-entry">
      <div class="history-entry-title">${escHtml(e.title)}</div>
      <div class="history-entry-time">${escHtml(e.time)}</div>
      <div class="history-entry-data">${escHtml(e.data)}</div>
    </div>`).join('');
}

function updateHistoryBadge() {
  const badge = document.getElementById('historyBadge');
  if (badge) badge.textContent = calcHistory.length;
}

function clearHistory() {
  if (!confirm('Clear all calculation history?')) return;
  calcHistory = [];
  try { localStorage.removeItem('agriCalcHistory'); } catch {}
  renderHistory();
  updateHistoryBadge();
  showToast('History cleared', '🗑️');
}

renderHistory();
updateHistoryBadge();

const historyBtn     = document.getElementById('historyBtn');
const historyPanel   = document.getElementById('historyPanel');
const historyOverlay = document.getElementById('historyOverlay');
historyBtn.addEventListener('click', openHistory);
function openHistory()  { historyPanel.classList.add('open');    historyOverlay.classList.add('show'); }
function closeHistory() { historyPanel.classList.remove('open'); historyOverlay.classList.remove('show'); }

/* ─────────────────────────────────────────────
   SEARCH
───────────────────────────────────────────── */
const CALC_INDEX = [
  { name: 'Fertilizer Requirement Calculator', cat: 'Fertilizer', anchor: '#calc-fertilizer-req' },
  { name: 'Fertilizer-to-Bag Converter',       cat: 'Fertilizer', anchor: '#calc-bag-converter'   },
  { name: 'Fertilizer Cost Calculator',         cat: 'Fertilizer', anchor: '#calc-fert-cost'       },
  { name: 'Fertilizer Mixing Calculator',       cat: 'Fertilizer', anchor: '#calc-fert-mix'        },
  { name: 'Seed Rate Calculator',               cat: 'Seeds',      anchor: '#calc-seed-rate'       },
  { name: 'Germination Adjustment Calculator',  cat: 'Seeds',      anchor: '#calc-germination'     },
  { name: 'Plant Population Calculator',        cat: 'Seeds',      anchor: '#calc-plant-pop'       },
  { name: 'Pesticide Dose Calculator',          cat: 'Spray',      anchor: '#calc-pesticide'       },
  { name: 'Spray Tank Calculator',              cat: 'Spray',      anchor: '#calc-spray-tank'      },
  { name: 'Spray Mix Calculator',               cat: 'Spray',      anchor: '#calc-spray-mix'       },
  { name: 'Universal Unit Converter',           cat: 'Converters', anchor: '#calc-converters'      },
  { name: 'Cost of Cultivation Calculator',     cat: 'Economics',  anchor: '#calc-coc'             },
  { name: 'Profit Calculator',                  cat: 'Economics',  anchor: '#calc-profit'          },
  { name: 'ROI Calculator',                     cat: 'Economics',  anchor: '#calc-roi'             },
  { name: 'Break-Even Calculator',              cat: 'Economics',  anchor: '#calc-breakeven'       },
  { name: 'Crop Duration Calculator',           cat: 'Crop Plan',  anchor: '#calc-crop-duration'   },
];

const globalSearch   = document.getElementById('globalSearch');
const searchDropdown = document.getElementById('searchDropdown');

globalSearch.addEventListener('input', () => {
  const q = globalSearch.value.trim().toLowerCase();
  if (!q) { searchDropdown.classList.remove('show'); return; }
  const matches = CALC_INDEX.filter(c =>
    c.name.toLowerCase().includes(q) || c.cat.toLowerCase().includes(q)
  );
  if (!matches.length) {
    searchDropdown.innerHTML = '<div class="search-item" style="color:var(--text-soft)">No results found</div>';
  } else {
    searchDropdown.innerHTML = matches.map(m => `
      <div class="search-item" onclick="goToCalc('${m.anchor}')">
        <span>🔢</span><span>${escHtml(m.name)}</span>
        <span class="search-item-cat">${escHtml(m.cat)}</span>
      </div>`).join('');
  }
  searchDropdown.classList.add('show');
});

document.addEventListener('click', e => {
  if (!e.target.closest('.search-wrapper')) searchDropdown.classList.remove('show');
});

function goToCalc(anchor) {
  searchDropdown.classList.remove('show');
  globalSearch.value = '';
  const el = document.querySelector(anchor);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ─────────────────────────────────────────────
   UTILITY — HTML escape (XSS prevention)
───────────────────────────────────────────── */
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* ═══════════════════════════════════════════════════════════
   VALIDATION SYSTEM
   ═══════════════════════════════════════════════════════════ */

/**
 * showFieldError(fieldId, message)
 * Highlights a field red and shows an error message below it.
 * Auto-clears on next user input.
 */
function showFieldError(fieldId, message) {
  const el = document.getElementById(fieldId);
  if (!el) return;

  el.classList.add('input-invalid');

  const parent  = el.closest('.input-group') || el.parentElement;
  // Remove existing error if present
  const existing = parent.querySelector('.field-error');
  if (existing) existing.remove();

  const errEl = document.createElement('span');
  errEl.className   = 'field-error';
  errEl.textContent = message;
  parent.appendChild(errEl);

  // Clear on next user edit (once)
  el.addEventListener('input', () => clearFieldError(fieldId), { once: true });
}

/**
 * clearFieldError(fieldId)
 * Removes error state from a field.
 */
function clearFieldError(fieldId) {
  const el = document.getElementById(fieldId);
  if (!el) return;
  el.classList.remove('input-invalid');
  const parent = el.closest('.input-group') || el.parentElement;
  const errEl  = parent.querySelector('.field-error');
  if (errEl) errEl.remove();
}

/**
 * clearAllErrors(ids[])
 */
function clearAllErrors(ids) {
  ids.forEach(id => clearFieldError(id));
}

/**
 * hideResult(resultId)
 */
function hideResult(resultId) {
  const box = document.getElementById(resultId);
  if (box) { box.classList.remove('show'); box.innerHTML = ''; }
}

/**
 * validateField(fieldId, options) → { valid: bool, value: number|null }
 *
 * Options:
 *   required  (bool, default true)  – field must not be empty
 *   positive  (bool)  – value must be > 0 (also blocks negatives)
 *   min       (number)– minimum allowed (inclusive)
 *   max       (number)– maximum allowed (inclusive)
 *   integer   (bool)  – must be a whole number
 *   label     (string)– field label for error messages
 *
 *   Error message overrides:
 *   emptyMsg, nanMsg, negMsg, zeroMsg, minMsg, maxMsg, intMsg
 */
function validateField(fieldId, options = {}) {
  const el    = document.getElementById(fieldId);
  if (!el) return { valid: false, value: null };

  const raw   = el.value.trim();
  const label = options.label || 'This field';

  // ── 1. Empty check ──────────────────────────────────────────
  if (raw === '') {
    if (options.required === false) {
      // Optional field that is empty → treat as 0
      clearFieldError(fieldId);
      return { valid: true, value: 0 };
    }
    showFieldError(fieldId, options.emptyMsg || 'Please fill all required fields.');
    return { valid: false, value: null };
  }

  // ── 2. Non-numeric check ────────────────────────────────────
  // parseFloat allows leading/trailing spaces and partial strings like "12abc"
  // We want ONLY a pure number, so we test the full string
  if (!/^-?\d*\.?\d+$/.test(raw)) {
    showFieldError(fieldId, options.nanMsg || 'Please enter a valid number.');
    return { valid: false, value: null };
  }

  const num = parseFloat(raw);

  // Guard against NaN / Infinity that could slip through
  if (isNaN(num) || !isFinite(num)) {
    showFieldError(fieldId, options.nanMsg || 'Please enter a valid number.');
    return { valid: false, value: null };
  }

  // ── 3. Negative check ───────────────────────────────────────
  if (options.positive && num < 0) {
    showFieldError(fieldId, options.negMsg || `${label} cannot be negative.`);
    return { valid: false, value: null };
  }

  // ── 4. Zero check (positive means strictly > 0) ─────────────
  if (options.positive && num === 0) {
    showFieldError(fieldId, options.zeroMsg || `${label} must be greater than zero.`);
    return { valid: false, value: null };
  }

  // ── 5. Min check ────────────────────────────────────────────
  if (options.min !== undefined && num < options.min) {
    showFieldError(fieldId, options.minMsg || `${label} must be at least ${options.min}.`);
    return { valid: false, value: null };
  }

  // ── 6. Max check ────────────────────────────────────────────
  if (options.max !== undefined && num > options.max) {
    showFieldError(fieldId, options.maxMsg || `${label} must not exceed ${options.max}.`);
    return { valid: false, value: null };
  }

  // ── 7. Integer check ────────────────────────────────────────
  if (options.integer && !Number.isInteger(num)) {
    showFieldError(fieldId, options.intMsg || `${label} must be a whole number.`);
    return { valid: false, value: null };
  }

  clearFieldError(fieldId);
  return { valid: true, value: num };
}

/**
 * safeCalc(fn) → result | null
 * Wraps any arithmetic in a try-catch and guards against NaN / Infinity.
 */
function safeCalc(fn) {
  try {
    const result = fn();
    if (typeof result === 'number' && (!isFinite(result) || isNaN(result))) {
      showToast('Calculation cannot be performed with the entered values.', '❌');
      return null;
    }
    return result;
  } catch (e) {
    showToast('Calculation cannot be performed with the entered values.', '❌');
    return null;
  }
}

/* ─────────────────────────────────────────────
   NUMBER FORMATTING
───────────────────────────────────────────── */
function fmt(n, dec = 2) {
  if (n === null || n === undefined || isNaN(n) || !isFinite(n)) return '—';
  const rounded = parseFloat(n.toFixed(dec));
  return rounded.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: dec
  });
}

function fmtCurr(n) {
  if (n === null || isNaN(n) || !isFinite(n)) return '—';
  return '₹\u202F' + fmt(n, 2);
}

/* ─────────────────────────────────────────────
   RESULT DISPLAY
───────────────────────────────────────────── */
function showResult(id, items, steps, title = 'Results') {
  const box = document.getElementById(id);
  if (!box) return;

  // Abort if any computed value is invalid
  if (items.some(i => String(i.val) === '—')) {
    showToast('Calculation cannot be performed with the entered values.', '❌');
    hideResult(id);
    return;
  }

  const resultItems = items.map(i => `
    <div class="result-item">
      <span class="result-val">${escHtml(String(i.val))}</span>
      <span class="result-lbl">${escHtml(i.lbl)}</span>
    </div>`).join('');

  const stepsHtml = steps ? `
    <div class="formula-section">
      <div class="formula-title">📐 Formula & Calculation Steps</div>
      <div class="formula-steps">${escHtml(steps)}</div>
    </div>` : '';

  const historyData = items.map(i => `${i.lbl}: ${i.val}`).join(' | ');

  box.innerHTML = `
    <div class="result-title">✅ ${escHtml(title)}</div>
    <div class="result-grid">${resultItems}</div>
    ${stepsHtml}
    <div class="result-actions">
      <button class="result-action-btn" onclick="saveToHistory(${JSON.stringify(title)}, ${JSON.stringify(historyData)})">💾 Save</button>
      <button class="result-action-btn" onclick="window.print()">🖨️ Print</button>
      <button class="result-action-btn" onclick="copyResult(${JSON.stringify(id)})">📋 Copy</button>
    </div>`;
  box.classList.add('show');
}

function saveToHistory(title, data) {
  saveHistory(title, data);
  showToast('Saved to history!', '✅');
}

function copyResult(id) {
  const box = document.getElementById(id);
  if (!box) return;
  const vals = [...box.querySelectorAll('.result-item')].map(i =>
    `${i.querySelector('.result-lbl').textContent}: ${i.querySelector('.result-val').textContent}`
  );
  navigator.clipboard.writeText(vals.join('\n'))
    .then(()  => showToast('Copied to clipboard!', '📋'))
    .catch(()  => showToast('Copy failed – please copy manually.', '❌'));
}

function getStr(id) { return (document.getElementById(id)?.value || '').trim(); }

/* ═══════════════════════════════════════════════════════════
   FERTILIZER CALCULATORS
   ═══════════════════════════════════════════════════════════ */

/* 1 · Fertilizer Requirement Calculator
   NOTE: N, P, K allow 0 — a user may only need one or two nutrients.
         Area must be > 0. At least one of N/P/K must be > 0.           */
function calcFertReq() {
  const fields = ['fr_area', 'fr_n', 'fr_p', 'fr_k'];
  clearAllErrors(fields);
  hideResult('fr_result');

  const area = validateField('fr_area', {
    label:    'Area',
    positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Area must be greater than zero.',
    negMsg:   'Area cannot be negative.'
  });

  // N, P, K: required, min 0 (allow zero — farmer may specify only 1 or 2)
  const n = validateField('fr_n', {
    label:    'N Recommendation',
    required: true,
    min:      0,
    emptyMsg: 'Please fill all required fields.',
    minMsg:   'N Recommendation cannot be negative.'
  });
  const p = validateField('fr_p', {
    label:    'P Recommendation',
    required: true,
    min:      0,
    emptyMsg: 'Please fill all required fields.',
    minMsg:   'P Recommendation cannot be negative.'
  });
  const k = validateField('fr_k', {
    label:    'K Recommendation',
    required: true,
    min:      0,
    emptyMsg: 'Please fill all required fields.',
    minMsg:   'K Recommendation cannot be negative.'
  });

  if (!area.valid || !n.valid || !p.valid || !k.valid) return;

  // Guard: at least one nutrient must be > 0
  if (n.value === 0 && p.value === 0 && k.value === 0) {
    showFieldError('fr_n', 'At least one of N, P, or K must be greater than zero.');
    return;
  }

  const unitLabel = document.getElementById('fr_unit').value === '1' ? 'Acre' : 'Hectare';
  const totalN = safeCalc(() => area.value * n.value);
  const totalP = safeCalc(() => area.value * p.value);
  const totalK = safeCalc(() => area.value * k.value);
  if (totalN === null || totalP === null || totalK === null) return;

  const totalNPK = safeCalc(() => totalN + totalP + totalK);
  if (totalNPK === null) return;

  const steps =
`Area: ${area.value} ${unitLabel}
N Recommendation: ${n.value} kg/${unitLabel}   →   Total N = ${area.value} × ${n.value} = ${fmt(totalN)} kg
P Recommendation: ${p.value} kg/${unitLabel}   →   Total P = ${area.value} × ${p.value} = ${fmt(totalP)} kg
K Recommendation: ${k.value} kg/${unitLabel}   →   Total K = ${area.value} × ${k.value} = ${fmt(totalK)} kg`;

  showResult('fr_result', [
    { val: fmt(totalN) + ' kg',    lbl: 'Total Nitrogen (N)' },
    { val: fmt(totalP) + ' kg',    lbl: 'Total Phosphorus (P)' },
    { val: fmt(totalK) + ' kg',    lbl: 'Total Potassium (K)' },
    { val: fmt(totalNPK) + ' kg',  lbl: 'Total NPK Required' },
  ], steps, 'Fertilizer Requirement');
}

/* 2 · Fertilizer-to-Bag Converter */
function setFertPreset(pct, lbl) {
  document.getElementById('bag_pct').value = pct;
  clearFieldError('bag_pct');
  showToast(`Preset applied: ${lbl}`, '✅');
}

function calcBagConverter() {
  const fields = ['bag_nutrient', 'bag_pct', 'bag_weight'];
  clearAllErrors(fields);
  hideResult('bag_result');

  const nutrient = validateField('bag_nutrient', {
    label:    'Nutrient Required',
    positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Nutrient required must be greater than zero.',
    negMsg:   'Nutrient required cannot be negative.'
  });

  const pct = validateField('bag_pct', {
    label:    'Nutrient Percentage',
    positive: true,
    max:      100,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Percentage must be greater than zero.',
    negMsg:   'Percentage cannot be negative.',
    maxMsg:   'Nutrient percentage cannot exceed 100%.'
  });

  const bagWt = validateField('bag_weight', {
    label:    'Bag Weight',
    positive: true,
    emptyMsg: 'Bag weight must be entered.',
    zeroMsg:  'Bag weight must be greater than zero.',
    negMsg:   'Bag weight cannot be negative.'
  });

  if (!nutrient.valid || !pct.valid || !bagWt.valid) return;

  const fertReq = safeCalc(() => nutrient.value / (pct.value / 100));
  if (fertReq === null) return;
  const bags = safeCalc(() => fertReq / bagWt.value);
  if (bags === null) return;

  const steps =
`Nutrient Required: ${nutrient.value} kg
Nutrient % in Fertilizer: ${pct.value}%
Bag Weight: ${bagWt.value} kg

Fertilizer Required = Nutrient ÷ (Nutrient% ÷ 100)
                    = ${nutrient.value} ÷ (${pct.value} ÷ 100)
                    = ${nutrient.value} ÷ ${pct.value / 100}
                    = ${fmt(fertReq)} kg

Number of Bags = ${fmt(fertReq)} ÷ ${bagWt.value}
               = ${fmt(bags)} bags
               ≈ ${Math.ceil(bags)} bags (rounded up)`;

  showResult('bag_result', [
    { val: fmt(fertReq) + ' kg', lbl: 'Fertilizer Required' },
    { val: fmt(bags, 2),         lbl: 'Exact Bags Needed' },
    { val: Math.ceil(bags),      lbl: 'Bags to Purchase (↑)' },
  ], steps, 'Fertilizer-to-Bag Result');
}

/* 3 · Fertilizer Cost Calculator */
function calcFertCost() {
  const fields = ['fc_qty', 'fc_price', 'fc_bagwt'];
  clearAllErrors(fields);
  hideResult('fc_result');

  const qty = validateField('fc_qty', {
    label:    'Fertilizer Quantity',
    positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Fertilizer quantity must be greater than zero.',
    negMsg:   'Fertilizer quantity cannot be negative.'
  });

  const price = validateField('fc_price', {
    label:    'Price per Bag',
    positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Price per bag must be greater than zero.',
    negMsg:   'Price per bag cannot be negative.'
  });

  const bagWt = validateField('fc_bagwt', {
    label:    'Bag Weight',
    positive: true,
    emptyMsg: 'Bag weight must be entered.',
    zeroMsg:  'Bag weight must be greater than zero.',
    negMsg:   'Bag weight cannot be negative.'
  });

  if (!qty.valid || !price.valid || !bagWt.valid) return;

  const bags      = safeCalc(() => qty.value / bagWt.value);
  if (bags === null) return;
  const totalCost = safeCalc(() => bags * price.value);
  if (totalCost === null) return;
  const costPerKg = safeCalc(() => price.value / bagWt.value);
  if (costPerKg === null) return;

  const steps =
`Fertilizer Quantity: ${qty.value} kg
Bag Weight: ${bagWt.value} kg
Price per Bag: ₹${price.value}

Number of Bags = ${qty.value} ÷ ${bagWt.value} = ${fmt(bags)} bags

Total Cost = ${fmt(bags)} × ₹${price.value} = ${fmtCurr(totalCost)}`;

  showResult('fc_result', [
    { val: fmt(bags, 2) + ' bags', lbl: 'Bags Required' },
    { val: fmtCurr(totalCost),     lbl: 'Total Fertilizer Cost' },
    { val: fmtCurr(costPerKg),     lbl: 'Cost per kg' },
  ], steps, 'Fertilizer Cost');
}

/* 4 · Fertilizer Mixing Calculator */
function calcFertMix() {
  const fields = ['mix_rn', 'mix_rp', 'mix_rk', 'mix_f1', 'mix_f2', 'mix_f3'];
  clearAllErrors(fields);
  hideResult('mix_result');

  const rn = validateField('mix_rn', {
    label: 'Required N', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Required N must be greater than zero.',
    negMsg:   'Required N cannot be negative.'
  });
  const rp = validateField('mix_rp', {
    label: 'Required P', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Required P must be greater than zero.',
    negMsg:   'Required P cannot be negative.'
  });
  const rk = validateField('mix_rk', {
    label: 'Required K', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Required K must be greater than zero.',
    negMsg:   'Required K cannot be negative.'
  });
  const f1 = validateField('mix_f1', {
    label: 'Fertilizer 1 N%', positive: true, max: 100,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Fertilizer 1 nutrient % must be greater than zero.',
    negMsg:   'Fertilizer 1 % cannot be negative.',
    maxMsg:   'Nutrient % cannot exceed 100.'
  });
  const f2 = validateField('mix_f2', {
    label: 'Fertilizer 2 P%', positive: true, max: 100,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Fertilizer 2 nutrient % must be greater than zero.',
    negMsg:   'Fertilizer 2 % cannot be negative.',
    maxMsg:   'Nutrient % cannot exceed 100.'
  });
  const f3 = validateField('mix_f3', {
    label: 'Fertilizer 3 K%', positive: true, max: 100,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Fertilizer 3 nutrient % must be greater than zero.',
    negMsg:   'Fertilizer 3 % cannot be negative.',
    maxMsg:   'Nutrient % cannot exceed 100.'
  });

  if (!rn.valid || !rp.valid || !rk.valid || !f1.valid || !f2.valid || !f3.valid) return;

  const qty1 = safeCalc(() => (rn.value / f1.value) * 100);
  const qty2 = safeCalc(() => (rp.value / f2.value) * 100);
  const qty3 = safeCalc(() => (rk.value / f3.value) * 100);
  if (qty1 === null || qty2 === null || qty3 === null) return;

  const totalMix = safeCalc(() => qty1 + qty2 + qty3);
  if (totalMix === null) return;

  const steps =
`Fertilizer 1 (N-source, ${f1.value}%):
  Qty = Required N ÷ N% × 100 = ${rn.value} ÷ ${f1.value} × 100 = ${fmt(qty1)} kg

Fertilizer 2 (P-source, ${f2.value}%):
  Qty = Required P ÷ P% × 100 = ${rp.value} ÷ ${f2.value} × 100 = ${fmt(qty2)} kg

Fertilizer 3 (K-source, ${f3.value}%):
  Qty = Required K ÷ K% × 100 = ${rk.value} ÷ ${f3.value} × 100 = ${fmt(qty3)} kg

Total Mix Weight = ${fmt(totalMix)} kg`;

  showResult('mix_result', [
    { val: fmt(qty1) + ' kg',    lbl: `Fertilizer 1 (${f1.value}%N)` },
    { val: fmt(qty2) + ' kg',    lbl: `Fertilizer 2 (${f2.value}%P)` },
    { val: fmt(qty3) + ' kg',    lbl: `Fertilizer 3 (${f3.value}%K)` },
    { val: fmt(totalMix) + ' kg', lbl: 'Total Mix Weight' },
  ], steps, 'Fertilizer Mix Quantities');
}

/* ═══════════════════════════════════════════════════════════
   SEED TOOLS
   ═══════════════════════════════════════════════════════════ */

/* 1 · Seed Rate Calculator */
function calcSeedRate() {
  const fields = ['sr_area', 'sr_rate'];
  clearAllErrors(fields);
  hideResult('sr_result');

  const area = validateField('sr_area', {
    label: 'Area', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Area must be greater than zero.',
    negMsg:   'Area cannot be negative.'
  });
  const rate = validateField('sr_rate', {
    label: 'Seed Rate', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Seed rate must be greater than zero.',
    negMsg:   'Seed rate cannot be negative.'
  });

  if (!area.valid || !rate.valid) return;

  const unit  = getStr('sr_unit');
  const total = safeCalc(() => area.value * rate.value);
  if (total === null) return;

  const steps =
`Area: ${area.value} ${unit}
Seed Rate: ${rate.value} kg/${unit}

Total Seed = Area × Seed Rate
           = ${area.value} × ${rate.value}
           = ${fmt(total)} kg`;

  showResult('sr_result', [
    { val: fmt(total) + ' kg',    lbl: 'Total Seed Required' },
    { val: rate.value + ' kg',    lbl: `Rate per ${unit}` },
  ], steps, 'Seed Requirement');
}

/* 2 · Germination Adjustment */
function calcGermination() {
  const fields = ['germ_rate', 'germ_pct'];
  clearAllErrors(fields);
  hideResult('germ_result');

  const rate = validateField('germ_rate', {
    label: 'Seed Rate', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Seed rate must be greater than zero.',
    negMsg:   'Seed rate cannot be negative.'
  });
  const pct = validateField('germ_pct', {
    label: 'Germination %', positive: true, max: 100,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Germination % must be greater than zero.',
    negMsg:   'Germination % cannot be negative.',
    maxMsg:   'Germination % cannot exceed 100.'
  });

  if (!rate.valid || !pct.valid) return;

  const adjusted  = safeCalc(() => rate.value * (100 / pct.value));
  if (adjusted === null) return;
  const extraSeed = safeCalc(() => adjusted - rate.value);
  if (extraSeed === null) return;

  const steps =
`Recommended Seed Rate: ${rate.value} kg/acre
Germination %: ${pct.value}%

Adjusted Rate = Recommended Rate × (100 ÷ Germination %)
              = ${rate.value} × (100 ÷ ${pct.value})
              = ${rate.value} × ${fmt(100 / pct.value, 4)}
              = ${fmt(adjusted)} kg/acre

Extra seed needed to compensate: ${fmt(extraSeed)} kg/acre`;

  showResult('germ_result', [
    { val: fmt(adjusted) + ' kg/acre',  lbl: 'Adjusted Seed Rate' },
    { val: fmt(extraSeed) + ' kg/acre', lbl: 'Extra Seed Needed' },
    { val: pct.value + '%',             lbl: 'Germination %' },
  ], steps, 'Germination-Adjusted Seed Rate');
}

/* 3 · Plant Population */
function calcPlantPop() {
  const fields = ['pp_area', 'pp_row', 'pp_plant'];
  clearAllErrors(fields);
  hideResult('pp_result');

  const area = validateField('pp_area', {
    label: 'Area', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Area must be greater than zero.',
    negMsg:   'Area cannot be negative.'
  });
  const rowSp = validateField('pp_row', {
    label: 'Row Spacing', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Row spacing must be greater than zero.',
    negMsg:   'Row spacing cannot be negative.'
  });
  const plSp = validateField('pp_plant', {
    label: 'Plant Spacing', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Plant spacing must be greater than zero.',
    negMsg:   'Plant spacing cannot be negative.'
  });

  if (!area.valid || !rowSp.valid || !plSp.valid) return;

  const spacing = safeCalc(() => rowSp.value * plSp.value);
  if (spacing === null) return;
  // Double-guard: spacing = 0 would cause division by zero
  if (spacing === 0) {
    showToast('Spacing product is zero — cannot divide. Check row and plant spacing.', '❌');
    return;
  }

  const pop    = safeCalc(() => area.value / spacing);
  if (pop === null) return;
  const perSqM = safeCalc(() => 1 / spacing);
  if (perSqM === null) return;

  const steps =
`Area: ${area.value} m²
Row Spacing: ${rowSp.value} m
Plant Spacing: ${plSp.value} m

Population = Area ÷ (Row Spacing × Plant Spacing)
           = ${area.value} ÷ (${rowSp.value} × ${plSp.value})
           = ${area.value} ÷ ${fmt(spacing, 4)}
           = ${fmt(pop, 0)} plants

Density = 1 ÷ (${rowSp.value} × ${plSp.value}) = ${fmt(perSqM, 2)} plants/m²`;

  showResult('pp_result', [
    { val: fmt(pop, 0),             lbl: 'Total Plant Population' },
    { val: fmt(perSqM, 2) + '/m²', lbl: 'Plant Density' },
  ], steps, 'Plant Population');
}

/* ═══════════════════════════════════════════════════════════
   SPRAY TOOLS
   ═══════════════════════════════════════════════════════════ */

/* 1 · Pesticide Dose */
function calcPesticide() {
  const fields = ['pd_dose', 'pd_area'];
  clearAllErrors(fields);
  hideResult('pd_result');

  const dose = validateField('pd_dose', {
    label: 'Dose per Acre', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Dose must be greater than zero.',
    negMsg:   'Dose cannot be negative.'
  });
  const area = validateField('pd_area', {
    label: 'Area', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Area must be greater than zero.',
    negMsg:   'Area cannot be negative.'
  });

  if (!dose.valid || !area.valid) return;

  const unit  = getStr('pd_unit');
  const total = safeCalc(() => dose.value * area.value);
  if (total === null) return;

  const steps =
`Dose per Acre: ${dose.value} ${unit}
Area: ${area.value} acres

Total Dose = Dose × Area
           = ${dose.value} × ${area.value}
           = ${fmt(total)} ${unit}`;

  showResult('pd_result', [
    { val: fmt(total) + ' ' + unit,  lbl: 'Total Pesticide Required' },
    { val: dose.value + ' ' + unit,  lbl: 'Dose per Acre' },
    { val: area.value + ' acres',    lbl: 'Area Covered' },
  ], steps, 'Pesticide Requirement');
}

/* 2 · Spray Tank */
function calcSprayTank() {
  const fields = ['st_vol', 'st_tank'];
  clearAllErrors(fields);
  hideResult('st_result');

  const vol = validateField('st_vol', {
    label: 'Total Spray Volume', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Spray volume must be greater than zero.',
    negMsg:   'Spray volume cannot be negative.'
  });
  const tank = validateField('st_tank', {
    label: 'Tank Capacity', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Tank capacity must be greater than zero.',
    negMsg:   'Tank capacity cannot be negative.'
  });

  if (!vol.valid || !tank.valid) return;

  const refills   = safeCalc(() => vol.value / tank.value);
  if (refills === null) return;
  const fullFills = Math.floor(refills);
  const remainder = safeCalc(() => (refills - fullFills) * tank.value);
  if (remainder === null) return;

  const steps =
`Total Spray Volume: ${vol.value} L
Tank Capacity: ${tank.value} L

Number of Refills = Total Volume ÷ Tank Capacity
                 = ${vol.value} ÷ ${tank.value}
                 = ${fmt(refills, 2)} refills

Full Tank Fills: ${fullFills}
Partial Fill: ${fmt(remainder, 1)} L`;

  showResult('st_result', [
    { val: fmt(refills, 1),            lbl: 'Total Refills Needed' },
    { val: fullFills,                  lbl: 'Full Tank Fills' },
    { val: fmt(remainder, 1) + ' L',   lbl: 'Last Partial Fill' },
  ], steps, 'Spray Tank Refills');
}

/* 3 · Spray Mix */
function calcSprayMix() {
  const fields = ['sm_dose', 'sm_water'];
  clearAllErrors(fields);
  hideResult('sm_result');

  const dose = validateField('sm_dose', {
    label: 'Dose per Litre', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Dose must be greater than zero.',
    negMsg:   'Dose cannot be negative.'
  });
  const water = validateField('sm_water', {
    label: 'Water Volume', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Water volume must be greater than zero.',
    negMsg:   'Water volume cannot be negative.'
  });

  if (!dose.valid || !water.valid) return;

  const unit = getStr('sm_unit');
  const qty  = safeCalc(() => dose.value * water.value);
  if (qty === null) return;

  const steps =
`Recommended Dose: ${dose.value} ${unit} per L water
Total Water Volume: ${water.value} L

Product Quantity = Dose × Water Volume
                = ${dose.value} × ${water.value}
                = ${fmt(qty)} ${unit}`;

  showResult('sm_result', [
    { val: fmt(qty) + ' ' + unit,           lbl: 'Product to Add' },
    { val: water.value + ' L',              lbl: 'Water Volume' },
    { val: dose.value + ' ' + unit + '/L',  lbl: 'Concentration' },
  ], steps, 'Spray Mix Quantity');
}

/* ═══════════════════════════════════════════════════════════
   UNIT CONVERTERS (real-time, bidirectional)
   ═══════════════════════════════════════════════════════════ */
const CONVERTERS = {
  area: [
    { from: 'Acre',    to: 'Hectare',       factor: 0.404686,     reverse: 2.47105 },
    { from: 'Acre',    to: 'Square Meter',  factor: 4046.86,      reverse: 1 / 4046.86 },
    { from: 'Acre',    to: 'Square Feet',   factor: 43560,        reverse: 1 / 43560 },
    { from: 'Hectare', to: 'Square Meter',  factor: 10000,        reverse: 0.0001 },
  ],
  weight: [
    { from: 'Kilogram', to: 'Gram',   factor: 1000,   reverse: 0.001 },
    { from: 'Ton',      to: 'Kg',     factor: 1000,   reverse: 0.001 },
    { from: 'Quintal',  to: 'Kg',     factor: 100,    reverse: 0.01 },
  ],
  volume: [
    { from: 'Liter', to: 'Milliliter', factor: 1000, reverse: 0.001 },
  ],
  length: [
    { from: 'Kilometer', to: 'Meter',       factor: 1000,    reverse: 0.001 },
    { from: 'Meter',     to: 'Centimeter',  factor: 100,     reverse: 0.01 },
    { from: 'Meter',     to: 'Feet',        factor: 3.28084, reverse: 0.3048 },
  ],
  temp: [
    {
      from: 'Celsius', to: 'Fahrenheit',
      fn:        c => c * 9 / 5 + 32,
      reverseFn: f => (f - 32) * 5 / 9
    },
  ]
};

function buildConverters() {
  Object.entries(CONVERTERS).forEach(([category, convs]) => {
    const grid = document.getElementById(`${category}-conv-grid`);
    if (!grid) return;
    convs.forEach((c, idx) => {
      const isTemp = !!c.fn;
      const fwdId  = `conv_${category}_${idx}_fwd`;
      const revId  = `conv_${category}_${idx}_rev`;

      const row = document.createElement('div');
      row.className = 'conv-row';
      row.innerHTML = `
        <div class="conv-input-wrap">
          <label class="conv-lbl">${escHtml(c.from)}</label>
          <input class="conv-input" type="number" id="${fwdId}" placeholder="0" step="any"/>
        </div>
        <span class="conv-arrow">⇌</span>
        <div class="conv-output-wrap">
          <label class="conv-lbl">${escHtml(c.to)}</label>
          <input class="conv-input" type="number" id="${revId}" placeholder="0" step="any"/>
        </div>`;
      grid.appendChild(row);

      const fwdInput = row.querySelector(`#${fwdId}`);
      const revInput = row.querySelector(`#${revId}`);

      fwdInput.addEventListener('input', () => {
        const v = parseFloat(fwdInput.value);
        if (fwdInput.value === '' || isNaN(v)) { revInput.value = ''; return; }
        const result = isTemp ? c.fn(v) : v * c.factor;
        revInput.value = isFinite(result) ? +result.toFixed(8) : '';
      });
      revInput.addEventListener('input', () => {
        const v = parseFloat(revInput.value);
        if (revInput.value === '' || isNaN(v)) { fwdInput.value = ''; return; }
        const result = isTemp ? c.reverseFn(v) : v * c.reverse;
        fwdInput.value = isFinite(result) ? +result.toFixed(8) : '';
      });
    });
  });
}

function switchConvTab(cat, btn) {
  document.querySelectorAll('.conv-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.converter-panel').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById(`conv-${cat}`).classList.add('active');
}

buildConverters();

/* ═══════════════════════════════════════════════════════════
   FARM ECONOMICS
   ═══════════════════════════════════════════════════════════ */

/* 1 · Cost of Cultivation
   All 6 cost fields are optional (default 0) but must be ≥ 0.
   At least one field must be filled.                           */
function calcCOC() {
  const fields = ['coc_seed', 'coc_fert', 'coc_labour', 'coc_irrig', 'coc_mach', 'coc_other'];
  clearAllErrors(fields);
  hideResult('coc_result');

  const labels = {
    coc_seed:   'Seed Cost',
    coc_fert:   'Fertilizer Cost',
    coc_labour: 'Labour Cost',
    coc_irrig:  'Irrigation Cost',
    coc_mach:   'Machinery Cost',
    coc_other:  'Other Expenses',
  };

  let allValid = true;
  const values = {};
  let atLeastOneFilled = false;

  fields.forEach(id => {
    const raw = document.getElementById(id)?.value.trim();
    if (raw === '') {
      values[id] = 0; // empty = 0, fine
      return;
    }
    atLeastOneFilled = true;
    const v = validateField(id, {
      required: false,
      min: 0,
      minMsg: `${labels[id]} cannot be negative.`
    });
    if (!v.valid) { allValid = false; }
    else { values[id] = v.value; }
  });

  if (!allValid) return;

  if (!atLeastOneFilled) {
    showToast('Please enter at least one cost value.', '⚠️');
    return;
  }

  const total = safeCalc(() =>
    values.coc_seed + values.coc_fert + values.coc_labour +
    values.coc_irrig + values.coc_mach + values.coc_other
  );
  if (total === null) return;

  const steps =
`Seed Cost:        ${fmtCurr(values.coc_seed)}
Fertilizer Cost:  ${fmtCurr(values.coc_fert)}
Labour Cost:      ${fmtCurr(values.coc_labour)}
Irrigation Cost:  ${fmtCurr(values.coc_irrig)}
Machinery Cost:   ${fmtCurr(values.coc_mach)}
Other Expenses:   ${fmtCurr(values.coc_other)}
─────────────────────────────────────
Total Cost:       ${fmtCurr(total)}`;

  showResult('coc_result', [
    { val: fmtCurr(total),              lbl: 'Total Cost of Cultivation' },
    { val: fmtCurr(values.coc_seed),    lbl: 'Seed' },
    { val: fmtCurr(values.coc_fert),    lbl: 'Fertilizer' },
    { val: fmtCurr(values.coc_labour),  lbl: 'Labour' },
  ], steps, 'Cost of Cultivation');
}

/* 2 · Profit Calculator */
function calcProfit() {
  const fields = ['prof_rev', 'prof_cost'];
  clearAllErrors(fields);
  hideResult('prof_result');

  const rev = validateField('prof_rev', {
    label: 'Total Revenue', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Revenue must be greater than zero.',
    negMsg:   'Revenue cannot be negative.'
  });
  const cost = validateField('prof_cost', {
    label: 'Total Cost', min: 0,
    emptyMsg: 'Please fill all required fields.',
    minMsg:   'Cost cannot be negative.',
    required: true
  });

  if (!rev.valid || !cost.valid) return;

  const profit = safeCalc(() => rev.value - cost.value);
  if (profit === null) return;

  // rev.value is validated > 0, so division is safe; safeCalc is belt-and-suspenders
  const margin = safeCalc(() => (profit / rev.value) * 100);
  if (margin === null) return;

  const isProfit = profit >= 0;
  const steps =
`Total Revenue: ${fmtCurr(rev.value)}
Total Cost:    ${fmtCurr(cost.value)}

Profit = Revenue − Cost
       = ${fmt(rev.value)} − ${fmt(cost.value)}
       = ${fmtCurr(profit)}

Profit Margin % = (Profit ÷ Revenue) × 100
                = (${fmt(profit)} ÷ ${fmt(rev.value)}) × 100
                = ${fmt(margin)}%`;

  showResult('prof_result', [
    { val: fmtCurr(profit),    lbl: isProfit ? '💰 Net Profit' : '📉 Net Loss' },
    { val: fmt(margin) + '%',  lbl: 'Profit Margin' },
    { val: fmtCurr(rev.value), lbl: 'Total Revenue' },
    { val: fmtCurr(cost.value), lbl: 'Total Cost' },
  ], steps, 'Profit Analysis');
}

/* 3 · ROI Calculator */
function calcROI() {
  const fields = ['roi_profit', 'roi_invest'];
  clearAllErrors(fields);
  hideResult('roi_result');

  // Profit can be negative (loss scenario)
  const profit = validateField('roi_profit', {
    label: 'Net Profit',
    required: true,
    emptyMsg: 'Please fill all required fields.'
  });
  const invest = validateField('roi_invest', {
    label: 'Total Investment', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Investment must be greater than zero.',
    negMsg:   'Investment cannot be negative.'
  });

  if (!profit.valid || !invest.valid) return;

  const roi = safeCalc(() => (profit.value / invest.value) * 100);
  if (roi === null) return;

  const steps =
`Net Profit:       ${fmtCurr(profit.value)}
Total Investment: ${fmtCurr(invest.value)}

ROI (%) = (Profit ÷ Investment) × 100
        = (${fmt(profit.value)} ÷ ${fmt(invest.value)}) × 100
        = ${fmt(roi)}%

${roi >= 0 ? '✅ Positive return on investment' : '⚠️ Negative return — review cost structure'}`;

  showResult('roi_result', [
    { val: fmt(roi) + '%',          lbl: roi >= 0 ? '📈 ROI' : '📉 ROI (Loss)' },
    { val: fmtCurr(invest.value),   lbl: 'Investment' },
    { val: fmtCurr(profit.value),   lbl: 'Net Profit' },
  ], steps, 'Return on Investment');
}

/* 4 · Break-Even */
function calcBreakEven() {
  const fields = ['be_cost', 'be_price'];
  clearAllErrors(fields);
  hideResult('be_result');

  const cost = validateField('be_cost', {
    label: 'Total Cost', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Total cost must be greater than zero.',
    negMsg:   'Total cost cannot be negative.'
  });
  const price = validateField('be_price', {
    label: 'Selling Price per Unit', positive: true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Selling price must be greater than zero.',
    negMsg:   'Selling price cannot be negative.'
  });

  if (!cost.valid || !price.valid) return;

  const beQty = safeCalc(() => cost.value / price.value);
  if (beQty === null) return;

  const steps =
`Total Cost:             ${fmtCurr(cost.value)}
Selling Price per Unit: ${fmtCurr(price.value)}

Break-Even Quantity = Total Cost ÷ Selling Price per Unit
                    = ${fmt(cost.value)} ÷ ${fmt(price.value)}
                    = ${fmt(beQty)} units

You need to sell at least ${Math.ceil(beQty)} units to cover all costs.`;

  showResult('be_result', [
    { val: fmt(beQty, 2),          lbl: 'Break-Even Quantity' },
    { val: Math.ceil(beQty),       lbl: 'Units to Sell (min)' },
    { val: fmtCurr(price.value),   lbl: 'Price per Unit' },
  ], steps, 'Break-Even Analysis');
}

/* ═══════════════════════════════════════════════════════════
   CROP PLANNING
   ═══════════════════════════════════════════════════════════ */
function calcCropDuration() {
  clearFieldError('cd_sow');
  clearFieldError('cd_dur');
  hideResult('cd_result');

  const sowStr = getStr('cd_sow');
  if (!sowStr) {
    showFieldError('cd_sow', 'Please select a sowing date.');
    return;
  }

  const sow = new Date(sowStr);
  if (isNaN(sow.getTime())) {
    showFieldError('cd_sow', 'Please enter a valid date.');
    return;
  }

  const dur = validateField('cd_dur', {
    label:    'Crop Duration',
    positive: true,
    integer:  true,
    emptyMsg: 'Please fill all required fields.',
    zeroMsg:  'Crop duration must be greater than zero.',
    negMsg:   'Crop duration cannot be negative.',
    intMsg:   'Crop duration must be a whole number of days.'
  });
  if (!dur.valid) return;

  const harvest = new Date(sow);
  harvest.setDate(harvest.getDate() + dur.value);

  const dateOpts = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
  const sowFmt   = sow.toLocaleDateString('en-IN', dateOpts);
  const harFmt   = harvest.toLocaleDateString('en-IN', dateOpts);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  harvest.setHours(0, 0, 0, 0);
  const daysLeft    = Math.round((harvest - today) / (1000 * 60 * 60 * 24));
  const daysLeftStr = daysLeft > 0
    ? `${daysLeft} day${daysLeft !== 1 ? 's' : ''} from today`
    : daysLeft === 0
    ? 'Today is harvest day! 🎉'
    : `${Math.abs(daysLeft)} day${Math.abs(daysLeft) !== 1 ? 's' : ''} ago`;

  const steps =
`Sowing Date:   ${sowFmt}
Crop Duration: ${dur.value} days

Harvest Date = Sowing Date + ${dur.value} days
             = ${harFmt}

Status from today: ${daysLeftStr}`;

  showResult('cd_result', [
    { val: harvest.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }), lbl: '🌾 Expected Harvest Date' },
    { val: dur.value + ' days', lbl: 'Crop Duration' },
    { val: daysLeftStr,         lbl: 'From Today' },
  ], steps, 'Crop Duration Plan');
}

/* ─────────────────────────────────────────────
   ANCHOR SCROLL
───────────────────────────────────────────── */
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
  anchor.addEventListener('click', function (e) {
    const target = document.querySelector(this.getAttribute('href'));
    if (target) {
      e.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
});

/* ─────────────────────────────────────────────
   NAVBAR SCROLL SHADOW
───────────────────────────────────────────── */
const navbar = document.getElementById('navbar');
window.addEventListener('scroll', () => {
  navbar.style.boxShadow = window.scrollY > 10
    ? '0 2px 20px rgba(27,94,32,.15)' : 'none';
}, { passive: true });

/* ─────────────────────────────────────────────
   DEFAULT SOWING DATE = TODAY
───────────────────────────────────────────── */
window.addEventListener('DOMContentLoaded', () => {
  const sowInput = document.getElementById('cd_sow');
  if (sowInput) sowInput.value = new Date().toISOString().split('T')[0];
});
