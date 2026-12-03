# Wiggleroom

Uncertainty propagation for lab reports, in one page. Type the formula from your data table, give each quantity its random and systematic error, and get the result rounded the way a lab report expects it, plus a breakdown of which quantity is driving the error. No install, no account, no network calls.

**Open:** https://lumiocraft.github.io/wiggleroom/

![Wiggleroom with the density example](docs/result.png)

| Where the uncertainty comes from | When a value is missing |
|---|---|
| ![Pendulum example with contribution bars](docs/contributions.png) | ![Readable error for a missing value](docs/error.png) |

The screenshots are real captures of this build in headless Chrome, taken with a small script that loads each example and reads back what the page computed. The phone shot is the same page at 390 px wide.

![Wiggleroom on a phone](docs/mobile.png)

## Start here

1. Open https://lumiocraft.github.io/wiggleroom/ in any browser. Nothing to install, no account, no network calls.
2. Type the formula from your data table, for example `m / V`.
3. Give each quantity its value and its random and systematic errors. The result line is written the way a lab report wants it, and the contribution bars show which measurement drives the error.

One button copies the result line. Nothing leaves the page.

## What it does

- **Any formula the parser understands:** `+ - * / ^`, brackets, unary minus, `sin cos tan asin acos atan sinh cosh tanh exp ln log log10 sqrt abs`, the constants `pi` and `e`, and implicit multiplication (`2 pi`, `2 (x + 1)`, `2 m`). Implicit multiplication has the same precedence as `*` and `/`, so `1/2x` is read as `(1/2)*x`.
- **Two kinds of error:** a random error per quantity, which combines in quadrature, and a systematic error, which is treated as shared between quantities and therefore adds straight up. That is the conservative case, and it is what a first-year lab report wants.
- **The result line, written out:** `m / V = 9.04 ± 0.09 g/cm³ (a relative uncertainty of 1.0%).` One button copies it.
- **The contribution of every quantity:** each term's share of the total variance, the sensitivity `∂f/∂x` at your values, and its random and systematic parts, so you can say in your report which measurement to improve first.
- **Rounding that matches the convention:** the uncertainty keeps two significant digits when its first digit is 1 or 2, otherwise one, and the value is rounded to the same decimal place. The digit count is read from the unrounded uncertainty and the place is re-read after rounding, so `9.04 ± 0.0996` prints as `9.0 ± 0.1`. Accepted edge: an uncertainty from 2.95 up to 3 still counts as starting with 2, so `2.97` prints as `3.0`. `1234.567 ± 12` prints as `1235 ± 12`, `0.001234 ± 0.00012` as `0.00123 ± 0.00012`. Results below 1e-5 or from 1e7 up use `(a ± b)eN`, for example `(1.50 ± 0.03)e-7`.
- **Readable refusals:** a missing value, a letter that is not in your table, a division by zero or a bracket left open each get a plain sentence instead of a blank screen.

## How it works

`src/expr.js` is a small tokeniser and recursive-descent parser that turns a formula into a tree. `src/propagate.js` walks that tree for each quantity with a central-difference derivative, so no hand-derived algebra is needed for new formulas, then combines the terms: `σ_stat = √Σ(∂f/∂x · σ_x)²` and `σ_syst = Σ|∂f/∂x · s_x|`, with `σ_total = √(σ_stat² + σ_syst²)`. Both files are pure functions with no DOM, so they are testable on their own.

## Limits, honestly

- Random errors are assumed independent and systematic errors fully correlated. There is no covariance term and no way to declare that two quantities share only part of a systematic error.
- Derivatives are numeric (relative step of 1e-6 of each value), so a formula with a kink or a zero in the denominator can give a poor sensitivity. The page says so instead of printing a silent wrong number.
- Units are a label, not a check. The page does not verify that your unit matches the formula.
- Significant figures are applied once, at the end. Intermediate rounding is not tracked.
- Nothing is saved between visits: no history, no files, no account.

## Run locally

```bash
git clone https://github.com/lumiocraft/wiggleroom
cd wiggleroom
python3 -m http.server 8000
# open http://localhost:8000
```

The offline zip from the latest release opens straight from a file, with no server: the page loads `app.bundle.js`, a single classic script generated from the modules in `src/` by `node tools/bundle.mjs`. CI regenerates it and fails if it differs, so it cannot drift from the source.

## Tests

```bash
npm test
```

20 tests: precedence and right-associative powers, implicit multiplication, the constants, every function, readable errors for bad input, product and quotient propagation, a power, a trigonometric formula, systematic errors adding linearly while random ones add in quadrature, a single-quantity formula, the significant-figure rounding rule (including rounding that changes the exponent), scientific notation, tiny values near 1e-9, an LC resonance case, and the report line. CI runs them on Node 20, 22 and 24, checks that the bundle matches the modules, and checks that every file the page loads exists.

## Colours

The palette is picked by what each colour has to say, not by a house style: paper and ink for the page itself, oxide red for uncertainty (the error bar, the contribution bars, the error message), leaf green for the measured result, and a deep gold reserved for systematic error. Solid fills only, no gradients, no glow, no blur. Native controls follow the light theme through `color-scheme` and `accent-color`.

## Licence

MIT.

---

Made by Lumiocraft - https://github.com/lumiocraft
