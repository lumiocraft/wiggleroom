import test from 'node:test';
import assert from 'node:assert/strict';
import { propagate, formatMeasurement, reportLine, uncertaintyDecimals } from '../src/propagate.js';

const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} should be near ${b}`);

test('product: independent errors add in quadrature', () => {
  const r = propagate('x * y', { x: { value: 2, stat: 0.1 }, y: { value: 3, stat: 0.2 } });
  close(r.value, 6);
  close(r.stat, Math.hypot(3 * 0.1, 2 * 0.2));
  close(r.total, 0.5);
});

test('quotient: density from mass and volume', () => {
  const r = propagate('m / V', { m: { value: 45.2, stat: 0.1 }, V: { value: 5.0, stat: 0.05 } });
  close(r.value, 9.04, 1e-9);
  close(r.stat, Math.hypot(0.1 / 5.0, (45.2 * 0.05) / 25));
  // d(rho)/dV = -m/V^2 = -1.81, so the volume term (0.090) outweighs the mass term (0.020).
  assert.equal(r.terms[0].name, 'V', 'the dominant term is listed first');
});

test('power: x^2 gives 2x dx', () => {
  const r = propagate('x^2', { x: { value: 3, stat: 0.05 } });
  close(r.value, 9);
  close(r.stat, 2 * 3 * 0.05, 1e-5);
});

test('systematic errors add linearly, statistical ones in quadrature', () => {
  const r = propagate('a - b', {
    a: { value: 10, stat: 0.1, syst: 0.2 },
    b: { value: 4, stat: 0.1, syst: 0.2 },
  });
  close(r.value, 6);
  close(r.stat, Math.hypot(0.1, 0.1), 1e-5);
  close(r.syst, 0.4, 1e-5, 'shared systematic error does not cancel');
  close(r.total, Math.hypot(r.stat, 0.4), 1e-5);
});

test('a formula with a single quantity has no statistical cancellation', () => {
  const r = propagate('2 * L', { L: { value: 1.5, stat: 0.01 } });
  close(r.value, 3);
  close(r.total, 0.02, 1e-5);
  assert.equal(r.terms.length, 1);
  close(r.terms[0].share, 1);
});

test('trigonometric formula', () => {
  const r = propagate('sin(theta)', { theta: { value: Math.PI / 6, stat: 0.01 } });
  close(r.value, 0.5, 1e-9);
  close(r.total, Math.cos(Math.PI / 6) * 0.01, 1e-6);
});

test('relative uncertainty and the report line', () => {
  const r = propagate('x * y', { x: { value: 2, stat: 0.1 }, y: { value: 3, stat: 0.2 } });
  close(r.relative, 0.5 / 6);
  assert.match(reportLine(r, 'N'), /^x \* y = 6\.0 ± 0\.5 N \(a relative uncertainty of 8\.3%\)\.$/);
});

test('rounding follows the significant figure rule for uncertainties', () => {
  assert.deepEqual(formatMeasurement(6, 0.5), { value: '6.0', uncertainty: '0.5', text: '6.0 ± 0.5' });
  assert.equal(formatMeasurement(1234.567, 12).text, '1235 ± 12');
  assert.equal(formatMeasurement(0.001234, 0.00012).text, '0.00123 ± 0.00012');
  assert.equal(formatMeasurement(9.81, 0.0).text, '9.810 ± 0');
  assert.equal(uncertaintyDecimals(0.5), 1);
  assert.equal(uncertaintyDecimals(0.12), 2);
  assert.equal(uncertaintyDecimals(12), 0);
});

test('bad input is refused with a readable message', () => {
  assert.throws(() => propagate('x + y', { x: { value: 1 } }), /has no value/);
  assert.throws(() => propagate('x', { x: { value: 'abc' } }), /needs a number/);
  assert.throws(() => propagate('2 + 2', {}), /no quantities/);
});

test('tiny values are differentiated on their own scale', () => {
  const r = propagate('1 / x', { x: { value: 1e-7, stat: 1e-9 } });
  close(r.value, 1e7, 1);
  assert.ok(Math.abs(r.total - 1e5) / 1e5 < 1e-3, `total ${r.total} should be near 1e5`);
});

test('LC resonance frequency with nanofarad and millihenry values', () => {
  const r = propagate('1 / (2 pi sqrt(L C))', {
    L: { value: 1e-3, stat: 1e-5 },
    C: { value: 1e-9, stat: 1e-11 },
  });
  assert.ok(Math.abs(r.value - 159154.94) < 1, `value ${r.value}`);
  assert.ok(Math.abs(r.total - 1125.4) < 5, `total ${r.total}`);
});

test('sqrt and ln near zero still propagate', () => {
  const a = propagate('sqrt(x)', { x: { value: 4.7e-9, stat: 1e-10 } });
  close(a.total, 0.5 / Math.sqrt(4.7e-9) * 1e-10, 1e-8);
  const b = propagate('ln(x)', { x: { value: 2e-7, stat: 1e-9 } });
  close(b.total, 1e-9 / 2e-7, 1e-6);
});

test('a zero value uses the error as its probe scale', () => {
  const r = propagate('x^2 + x', { x: { value: 0, stat: 0.01 } });
  close(r.total, 0.01, 1e-6);
});

test('rounding reads the exponent after rounding', () => {
  assert.equal(formatMeasurement(9.04, 0.0996).text, '9.0 ± 0.1');
  assert.equal(formatMeasurement(5.5, 0.96).text, '6 ± 1');
  assert.equal(formatMeasurement(100, 0.295).text, '100.00 ± 0.30');
});

test('scientific notation for very small and very large results', () => {
  assert.equal(formatMeasurement(1.5e-7, 3e-9).text, '(1.50 ± 0.03)e-7');
  assert.equal(formatMeasurement(1.234e9, 5e6).text, '(1.234 ± 0.005)e9');
  assert.equal(formatMeasurement(0.0123, 0.0004).text, '0.0123 ± 0.0004');
});

test('float noise does not change the digit count', () => {
  for (const [typed, shown] of [[0.3, '0.3'], [3, '3'], [30, '30'], [0.03, '0.03'], [300, '300']]) {
    const r = propagate('x', { x: { value: 7.123, stat: typed } });
    const m = formatMeasurement(r.value, r.total);
    assert.equal(m.uncertainty, shown, `typed ${typed} should show ${shown}, got ${m.uncertainty}`);
  }
  const r = propagate('x', { x: { value: 1.5e-7, stat: 3e-9 } });
  assert.equal(formatMeasurement(r.value, r.total).text, '(1.50 ± 0.03)e-7');
});
