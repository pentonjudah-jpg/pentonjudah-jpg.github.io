// Two jobs that look at letter shapes: spotting rough letters, and closing up loose pairs like "To" and "AV".
const Quality = (() => {
  const seen = new WeakMap(), median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
  const N = 24, cv = document.createElement('canvas'); cv.width = cv.height = N; const cx = cv.getContext('2d', { willReadFrequently: true });
  function look(g) { // measure one letter
    if (seen.has(g)) return seen.get(g);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, area = 0, around = 0; const outer = [], holes = [];
    for (const c of g.c) {
      let a = 0; for (let i = 0; i < c.length; i += 2) { const j = (i + 2) % c.length; a += c[i] * c[j + 1] - c[j] * c[i + 1]; around += Math.hypot(c[j] - c[i], c[j + 1] - c[i + 1]); x0 = Math.min(x0, c[i]); x1 = Math.max(x1, c[i]); y0 = Math.min(y0, c[i + 1]); y1 = Math.max(y1, c[i + 1]); }
      a /= 2; area -= a; a < 0 ? outer.push(-a) : holes.push(a);
    }
    const w = x1 - x0, h = y1 - y0, pen = 2 * area / Math.max(1, around), z = 19 / Math.max(w, h, 60);
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, N, N); cx.setTransform(z, 0, 0, -z, N / 2 - (x0 + x1) / 2 * z, N / 2 + (y0 + y1) / 2 * z);
    const p = new Path2D(Reader.path(g)); cx.lineWidth = 1.6 / z; cx.lineJoin = 'round'; cx.fill(p); cx.stroke(p);
    const d = cx.getImageData(0, 0, N, N).data, pic = new Float32Array(N * N); for (let i = 0; i < pic.length; i++) pic[i] = d[i * 4 + 3] / 255;
    const big = Math.max(...outer, 1), r = { w, h, y0, y1, pen, pic, pieces: outer.filter(a => a > big * .03).length, loops: holes.filter(a => a > pen * pen * .3).length };
    seen.set(g, r); return r;
  }
  function apart(a, b) { // 0 = same shape, 1 = nothing in common; tries small shifts
    let best = 1;
    for (let sy = -2; sy <= 2; sy++) for (let sx = -2; sx <= 2; sx++) {
      let diff = 0, sum = 0;
      for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) { const p = a.pic[y * N + x], q = b.pic[(y + sy) * N + x + sx]; diff += Math.abs(p - q); sum += p + q; }
      best = Math.min(best, diff / Math.max(1, sum));
    }
    return best;
  }
  // Compare each letter with your other versions of it. Returns a Map of "a1" -> reason.
  function rough(glyphs) {
    const out = new Map(), all = Object.values(glyphs).flat().filter(Boolean).map(look); if (!all.length) return out;
    const pen = median(all.map(l => l.pen)), big = all.filter(l => l.h > 250), tall = median((big.length ? big : all).map(l => l.h));
    for (const ch in glyphs) {
      const trio = [0, 1, 2].map(v => glyphs[ch][v] ? { v, g: glyphs[ch][v], l: look(glyphs[ch][v]) } : { v });
      const have = trio.filter(t => t.g), parts = 1 + (Reader.EXTRA[ch]?.[0] || 0), want = Reader.LOOPS[ch]?.[0] || 0, size = Reader.SITS[ch][1] - Reader.SITS[ch][0];
      const d = {}; have.forEach((a, i) => have.slice(i + 1).forEach(b => d[a.v + '' + b.v] = apart(a.l, b.l)));
      const between = (a, b) => d[Math.min(a, b) + '' + Math.max(a, b)];
      for (const t of trio) {
        const flag = why => { if (!out.has(ch + t.v)) out.set(ch + t.v, why); };
        if (!t.g) { if (have.length) flag('Missing'); continue; }
        if (t.g.ok) continue; // you said it's fine, or drew it yourself
        const others = have.filter(o => o !== t), l = t.l;
        if (l.pieces > parts && (!others.length || others.some(o => o.l.pieces <= parts))) flag('Broken up');
        if (l.pieces < parts && others.some(o => o.l.pieces >= parts)) flag('A piece is missing');
        if (l.loops < want) flag('A loop is open or filled in');
        if (size > 250 && (l.h < tall * .4 || l.h > tall * 2.6)) flag('Wrong size');
        if (size > 250 && others.length) { const m = median(others.map(o => o.l.h)); if (l.h < m * .68 || l.h > m * 1.5) flag('Much bigger or smaller than your others'); }
        if (size > 250 && (l.pen < pen * .5 || l.pen > pen * 1.9)) flag('Ink too thin or too thick');
        if (size > 250 && others.length === 2) { const [a, b] = others.map(o => between(t.v, o.v)), c = between(others[0].v, others[1].v); if ((Math.min(a, b) > .3 && c < Math.min(a, b) * .8) || (Math.min(a, b, c) > .34)) flag('Doesn\'t match your others'); }
      }
    }
    return out;
  }

  // ---- Spacing ----
  const BAND = 40, LOW = -320, BANDS = 32, sides = new WeakMap();
  function side(g) { // empty room at the left and right of a letter, at each height
    if (sides.has(g)) return sides.get(g);
    const l = Array(BANDS).fill(Infinity), r = Array(BANDS).fill(Infinity);
    for (const c of g.c) for (let i = 0; i < c.length; i += 2) { const b = Math.floor((c[i + 1] - LOW) / BAND); for (let k = Math.max(0, b - 1); k <= Math.min(BANDS - 1, b + 1); k++) { l[k] = Math.min(l[k], c[i]); r[k] = Math.min(r[k], g.w - c[i]); } }
    const s = { l, r, w: g.w }; sides.set(g, s); return s;
  }
  const NORMAL = 64; // gap between two straight-sided letters
  function kern(a, b) { // how far to pull b toward a, in font units (0 or negative)
    const p = side(a), q = side(b); let gap = Infinity;
    for (let k = 0; k < BANDS; k++) gap = Math.min(gap, p.r[k] + q.l[k]);
    const pull = gap === Infinity ? 45 : (gap - NORMAL) * .85;
    return pull < 10 ? 0 : -Math.round(Math.min(pull, Math.min(p.w, q.w) * .4));
  }
  return { rough, kern, look, apart };
})();
