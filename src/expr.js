// Small arithmetic parser for lab formulas. Pure, no DOM.
// Supports + - * / ^, parentheses, unary minus, the functions in FUNCS,
// the constants pi and e, and variables looked up in a plain object.

const FUNCS = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: Math.asin, acos: Math.acos, atan: Math.atan,
  exp: Math.exp, ln: Math.log, log: (x) => Math.log10(x), log10: (x) => Math.log10(x),
  sqrt: Math.sqrt, abs: Math.abs, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
};

const CONSTS = { pi: Math.PI, e: Math.E };

const NAME = /[A-Za-z_][A-Za-z0-9_]*/y;
const NUM = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;

function tokenize(input) {
  const tokens = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === ' ' || ch === '\t' || ch === '\n') { i += 1; continue; }
    if (/[0-9.]/.test(ch)) {
      NUM.lastIndex = i;
      const m = NUM.exec(input);
      if (!m) throw new Error(`I can't read the number starting at "${input.slice(i, i + 8)}".`);
      tokens.push({ type: 'num', value: Number(m[0]) });
      i = NUM.lastIndex;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      NAME.lastIndex = i;
      const m = NAME.exec(input);
      tokens.push({ type: 'name', value: m[0] });
      i = NAME.lastIndex;
      continue;
    }
    if ('+-*/^(),'.includes(ch)) { tokens.push({ type: ch }); i += 1; continue; }
    if (ch === '×' || ch === '·') { tokens.push({ type: '*' }); i += 1; continue; }
    if (ch === '÷') { tokens.push({ type: '/' }); i += 1; continue; }
    throw new Error(`I don't know what to do with "${ch}".`);
  }
  return tokens;
}

export function parse(input) {
  const src = String(input ?? '').trim();
  if (!src) throw new Error('Type a formula first, for example m / V.');
  const tokens = tokenize(src);
  let pos = 0;

  const peek = () => tokens[pos];
  const eat = (type) => {
    const t = tokens[pos];
    if (!t || t.type !== type) return null;
    pos += 1;
    return t;
  };
  const expect = (type, what) => {
    const t = eat(type);
    if (!t) throw new Error(`Expected ${what} but the formula ended or changed direction.`);
    return t;
  };

  function parseExpr() {
    let node = parseTerm();
    for (;;) {
      if (eat('+')) node = { op: '+', left: node, right: parseTerm() };
      else if (eat('-')) node = { op: '-', left: node, right: parseTerm() };
      else return node;
    }
  }

  function parseTerm() {
    let node = parseUnary();
    for (;;) {
      if (eat('*')) node = { op: '*', left: node, right: parseUnary() };
      else if (eat('/')) node = { op: '/', left: node, right: parseUnary() };
      else if (peek() && (peek().type === 'name' || peek().type === '(')) {
        // implicit multiplication: 2 pi, 3 sin(x), 2 (x + 1), 2 m
        node = { op: '*', left: node, right: parseUnary() };
      } else return node;
    }
  }

  function parseUnary() {
    if (eat('-')) return { op: 'neg', arg: parseUnary() };
    if (eat('+')) return parseUnary();
    return parsePower();
  }

  function parsePower() {
    const base = parsePrimary();
    if (eat('^')) {
      // right associative, and the exponent may carry its own unary minus
      return { op: '^', left: base, right: parseUnary() };
    }
    return base;
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new Error('The formula stops early. Check for a missing number or variable.');
    if (t.type === 'num') { pos += 1; return { op: 'num', value: t.value }; }
    if (t.type === '(') {
      pos += 1;
      const node = parseExpr();
      expect(')', 'a closing bracket');
      return node;
    }
    if (t.type === 'name') {
      pos += 1;
      const name = t.value;
      if (eat('(')) {
        const fn = FUNCS[name];
        if (!fn) throw new Error(`I don't know the function "${name}(".`);
        const arg = parseExpr();
        expect(')', `a closing bracket after ${name}(`);
        return { op: 'call', name, arg };
      }
      if (name in CONSTS) return { op: 'num', value: CONSTS[name] };
      return { op: 'var', name };
    }
    throw new Error(`Unexpected "${t.type}" in the formula.`);
  }

  const ast = parseExpr();
  if (pos < tokens.length) throw new Error('There is extra text after the formula. Check the brackets.');
  return ast;
}

export function evaluate(ast, values = {}) {
  switch (ast.op) {
    case 'num': return ast.value;
    case 'var': {
      if (!(ast.name in values)) throw new Error(`"${ast.name}" is not one of your quantities yet.`);
      const v = Number(values[ast.name]);
      if (!Number.isFinite(v)) throw new Error(`"${ast.name}" does not have a number yet.`);
      return v;
    }
    case 'neg': return -evaluate(ast.arg, values);
    case 'call': return FUNCS[ast.name](evaluate(ast.arg, values));
    case '+': return evaluate(ast.left, values) + evaluate(ast.right, values);
    case '-': return evaluate(ast.left, values) - evaluate(ast.right, values);
    case '*': return evaluate(ast.left, values) * evaluate(ast.right, values);
    case '/': {
      const d = evaluate(ast.right, values);
      if (d === 0) throw new Error('Division by zero: the bottom of that fraction is 0.');
      return evaluate(ast.left, values) / d;
    }
    case '^': return Math.pow(evaluate(ast.left, values), evaluate(ast.right, values));
    default: throw new Error('Unknown part of the formula.');
  }
}

export function variablesOf(ast, out = new Set()) {
  if (!ast) return out;
  if (ast.op === 'var') out.add(ast.name);
  if (ast.left) variablesOf(ast.left, out);
  if (ast.right) variablesOf(ast.right, out);
  if (ast.arg) variablesOf(ast.arg, out);
  return out;
}

export { FUNCS, CONSTS };
