import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, evaluate, variablesOf } from '../src/expr.js';

const run = (src, values = {}) => evaluate(parse(src), values);

test('arithmetic and precedence', () => {
  assert.equal(run('1 + 2 * 3'), 7);
  assert.equal(run('(1 + 2) * 3'), 9);
  assert.equal(run('2 ^ 3 ^ 2'), 512, 'power is right associative');
  assert.equal(run('-2 ^ 2'), -4, 'unary minus binds looser than power');
  assert.equal(run('10 / 4'), 2.5);
});

test('variables, constants and functions', () => {
  assert.equal(run('m / V', { m: 12, V: 4 }), 3);
  assert.ok(Math.abs(run('pi') - Math.PI) < 1e-12);
  assert.ok(Math.abs(run('sin(pi / 2)') - 1) < 1e-12);
  assert.ok(Math.abs(run('sqrt(x^2 + y^2)', { x: 3, y: 4 }) - 5) < 1e-12);
  assert.ok(Math.abs(run('2 pi') - 2 * Math.PI) < 1e-12, 'implicit multiplication');
});

test('variablesOf finds every quantity once', () => {
  const names = variablesOf(parse('m / (V * (T + m))'));
  assert.deepEqual([...names].sort(), ['T', 'V', 'm']);
});

test('bad input is refused with a readable message', () => {
  assert.throws(() => run(''), /Type a formula/);
  assert.throws(() => run('2 +'), /stops early/);
  assert.throws(() => run('(1 + 2'), /closing bracket/);
  assert.throws(() => run('1 / 0'), /Division by zero/);
  assert.throws(() => run('x', {}), /not one of your quantities/);
  assert.throws(() => run('nope(2)'), /don't know the function/);
  assert.throws(() => run('2 $ 3'), /don't know what to do/);
});
