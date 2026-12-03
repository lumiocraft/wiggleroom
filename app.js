// Page wiring for Wiggleroom. All the maths lives in src/, this file only
// reads the inputs, calls propagate(), and paints the result.

import { parse, variablesOf } from './src/expr.js';
import { propagate, reportLine, formatMeasurement } from './src/propagate.js';

const $ = (id) => document.getElementById(id);
const formulaInput = $('formula');
const unitInput = $('unit');
const tbody = document.querySelector('#quantities tbody');
const big = $('big');
const sentence = $('sentence');
const split = $('split');
const termList = $('terms');
const errorBox = $('error');
const termsTitle = $('termsTitle');
const copyButton = $('copy');

const PRESETS = {
  density: {
    formula: 'm / V', unit: 'g/cm³',
    quantities: { m: { value: '45.2', stat: '0.1', syst: '' }, V: { value: '5.0', stat: '0.05', syst: '' } },
  },
  pendulum: {
    formula: '4 * pi^2 * L / T^2', unit: 'm/s²',
    quantities: { L: { value: '1.000', stat: '0.002', syst: '' }, T: { value: '2.006', stat: '0.002', syst: '' } },
  },
  ohm: {
    formula: 'V / I', unit: 'Ω',
    quantities: { V: { value: '5.00', stat: '0.05', syst: '0.02' }, I: { value: '0.250', stat: '0.002', syst: '' } },
  },
};

/** name -> {value, stat, syst} as typed, kept as strings so the inputs stay stable. */
const state = new Map();

function namesInFormula() {
  try {
    return [...variablesOf(parse(formulaInput.value))];
  } catch {
    return [...state.keys()];
  }
}

function syncRows() {
  const names = namesInFormula();
  for (const name of names) if (!state.has(name)) state.set(name, { value: '', stat: '', syst: '' });
  for (const name of [...state.keys()]) if (!names.includes(name)) state.delete(name);

  tbody.textContent = '';
  for (const name of names) {
    const q = state.get(name);
    const tr = document.createElement('tr');
    const th = document.createElement('td');
    th.textContent = name;
    tr.append(th);
    for (const key of ['value', 'stat', 'syst']) {
      const td = document.createElement('td');
      const input = document.createElement('input');
      input.type = 'text';
      input.inputMode = 'decimal';
      input.spellcheck = false;
      input.autocomplete = 'off';
      input.value = q[key];
      input.setAttribute('aria-label', `${name} ${key === 'value' ? 'value' : key === 'stat' ? 'random error' : 'systematic error'}`);
      input.addEventListener('input', () => {
        q[key] = input.value.trim();
        render();
      });
      td.append(input);
      tr.append(td);
    }
    tbody.append(tr);
  }
}

function quantitiesForMaths() {
  const out = {};
  for (const [name, q] of state) {
    out[name] = { value: q.value === '' ? NaN : Number(q.value), stat: q.stat === '' ? 0 : Number(q.stat), syst: q.syst === '' ? 0 : Number(q.syst) };
  }
  return out;
}

function paintError(message) {
  big.textContent = '—';
  big.classList.add('muted');
  termsTitle.hidden = true;
  sentence.textContent = message ? 'Nothing to show yet.' : '';
  hasReportLine = false;
  syncCopyState();
  split.textContent = '';
  termList.textContent = '';
  if (message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  } else {
    errorBox.hidden = true;
  }
}

function render() {
  let result;
  try {
    result = propagate(formulaInput.value, quantitiesForMaths());
  } catch (err) {
    paintError(err.message);
    return;
  }
  errorBox.hidden = true;
  big.classList.remove('muted');
  termsTitle.hidden = false;

  const unit = unitInput.value.trim();
  const shown = formatMeasurement(result.value, result.total);
  big.textContent = `${shown.text}${unit ? ` ${unit}` : ''}`;
  sentence.textContent = reportLine(result, unit);
  hasReportLine = true;
  syncCopyState();

  const parts = [`Random part ±${result.stat.toPrecision(2)}`];
  parts.push(result.syst > 0 ? `systematic part ±${result.syst.toPrecision(2)}` : 'no systematic error');
  parts.push(`total ±${result.total.toPrecision(2)}`);
  split.textContent = parts.join(' · ');

  termList.textContent = '';
  const shownTerms = result.terms.filter((t) => t.statContribution > 0 || t.systContribution > 0);
  if (shownTerms.length === 0) {
    const li = document.createElement('li');
    li.className = 'note';
    li.textContent = 'No quantity carries an error, so the uncertainty is 0. Add a random or systematic error above.';
    termList.append(li);
    return;
  }
  for (const term of shownTerms) {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = term.name;

    const track = document.createElement('span');
    track.className = 'track';
    const fill = document.createElement('span');
    fill.className = 'fill';
    fill.style.width = `${Math.max(2, Math.round(term.share * 100))}%`;
    track.append(fill);

    const share = document.createElement('span');
    share.className = 'share';
    share.textContent = `${(term.share * 100).toFixed(0)}%`;

    const note = document.createElement('span');
    note.className = 'note';
    const bits = [`changes the result by ${Math.abs(term.sensitivity).toPrecision(3)} per unit`];
    if (term.statContribution > 0) bits.push(`random part ${term.statContribution.toPrecision(2)}`);
    if (term.systContribution > 0) bits.push(`systematic part ${term.systContribution.toPrecision(2)}`);
    note.textContent = bits.join(' · ');

    li.append(name, track, share, note);
    termList.append(li);
  }
}

function applyPreset(key) {
  const preset = PRESETS[key];
  if (!preset) return;
  formulaInput.value = preset.formula;
  unitInput.value = preset.unit;
  state.clear();
  for (const [name, q] of Object.entries(preset.quantities)) state.set(name, { ...q });
  syncRows();
  render();
}

formulaInput.addEventListener('input', () => {
  syncRows();
  render();
});
unitInput.addEventListener('input', render);
for (const button of document.querySelectorAll('[data-preset]')) {
  button.addEventListener('click', () => applyPreset(button.dataset.preset));
}
let hasReportLine = false;
function syncCopyState() {
  copyButton.disabled = !hasReportLine;
}

copyButton.addEventListener('click', async () => {
  const text = sentence.textContent;
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    copyButton.textContent = 'Copied';
  } catch {
    copyButton.textContent = 'Select the line and copy it';
  }
  setTimeout(() => { copyButton.textContent = 'Copy the report line'; syncCopyState(); }, 1600);
});

// Start on the density example so the page is never empty.
applyPreset('density');
syncCopyState();

// Test hook: a headless run can read what the page computed.
window.__wiggleroom = {
  render,
  applyPreset,
  read: () => ({ big: big.textContent, sentence: sentence.textContent, split: split.textContent, error: errorBox.hidden ? null : errorBox.textContent }),
  setFormula: (value) => { formulaInput.value = value; syncRows(); render(); },
  setQuantity: (name, patch) => { state.set(name, { ...(state.get(name) || { value: '', stat: '', syst: '' }), ...patch }); syncRows(); render(); },
};
