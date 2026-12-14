/** A small calculator: + - × ÷ ^ ² ! % brackets, √, sin cos tan and their inverses, log, ln, π, e, Ans. No eval. */
export function calculate(input: string, { degrees = true, ans = 0 } = {}): number | null {
  const tokens = input.replace(/\s+/g, '').match(/\d+\.?\d*|\.\d+|Ans|asin|acos|atan|sin|cos|tan|log|ln|[-+×÷^()√π²!%e]/g) ?? [];
  if (tokens.join('') !== input.replace(/\s+/g, '')) return null;
  let at = 0;
  const peek = () => tokens[at];
  const unit = degrees ? Math.PI / 180 : 1;
  const FN: Record<string, (x: number) => number> = { '√': Math.sqrt, sin: x => Math.sin(x * unit), cos: x => Math.cos(x * unit), tan: x => Math.tan(x * unit), asin: x => Math.asin(x) / unit, acos: x => Math.acos(x) / unit, atan: x => Math.atan(x) / unit, log: Math.log10, ln: Math.log };

  const factorial = (n: number): number => {
    if (!Number.isInteger(n) || n < 0 || n > 170) return NaN;
    let f = 1;
    for (let i = 2; i <= n; i++) f *= i;
    return f;
  };
  const sum = (): number => {
    let v = product();
    while (peek() === '+' || peek() === '-') v = tokens[at++] === '+' ? v + product() : v - product();
    return v;
  };
  const product = (): number => {
    let v = signed();
    for (;;) {
      if (peek() === '×') { at++; v *= signed(); }
      else if (peek() === '÷') { at++; v /= signed(); }
      else if (peek() !== undefined && /^(\d|\.|\(|π|e|A|√|sin|cos|tan|asin|acos|atan|log|ln)/.test(peek())) v *= signed(); // 2π, 3(4)
      else return v;
    }
  };
  const signed = (): number => (peek() === '-' ? (at++, -signed()) : power());
  const power = (): number => {
    let v = atom();
    for (;;) {
      if (peek() === '²') { at++; v *= v; }
      else if (peek() === '%') { at++; v /= 100; }
      else if (peek() === '!') { at++; v = factorial(v); }
      else break;
    }
    return peek() === '^' ? (at++, v ** signed()) : v;
  };
  const atom = (): number => {
    const t = tokens[at++];
    if (t === 'π') return Math.PI;
    if (t === 'e') return Math.E;
    if (t === 'Ans') return ans;
    if (t === '(') { const v = sum(); if (peek() === ')') at++; return v; }
    if (t && FN[t]) return FN[t](atom());
    return t && /^[\d.]/.test(t) ? Number(t) : NaN;
  };
  const value = sum();
  // tiny leftovers such as sin(180) = 1.2e-16 are zero
  return at === tokens.length && Number.isFinite(value) ? (Math.abs(value) < 1e-12 ? 0 : Number(value.toPrecision(12))) : null;
}
