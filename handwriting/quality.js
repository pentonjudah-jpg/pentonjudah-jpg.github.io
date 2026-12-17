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
  // ---- Is it recognizable? Each letter is held up against the same letter in 19 other handwritings. ----
  const library = {}, own = new WeakMap();
  function samples(ch) {
    if (library[ch]) return library[ch];
    const a = atob(REFS[ch] || ''), out = [];
    for (let r = 0; r < a.length / 72; r++) { const pic = new Float32Array(N * N); for (let i = 0; i < 72; i++) { const b = a.charCodeAt(r * 72 + i); for (let k = 0; k < 8; k++) pic[i * 8 + k] = b >> (7 - k) & 1; } out.push({ pic }); }
    return library[ch] = out;
  }
  const unlike = (l, ch) => samples(ch).reduce((m, r) => Math.min(m, apart(l, r)), 1);
  const TWINS = ['oO0QaD', 'il1I|/!()t', 'sS5', 'zZ2', 'cC(eG6', 'uUvVyY', 'wWm', 'xXkK', 'pPr', '9gqy', 'bh6', 'nhrM', 'jJ', 'fFtT7', 'B8', 'mM', 'aed', 'YV4', 'AR', 'LlC', 'EF', '$Ss', 'Zz'];
  const twins = (a, b) => a.toLowerCase() === b.toLowerCase() || TWINS.some(t => t.includes(a) && t.includes(b));
  function strange(g, ch) { // true only when it really can't be read as this letter
    let r = own.get(g); if (r && r.ch === ch) return r.bad;
    const l = look(g), d = unlike(l, ch); let bad = d > .44;
    if (!bad && d > .31) for (const o in Reader.SITS) if (!twins(o, ch) && Reader.SITS[o][1] - Reader.SITS[o][0] > 250 && unlike(l, o) < d - .13) { bad = true; break; } // clearly reads as something else
    own.set(g, { ch, bad }); return bad;
  }
  // Returns a Map of "a1" -> reason, for unrecognizable letters only. Gaps, wobbles and size are nobody's business.
  function rough(glyphs) {
    const out = new Map();
    for (const ch in glyphs) {
      if (!Reader.SITS[ch] || Reader.SITS[ch][1] - Reader.SITS[ch][0] <= 250) continue;
      glyphs[ch].forEach((g, v) => {
        if (!g || g.ok || !strange(g, ch)) return;
        const kin = glyphs[ch].filter(o => o && o !== g); // all three alike: that's just how you write it
        if (kin.length === 2 && kin.every(o => apart(look(g), look(o)) < .2)) return;
        out.set(ch + v, `Doesn't look like ${/[A-Za-z]/.test(ch) ? (/[aefhilmnorsxAEFHILMNORSX]/.test(ch) ? 'an ' : 'a ') : ''}${ch}`);
      });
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
  // Smallest space between two letters set side by side, over the heights that pass `ok`.
  function room(a, b, ok) { const p = side(a), q = side(b); let gap = 1e4; for (let k = 0; k < BANDS; k++) if (ok(LOW + k * BAND, LOW + (k + 1) * BAND)) gap = Math.min(gap, p.r[k] + q.l[k]); return gap; }
  return { rough, kern, look, apart, room, strange };
})();
