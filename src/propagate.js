// Uncertainty propagation for lab formulas. Pure functions, no DOM.
//
// Each quantity carries two parts:
//   stat - random / independent error (combines in quadrature)
//   syst - shared systematic error, treated as fully correlated with every
//          other systematic (adds linearly, which is the conservative case)
//
// Partial derivatives are numeric (central difference), so any formula the
// parser accepts can be propagated without hand-derived algebra.

import { parse, evaluate, variablesOf } from './expr.js';

const DEFAULT_STEP = 1e-6;

function derivative(ast, values, name, value, scale = 0) {
  // Relative step, so quantities of any size (1e-9 or 1e9) are probed on their own scale.
  // Only an exact zero needs another scale: use the quantity's error, or 1.
  const h = value !== 0 ? Math.abs(value) * DEFAULT_STEP : (scale > 0 ? scale : 1) * DEFAULT_STEP;
  const up = { ...values, [name]: value + h };
  const down = { ...values, [name]: value - h };
  const fUp = evaluate(ast, up);
  const fDown = evaluate(ast, down);
  const d = (fUp - fDown) / (2 * h);
  if (!Number.isFinite(d)) {
    throw new Error(`The sensitivity of the formula to "${name}" is not a finite number here.`);
  }
  return d;
}

/**
 * Propagate uncertainty through a formula.
 * @param {string} formula
 * @param {Record<string, {value:number, stat?:number, syst?:number}>} quantities
 */
export function propagate(formula, quantities) {
  const ast = parse(formula);
  const names = [...variablesOf(ast)];
  if (names.length === 0) throw new Error('The formula has no quantities in it, so there is nothing to propagate.');

  const values = {};
  for (const name of names) {
    const q = quantities[name];
    if (!q) throw new Error(`"${name}" is in the formula but has no value.`);
    const v = Number(q.value);
    if (!Number.isFinite(v)) throw new Error(`"${name}" needs a number.`);
    values[name] = v;
  }

  const value = evaluate(ast, values);
  if (!Number.isFinite(value)) throw new Error('That formula does not give a finite number with these values.');

  const terms = names.map((name) => {
    const q = quantities[name];
    const stat = Math.abs(Number(q.stat) || 0);
    const syst = Math.abs(Number(q.syst) || 0);
    const d = derivative(ast, values, name, values[name], stat || syst);
    return {
      name,
      value: values[name],
      stat,
      syst,
      sensitivity: d,
      statContribution: Math.abs(d) * stat,
      systContribution: Math.abs(d) * syst,
    };
  });

  const statSquares = terms.reduce((sum, t) => sum + t.statContribution ** 2, 0);
  const systLinear = terms.reduce((sum, t) => sum + t.systContribution, 0);
  const stat = Math.sqrt(statSquares);
  const syst = systLinear;
  const total = Math.sqrt(stat ** 2 + syst ** 2);

  for (const t of terms) {
    t.statShare = statSquares > 0 ? (t.statContribution ** 2) / statSquares : 0;
    t.systShare = systLinear > 0 ? t.systContribution / systLinear : 0;
    t.share = total > 0 ? (t.statContribution ** 2 + t.systContribution ** 2) / (total ** 2) : 0;
  }
  terms.sort((a, b) => b.share - a.share);

  return {
    formula: String(formula).trim(),
    value,
    stat,
    syst,
    total,
    relative: value !== 0 ? total / Math.abs(value) : null,
    terms,
  };
}

/**
 * Decimal place (power of ten) of the last kept digit of an uncertainty.
 * Rule: keep 2 significant digits when the uncertainty starts with 1 or 2,
 * otherwise 1. The digit count is chosen from the unrounded number, and the
 * place is re-read after rounding, so 0.0996 becomes 0.1 (place -1), not 0.10.
 */
function uncertaintyPlace(u) {
  const abs = snap(Math.abs(u));
  const exponent = Math.floor(Math.log10(abs));
  const leading = snap(abs / 10 ** exponent);
  const digits = leading < 3 ? 2 : 1;
  const place = exponent - digits + 1;
  const rounded = roundTo(abs, place);
  const newExponent = Math.floor(Math.log10(rounded));
  return newExponent - digits + 1;
}

/** Drop float noise (0.29999999997951954 -> 0.3) before the digits are counted. */
function snap(x) {
  return Number(Number(x).toPrecision(10));
}

function roundTo(x, place) {
  const f = 10 ** place;
  // toPrecision(12) removes binary noise such as 29.499999999999996 before rounding
  return Math.round(Number((x / f).toPrecision(12))) * f;
}

/** Decimal places after the point implied by the rounded uncertainty (never negative). */
export function uncertaintyDecimals(u) {
  const abs = snap(Math.abs(u));
  if (!Number.isFinite(abs) || abs === 0) return null;
  return Math.max(0, -uncertaintyPlace(abs));
}

function fixed(x, decimals) {
  return Number(x).toFixed(decimals);
}

/**
 * Round value and uncertainty the way a lab report expects:
 * the uncertainty keeps 2 significant digits when it starts with 1 or 2, else 1,
 * and the value is rounded to the same decimal place. Very small or very large
 * results (below 1e-5 or from 1e7 up) use (a ± b)eN.
 */
export function formatMeasurement(value, uncertainty) {
  const abs = snap(Math.abs(uncertainty));
  if (!Number.isFinite(abs) || abs === 0) {
    return { value: fixed(value, 3), uncertainty: '0', text: `${fixed(value, 3)} ± 0` };
  }
  const place = uncertaintyPlace(abs);
  const mag = value !== 0 ? Math.floor(Math.log10(Math.abs(value))) : Math.floor(Math.log10(abs));
  if (mag < -5 || mag >= 7) {
    const dec = Math.max(0, mag - place);
    const v = fixed(roundTo(value / 10 ** mag, place - mag), dec);
    const u = fixed(roundTo(abs / 10 ** mag, place - mag), dec);
    return { value: v, uncertainty: u, exponent: mag, text: `(${v} ± ${u})e${mag}` };
  }
  const decimals = Math.max(0, -place);
  const v = fixed(roundTo(value, place), decimals);
  const u = fixed(roundTo(abs, place), decimals);
  return { value: v, uncertainty: u, text: `${v} ± ${u}` };
}

/** The one-line sentence for a lab report. */
export function reportLine(result, unit = '') {
  const m = formatMeasurement(result.value, result.total);
  const suffix = unit ? ` ${unit}` : '';
  const rel = result.relative === null ? null : result.relative * 100;
  const relText = rel === null ? 'relative uncertainty not defined (the result is 0)'
    : `a relative uncertainty of ${rel < 0.01 ? rel.toExponential(1) : rel.toFixed(rel < 1 ? 2 : 1)}%`;
  return `${result.formula} = ${m.text}${suffix} (${relText}).`;
}
