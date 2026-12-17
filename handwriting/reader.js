// Reads a photo of handwritten letters and turns each letter into smooth outlines.
// Everything runs in the browser; photos are never uploaded.
const Reader = (() => {
  // ---- The sheets. Letters come in sets of three, each with its own corner squares ----
  // All sizes are in points. A set is SET.w by SET.h and is read on its own.
  const PAGE = { w: 612, h: 792 };
  const SET = { w: 262, h: 243 };
  const MARKS = [[13, 13], [249, 13], [249, 230], [13, 230]], MARK = 22; // clockwise from top left
  const BITS = { x: 36, y: 8, s: 10, n: 10 };
  const CELL = { w: 64, h: 57, x: 62, y: 31, gap: 5 }, SAMPLE = { x: 6, w: 50 };
  const BASE = 40, XH = 19, CAP = 33, UNITS = 700 / CAP; // font units per point
  const SHEETS = [
    { id: 'lower', name: 'Lowercase', chars: 'abcdefghijklmnopqrstuvwxyz' },
    { id: 'upper', name: 'Capitals', chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
    { id: 'other', name: 'Numbers and punctuation', chars: '0123456789.,!?\'"()-:;&/$%+=' },
  ];
  const SETS = SHEETS.flatMap((s, g) => s.chars.match(/.{1,3}/g).map(chars => ({ group: g, chars })));
  const cellBox = (row, v) => ({ x: CELL.x + v * CELL.w, y: CELL.y + row * (CELL.h + CELL.gap) });
  // The black squares above a set: which set it is, and whether the sheet is for cursive.
  const code = (id, cursive) => [1, 0, ...[16, 8, 4, 2, 1].map(b => id & b ? 1 : 0), ...[4, 2, 1].map(b => ((id * 3 + 5) % 8 ^ (cursive ? 6 : 0)) & b ? 1 : 0)];

  // Where each character normally sits: [bottom, top] in font units.
  const SITS = {};
  const sits = (chars, b, t) => { for (const c of chars) SITS[c] = [b, t]; };
  sits('acemnorsuvwxz', 0, 400); sits('bdfhkl', 0, 700); sits('t', 0, 560); sits('i', 0, 580); sits('j', -220, 580); sits('gpqy', -230, 400);
  sits(SHEETS[1].chars + '!?&/$%', 0, 700); sits('0123456789', 0, 650); sits('.', 0, 70); sits(',', -90, 70); sits('\'"', 480, 690);
  sits('()', -100, 720); sits('-', 200, 250); sits(':', 0, 330); sits(';', -90, 330); sits('+', 100, 420); sits('=', 140, 330); sits('Q', -60, 700);

  let script = false; // reading cursive? Those sheets have smaller guides, to leave room for loops above and below.
  const geo = () => script ? { base: 35, xh: 15, units: 400 / 15 } : { base: BASE, xh: XH, units: UNITS };
  const DIPS = { f: -230, z: -230 }, sitsAt = ch => script && ch in DIPS ? [DIPS[ch], SITS[ch][1]] : SITS[ch];
  const CLOSED = 'adegoqOQD09', loopsFor = ch => script && /[a-zA-Z]/.test(ch) && !CLOSED.includes(ch) ? [0] : LOOPS[ch] || [0];

  // ---- Photo to even-lit greyscale, 0 = black ink, 1 = paper ----
  function normalize(canvas, redOnly) { // the red guide line vanishes when only red light is read
    const W = canvas.width, H = canvas.height;
    const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const g = new Float32Array(W * H);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = redOnly ? d[j] : d[j] * .3 + d[j + 1] * .59 + d[j + 2] * .11;
    const B = Math.max(6, Math.round(Math.max(W, H) / 190)), bw = Math.ceil(W / B), bh = Math.ceil(H / B);
    let m = new Float32Array(bw * bh);
    const buf = [];
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      buf.length = 0;
      for (let v = y * B; v < Math.min(H, y * B + B); v += 2) for (let u = x * B; u < Math.min(W, x * B + B); u += 2) buf.push(g[v * W + u]);
      buf.sort((a, b) => a - b);
      m[y * bw + x] = buf[Math.floor(buf.length * .8)];
    }
    const pass = (src, r, dx, dy, f) => {
      const out = new Float32Array(src.length);
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        let max = 0, sum = 0, n = 0;
        for (let k = -r; k <= r; k++) {
          const u = x + k * dx, v = y + k * dy;
          if (u < 0 || v < 0 || u >= bw || v >= bh) continue;
          const q = src[v * bw + u]; if (q > max) max = q; sum += q; n++;
        }
        out[y * bw + x] = f ? max : sum / n;
      }
      return out;
    };
    m = pass(pass(m, 4, 1, 0, true), 4, 0, 1, true);
    m = pass(pass(m, 4, 1, 0, false), 4, 0, 1, false);
    for (let y = 0; y < H; y++) {
      const fy = Math.max(0, Math.min(bh - 1.001, y / B - .5)), y0 = Math.floor(fy), ty = fy - y0, y1 = Math.min(bh - 1, y0 + 1);
      for (let x = 0; x < W; x++) {
        const fx = Math.max(0, Math.min(bw - 1.001, x / B - .5)), x0 = Math.floor(fx), tx = fx - x0, x1 = Math.min(bw - 1, x0 + 1);
        const bg = (m[y0 * bw + x0] * (1 - tx) + m[y0 * bw + x1] * tx) * (1 - ty) + (m[y1 * bw + x0] * (1 - tx) + m[y1 * bw + x1] * tx) * ty;
        g[y * W + x] = Math.min(1, g[y * W + x] / Math.max(30, bg));
      }
    }
    return { d: g, W, H };
  }

  // ---- Connected blobs of ink ----
  function blobs(img, t) {
    const { d, W, H } = img, lab = new Int32Array(W * H), par = [0];
    const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      if (d[i] >= t) continue;
      let l = 0;
      const see = j => { const q = lab[j]; if (!q) return; const r = find(q); if (!l) l = r; else if (r !== l) { const a = Math.min(l, r); par[Math.max(l, r)] = a; l = a; } };
      if (x) see(i - 1);
      if (y) { see(i - W); if (x) see(i - W - 1); if (x < W - 1) see(i - W + 1); }
      if (!l) { l = par.length; par.push(l); }
      lab[i] = l;
    }
    const map = new Map();
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      if (!lab[i]) continue;
      const r = lab[i] = find(lab[i]);
      let c = map.get(r);
      if (!c) map.set(r, c = { id: r, n: 0, sx: 0, sy: 0, x0: x, x1: x, y0: y, y1: y });
      c.n++; c.sx += x; c.sy += y;
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y > c.y1) c.y1 = y;
    }
    const list = [...map.values()];
    for (const c of list) { c.cx = c.sx / c.n; c.cy = c.sy / c.n; c.w = c.x1 - c.x0 + 1; c.h = c.y1 - c.y0 + 1; }
    return { lab, list };
  }

  // ---- Perspective ----
  function homography(from, to) { // maps from -> to
    const A = [];
    from.forEach(([x, y], i) => {
      const [u, v] = to[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    });
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
    }
    const h = A.map((r, i) => r[8] / r[i]);
    return (x, y) => { const w = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
  }
  const sample = (img, x, y) => {
    if (x < 0 || y < 0 || x >= img.W - 1 || y >= img.H - 1) return 1;
    const a = Math.floor(x), b = Math.floor(y), s = x - a, t = y - b, i = b * img.W + a, d = img.d;
    return (d[i] * (1 - s) + d[i + 1] * s) * (1 - t) + (d[i + img.W] * (1 - s) + d[i + img.W + 1] * s) * t;
  };
  function warp(img, quad, corners, W, H) {
    const f = homography(corners, quad), out = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = f(x, y); out[y * W + x] = sample(img, p[0], p[1]); }
    return { d: out, W, H };
  }

  // ---- Find every set in view, any way up, mirrored or not ----
  function findSets(img) {
    const big = Math.max(img.W, img.H), { list } = blobs(img, .58);
    const c = list.filter(b => b.n > 6 && b.w < big * .2), hits = [];
    for (const a of c) {
      if (a.w < 14 || a.w / a.h > 1.8 || a.h / a.w > 1.8) continue;
      const fill = a.n / (a.w * a.h); if (fill < .2 || fill > .8) continue;
      for (const b of c) {
        if (b === a || b.x0 <= a.x0 || b.x1 >= a.x1 || b.y0 <= a.y0 || b.y1 >= a.y1) continue;
        const r = b.n / a.n;
        if (r > .12 && r < .75 && b.n / (b.w * b.h) > .5 && Math.hypot(a.cx - b.cx, a.cy - b.cy) < a.w * .17) { hits.push({ x: b.cx, y: b.cy, s: Math.sqrt(a.w * a.h) }); break; }
      }
    }
    const out = new Map(), n = Math.min(hits.length, 24), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const near = (a, b) => { const d = dist(a, b) / ((a.s + b.s) / 2), m = Math.max(a.s, b.s) / Math.min(a.s, b.s); return m < 1.6 && d > 5.5 && d < 20; };
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) { if (!near(hits[a], hits[b])) continue;
      for (let e = b + 1; e < n; e++) { if (!near(hits[a], hits[e]) || !near(hits[b], hits[e])) continue;
        for (let f = e + 1; f < n; f++) {
          if (!near(hits[a], hits[f]) || !near(hits[b], hits[f]) || !near(hits[e], hits[f])) continue;
          const q = [hits[a], hits[b], hits[e], hits[f]], mx = q.reduce((t, p) => t + p.x, 0) / 4, my = q.reduce((t, p) => t + p.y, 0) / 4;
          q.sort((p, r) => Math.atan2(p.y - my, p.x - mx) - Math.atan2(r.y - my, r.x - mx));
          const s = [0, 1, 2, 3].map(i => dist(q[i], q[(i + 1) % 4]));
          if (Math.max(s[0], s[2]) > 1.6 * Math.min(s[0], s[2]) || Math.max(s[1], s[3]) > 1.6 * Math.min(s[1], s[3])) continue;
          const hit = identify(img, q.map(p => [p.x, p.y]));
          if (hit) { hit.scale = (s[0] + s[1] + s[2] + s[3]) / (2 * (236 + 217)); if (!out.has(hit.set) || out.get(hit.set).fit < hit.fit) out.set(hit.set, hit); }
        } } }
    return [...out.values()].sort((a, b) => b.scale - a.scale);
  }
  // Are the black boxes really where these four corners say? Corners borrowed from a neighbouring set fail this.
  function boxFit(img, f, rows) {
    const gaps = [], at = (x, y) => sample(img, ...f(x, y));
    for (let r = 0; r < rows; r++) for (let v = 0; v < 3; v++) {
      const { x, y } = cellBox(r, v), { w, h } = CELL;
      for (const k of [.15, .5, .85]) {
        for (const [ex, dx] of [[x, 6], [x + w, -6]]) gaps.push(at(ex + dx, y + h * k) - Math.min(at(ex, y + h * k), at(ex - 1, y + h * k), at(ex + 1, y + h * k)));
        for (const [ey, dy] of [[y, 5], [y + h, -5]]) gaps.push(at(x + w * k, ey + dy) - Math.min(at(x + w * k, ey), at(x + w * k, ey - 1), at(x + w * k, ey + 1)));
      }
    }
    gaps.sort((a, b) => a - b); return gaps[Math.floor(gaps.length * .2)]; // four in five edges must show clearly
  }
  // The row of black squares at the top says which set this is, and which way up.
  function identify(img, quad) {
    for (const base of [quad, [...quad].reverse()]) for (let r = 0; r < 4; r++) {
      const q = base.map((_, i) => base[(i + r) % 4]), f = homography(MARKS, q), v = [];
      for (let i = 0; i < BITS.n; i++) {
        let s = 0; for (const a of [-2, 0, 2]) for (const b of [-2, 0, 2]) s += sample(img, ...f(BITS.x + (i + .5) * BITS.s + a, BITS.y + BITS.s / 2 + b));
        v.push(s / 9);
      }
      const lo = Math.min(...v), hi = Math.max(...v); if (hi - lo < .35) continue;
      const bits = v.map(x => x < (lo + hi) / 2 ? 1 : 0), id = bits.slice(2, 7).reduce((t, b) => t * 2 + b, 0);
      if (id < SETS.length) for (const cursive of [false, true]) if (code(id, cursive).every((b, i) => b === bits[i])) { const fit = boxFit(img, f, SETS[id].chars.length); if (fit > .3) return { quad: q, set: id, fit, cursive }; }
    }
    return null;
  }

  // ---- Outline tracing (marching squares), outer edges clockwise ----
  const SEG = { 1: 'TL', 2: 'RT', 4: 'BR', 8: 'LB', 14: 'LT', 13: 'TR', 11: 'RB', 7: 'BL', 3: 'RL', 6: 'BT', 12: 'LR', 9: 'TB', 5: 'TLBR', 10: 'RTLB' };
  function trace(f, W, H, t, step) {
    const next = new Map();
    const key = (e, x, y) => e === 'T' ? 2 * (y * W + x) : e === 'B' ? 2 * ((y + 1) * W + x) : e === 'L' ? 2 * (y * W + x) + 1 : 2 * (y * W + x + 1) + 1;
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
      const i = y * W + x, c = (f[i] < t) | (f[i + 1] < t) << 1 | (f[i + W + 1] < t) << 2 | (f[i + W] < t) << 3, s = SEG[c];
      if (s) for (let k = 0; k < s.length; k += 2) next.set(key(s[k], x, y), key(s[k + 1], x, y));
    }
    const pt = k => {
      const i = k >> 1, x = i % W, y = (i - x) / W, j = k & 1 ? i + W : i + 1, s = (t - f[i]) / (f[j] - f[i]);
      return k & 1 ? [x, y + s] : [x + s, y];
    };
    const out = [];
    while (next.size) {
      const start = next.keys().next().value, pts = [];
      let k = start;
      do { pts.push(pt(k)); const n = next.get(k); next.delete(k); k = n; } while (k !== undefined && k !== start);
      let len = 0, area = 0;
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; len += Math.hypot(b[0] - a[0], b[1] - a[1]); area += a[0] * b[1] - b[0] * a[1]; }
      if (Math.abs(area) / 2 < 9) continue;
      const n = Math.max(6, Math.round(len / step)), gap = len / n, res = [];
      let acc = 0, want = 0;
      for (let i = 0; i < pts.length && res.length < n; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        while (want <= acc + l && res.length < n) { const s = l ? (want - acc) / l : 0; res.push([a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]); want += gap; }
        acc += l;
      }
      out.push(res);
    }
    return out;
  }
  function blur(f, W, H) {
    const t = new Float32Array(f.length);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; t[i] = (f[i - (x > 0)] + 2 * f[i] + f[i + (x < W - 1)]) / 4; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; f[i] = (t[y ? i - W : i] + 2 * t[i] + t[y < H - 1 ? i + W : i]) / 4; }
  }
  // ---- Tidying one letter: drop stray dots, then close small breaks with as little ink as possible ----
  // Characters that really are made of separate marks: [how many extra, where they sit].
  const EXTRA = { i: [1, 'above'], j: [1, 'above'], '!': [1, 'below'], '?': [1, 'below'], ':': [1], ';': [1], '=': [1], '"': [1], '%': [2] };
  // Letters with closed loops: [how many, highest and lowest the loop's middle can be, 0 = top].
  const LOOPS = { a: [1, .25, 1], b: [1, .35, 1], d: [1, .35, 1], e: [1, 0, .58], g: [1, 0, .6], o: [1, .2, .8], p: [1, 0, .65], q: [1, 0, .65], A: [1, .1, .8], B: [2, 0, 1], D: [1, .2, .8], O: [1, .2, .8], P: [1, 0, .65], Q: [1, .2, .8], R: [1, 0, .65], 0: [1, .2, .8], 6: [1, .35, 1], 8: [2, 0, 1], 9: [1, 0, .65] };
  const isInk = (lab, W, p) => (x, y) => x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1 && lab[y * W + x] === p.id;
  function strokeWidth(img, lab, parts) {
    let area = 0, edge = 0;
    for (const p of parts) { const on = isInk(lab, img.W, p); for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++) if (on(x, y)) { area++; if (!on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1)) edge++; } }
    return Math.max(2, 2 * area / Math.max(1, edge));
  }
  function edgeOf(img, lab, p) {
    if (p.edge) return p.edge; const on = isInk(lab, img.W, p), out = [];
    for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++) if (on(x, y) && (!on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1))) out.push(x, y);
    return p.edge = out;
  }
  function gapBetween(img, lab, a, b) { // closest distance between two blobs
    const p = edgeOf(img, lab, a), q = edgeOf(img, lab, b); let best = 1e9;
    for (let i = 0; i < p.length; i += 2) for (let k = 0; k < q.length; k += 2) { const d = (p[i] - q[k]) ** 2 + (p[i + 1] - q[k + 1]) ** 2; if (d < best) best = d; }
    return Math.sqrt(best);
  }
  function tidy(img, lab, parts, ch) {
    const s = [...parts].sort((a, b) => b.n - a.n), keep = [s[0]]; let rest = s.slice(1); s.forEach(p => p.extra = false);
    if (!rest.length) return keep;
    const sw = strokeWidth(img, lab, [s[0]]), [count, where] = EXTRA[ch] || [0], size = Math.max(...['w', 'h'].map(k => s[0][k]));
    // The dot on i, j, ! and ?: the mark furthest past the end of the stem, in line with it. Never joined on.
    const m = s[0], tall = Math.max(m.h, sw * 3), past = p => where === 'above' ? m.y0 - (p.y0 + p.y1) / 2 : (p.y0 + p.y1) / 2 - m.y1;
    const dot = where && rest.filter(p => past(p) > 0 && past(p) < tall * .8 && p.n > sw * sw * .35 && p.x1 > m.x0 - tall * .25 && p.x0 < m.x1 + tall * .4).sort((a, b) => past(b) - past(a))[0];
    if (dot) rest = rest.filter(p => p !== dot);
    // Pieces of a broken letter: a real length of stroke nearby, or a scrap that almost touches.
    for (let again = true; again;) {
      again = false;
      for (const p of rest) {
        if (p.n < sw * sw * .5) continue; // a speck
        const gap = Math.min(...keep.map(k => gapBetween(img, lab, k, p))), long = Math.max(p.w, p.h) > sw * 1.8 && p.n > sw * sw * 1.6;
        if (gap <= sw * .7 || (!count && long && gap <= Math.max(sw * 2, size * .22))) { keep.push(p); rest = rest.filter(q => q !== p); again = true; break; }
      }
    }
    if (dot) { dot.extra = true; keep.push(dot); }
    // The second bar of an equals sign, the other dot of a colon, and so on.
    if (!where) for (const p of rest.filter(p => p.n > sw * sw * .2 && p.n > m.n * .15).slice(0, count)) { p.extra = true; keep.push(p); }
    return keep;
  }
  // Distance in pixels from every point to the nearest marked one.
  function distances(on, W, H) {
    const d = new Float32Array(W * H); for (let i = 0; i < d.length; i++) d[i] = on(i) ? 0 : 1e6;
    const see = (i, j, c) => { if (d[j] + c < d[i]) d[i] = d[j] + c; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (x) see(i, i - 1, 1); if (y) { see(i, i - W, 1); if (x) see(i, i - W - 1, 1.4); if (x < W - 1) see(i, i - W + 1, 1.4); } }
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; if (x < W - 1) see(i, i + 1, 1); if (y < H - 1) { see(i, i + W, 1); if (x < W - 1) see(i, i + W + 1, 1.4); if (x) see(i, i + W - 1, 1.4); } }
    return d;
  }
  // Separate patches of points: returns lists of indexes.
  function patches(on, W, H, diagonal) {
    const seen = new Uint8Array(W * H), out = [];
    for (let s = 0; s < seen.length; s++) {
      if (seen[s] || !on(s)) continue;
      const q = [s]; seen[s] = 1;
      for (let k = 0; k < q.length; k++) { const i = q[k], x = i % W, y = (i - x) / W; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if ((!a && !b) || (!diagonal && a && b) || x + a < 0 || y + b < 0 || x + a >= W || y + b >= H) continue; const j = i + b * W + a; if (!seen[j] && on(j)) { seen[j] = 1; q.push(j); } } }
      out.push(q);
    }
    return out;
  }
  function loops(m, W, H, least) { return patches(i => !m[i], W, H, false).filter(q => q.length >= least && !q.includes(0)); }
  // Join broken pieces along the easiest path, which follows any faint pen trace left in the gap.
  function joinPieces(m, raw, W, H, t, sw, pieces) {
    const drawn = [], owner = new Int16Array(W * H).fill(-1); pieces.forEach((p, k) => p.forEach(i => owner[i] = k));
    const joined = new Set([0]), LIMIT = Math.round(sw * 2.2 * 10);
    while (joined.size < pieces.length) {
      const cost = new Int32Array(W * H).fill(1e9), from = new Int32Array(W * H).fill(-1), steps = Array.from({ length: LIMIT + 1 }, () => []); let end = -1;
      for (let i = 0; i < owner.length; i++) if (joined.has(owner[i])) { cost[i] = 0; steps[0].push(i); }
      for (let c = 0; c <= LIMIT && end < 0; c++) for (let k = 0; k < steps[c].length; k++) {
        const i = steps[c][k]; if (cost[i] !== c) continue;
        if (owner[i] >= 0 && !joined.has(owner[i])) { end = i; break; }
        const x = i % W, y = (i - x) / W;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if ((!a && !b) || x + a < 0 || y + b < 0 || x + a >= W || y + b >= H) continue; const j = i + b * W + a, blank = Math.max(0, Math.min(1, (raw[j] - t) / (.97 - t))), n = c + Math.max(1, Math.round((1 + 9 * blank) * (a && b ? 1.4 : 1))); if (n <= LIMIT && n < cost[j]) { cost[j] = n; from[j] = i; steps[n].push(j); } }
      }
      if (end < 0) break;
      joined.add(owner[end]);
      for (let i = end; i >= 0; i = from[i]) drawn.push(i);
    }
    return drawn;
  }
  // Cut one letter (a set of blobs) out of the page, tidy it and trace it, in page pixels.
  function cut(img, lab, parts, t, ch) {
    const sw = strokeWidth(img, lab, parts), P = 5 + Math.ceil(sw);
    const x0 = Math.min(...parts.map(p => p.x0)) - P, y0 = Math.min(...parts.map(p => p.y0)) - P;
    const W = Math.max(...parts.map(p => p.x1)) + P - x0 + 1, H = Math.max(...parts.map(p => p.y1)) + P - y0 + 1;
    const keep = new Uint8Array(W * H), m = new Uint8Array(W * H), f = new Float32Array(W * H).fill(1), raw = new Float32Array(W * H).fill(1), pieces = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = x + x0, v = y + y0; if (u >= 0 && v >= 0 && u < img.W && v < img.H) raw[y * W + x] = img.d[v * img.W + u]; }
    for (const p of parts) {
      const on = isInk(lab, img.W, p), mine = [];
      for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++) if (on(x, y)) { const i = (y - y0) * W + x - x0; mine.push(i); m[i] = 1; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) keep[i + b * W + a] = 1; }
      if (!p.extra) pieces.push(mine);
    }
    for (let i = 0; i < f.length; i++) if (keep[i]) f[i] = raw[i];
    let fixed = false;
    if (ch && pieces.length > 1) {
      const line = joinPieces(m, raw, W, H, t, sw, pieces);
      if (line.length) { // a bridge a touch thinner than the pen
        const on = new Set(line), d = distances(i => on.has(i), W, H), R = Math.max(1, sw * .42); fixed = true;
        for (let i = 0; i < f.length; i++) if (d[i] < R + 4) { f[i] = Math.min(f[i], Math.max(0, t + (d[i] - R) * .13)); if (d[i] <= R) m[i] = 1; }
      }
    }
    const [want, hi, lo] = loopsFor(ch);
    if (want) { // a loop that just misses closing: add only the patch that closes it
      const top = P, tall = H - 2 * P, least = sw * sw * .5; let have = loops(m, W, H, least).length;
      for (let R = 1; R <= sw * .9 && have < want; R++) {
        const far = distances(i => m[i], W, H), back = distances(i => far[i] > R, W, H);
        for (const add of patches(i => !m[i] && back[i] > R, W, H, true)) {
          const test = m.slice(); add.forEach(i => test[i] = 1);
          const now = loops(test, W, H, least); if (now.length <= have) continue;
          if (!now.some(q => { const c = (q.reduce((s, i) => s + Math.floor(i / W), 0) / q.length - top) / tall; return c >= hi && c <= lo; })) continue;
          add.forEach(i => { m[i] = 1; f[i] = Math.min(f[i], t - .25); }); have = now.length; fixed = true; if (have >= want) break;
        }
      }
    }
    blur(f, W, H);
    const signed = c => c.reduce((s, a, i) => { const b = c[(i + 1) % c.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
    const lines = trace(f, W, H, t, 2.8), out = lines.filter(c => { const a = signed(c); return a > 0 || -a > sw * sw * .3; }); // fill pinholes in the ink
    const res = out.map(c => c.map(([x, y]) => [x + x0, y + y0])); res.fixed = fixed || out.length < lines.length; return res;
  }
  // Tidy a letter that was saved earlier, when the picture is no longer around.
  function clean(ch, glyph) {
    const Q = 4, xs = glyph.c.flatMap(c => c.filter((_, i) => !(i % 2))), ys = glyph.c.flatMap(c => c.filter((_, i) => i % 2)), top = Math.max(...ys) / Q + 12, left = Math.min(...xs) / Q - 12;
    const c = document.createElement('canvas'); c.width = Math.ceil(Math.max(...xs) / Q - left + 12); c.height = Math.ceil(top - Math.min(...ys) / Q + 12);
    const g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(1 / Q, 0, 0, -1 / Q, -left, top); g.fill(new Path2D(path(glyph)));
    const px = g.getImageData(0, 0, c.width, c.height).data, img = { W: c.width, H: c.height, d: new Float32Array(c.width * c.height) };
    for (let i = 0; i < img.d.length; i++) img.d[i] = 1 - px[i * 4 + 3] / 255;
    const { lab, list } = blobs(img, .5); if (!list.length) return glyph;
    const parts = tidy(img, lab, list, ch), lines = cut(img, lab, parts, .5, ch);
    return lines.fixed || parts.length < list.length ? toGlyph(lines, top, Q) || glyph : glyph; // leave good letters exactly as they were
  }
  // Turn traced pixels into a font glyph: 1000 units per em, y up, baseline at 0.
  const SIDE = 32;
  function toGlyph(contours, baseY, k) {
    if (!contours.length) return null;
    let a = Infinity, b = -Infinity;
    for (const c of contours) for (const p of c) { if (p[0] < a) a = p[0]; if (p[0] > b) b = p[0]; }
    return { w: Math.round((b - a) * k + SIDE * 2), c: contours.map(c => c.flatMap(p => [Math.round((p[0] - a) * k + SIDE), Math.round((baseY - p[1]) * k)])) };
  }

  const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
  function inkLevel(img, boxes) {
    const h = new Uint32Array(101); let n = 0;
    for (const [x0, y0, x1, y1] of boxes) for (let y = y0 | 0; y < y1 && y < img.H; y++) for (let x = x0 | 0; x < x1 && x < img.W; x++) { h[Math.floor(img.d[y * img.W + x] * 100)]++; n++; }
    let s = 0, p = 0; while (p < 100 && s < n * .007) s += h[p++];
    return { t: Math.max(.45, Math.min(.74, (1 + p / 100) / 2)), dark: p / 100 };
  }

  const bottom = l => Math.max(...l.parts.map(p => p.y1)) + 1, topOf = l => Math.min(...l.parts.map(p => p.y0));
  // letters: [{ch, v, parts, base}] -> { a: [glyph, glyph, glyph] }
  function finish(img, lab, t, letters, k) {
    const glyphs = {};
    for (const l of letters) {
      const g = toGlyph(cut(img, lab, l.parts, t, l.ch), l.base, k);
      if (g) (glyphs[l.ch] ||= [null, null, null])[l.v] = g;
    }
    return glyphs;
  }

  // ---- One set from a printed sheet ----
  const S = 5; // output pixels per point
  // If a guide line still shows (black and white printers), take it out wherever no pen stroke crosses it.
  function dropLine(img, x0, x1, y, t) {
    const R = Math.round(3.2 * S), W = img.W, runs = [];
    const run = x => {
      let best = -1; for (let k = 0; k <= 1.8 * S; k++) { if (img.d[(y + k) * W + x] < t) { best = y + k; break; } if (img.d[(y - k) * W + x] < t) { best = y - k; break; } }
      if (best < 0) return null;
      let a = best, b = best; while (best - a < R && img.d[(a - 1) * W + x] < t) a--; while (b - best < R && img.d[(b + 1) * W + x] < t) b++;
      return [a, b];
    };
    for (const [p, q] of [[x0, x0 + 6 * S], [x1 - 6 * S, x1]]) for (let x = p; x < q; x++) { const r = run(x); if (r) runs.push(r[1] - r[0] + 1); }
    if (runs.length < 4 * S) return;
    const thick = median(runs) + 2; if (thick > 2.6 * S) return;
    const kill = []; for (let x = x0; x < x1; x++) { const r = run(x); if (r && r[1] - r[0] + 1 <= thick) kill.push([x, r]); }
    for (const [x, r] of kill) for (let v = r[0] - 2; v <= r[1] + 2; v++) img.d[v * W + x] = 1;
  }
  function readSet(img, quad, setIndex) {
    const chars = SETS[setIndex].chars, total = chars.length * 3, none = { glyphs: {}, found: 0, total, dark: 1 };
    const page = warp(img, quad, MARKS.map(p => p.map(v => v * S)), SET.w * S, SET.h * S);
    const IN = 2.6, cells = [];
    for (let r = 0; r < chars.length; r++) for (let v = 0; v < 3; v++) { const b = cellBox(r, v); cells.push({ r, v, x0: Math.round((b.x + IN) * S), y0: Math.round((b.y + IN) * S), x1: Math.round((b.x + CELL.w - IN) * S), y1: Math.round((b.y + CELL.h - IN) * S), top: b.y }); }
    const clean = { W: page.W, H: page.H, d: new Float32Array(page.d.length).fill(1) }; // only the insides of the boxes
    for (const c of cells) for (let y = c.y0; y < c.y1; y++) for (let x = c.x0; x < c.x1; x++) clean.d[y * page.W + x] = page.d[y * page.W + x];
    const { t, dark } = inkLevel(clean, cells.map(c => [c.x0, c.y0, c.x1, c.y1]));
    if (dark > .84) return none;
    // Scrub off any of the black box edge that leaked in, even where a letter touches it. Strokes that really cross the edge run deeper and stay.
    for (const c of cells) {
      const D = Math.round(2.4 * S), W = clean.W, d = clean.d, strip = (start, along, inward, len) => {
        const deep = []; for (let k = 0; k < len; k++) { let n = 0; const i = start + along * k; while (n <= D && (d[i + inward * n] < t || (n < 3 && d[i + inward * (n + 1)] < t))) n++; deep.push(n); }
        for (let k = 0; k < len;) { if (!deep[k]) { k++; continue; } let e = k; while (e < len && deep[e]) e++; if (e - k > 5 * S || Math.max(...deep.slice(k, e)) <= D) for (let q = k; q < e; q++) if (deep[q] <= D) for (let n = 0; n <= deep[q] + 1; n++) d[start + along * q + inward * n] = 1; k = e; }
      };
      strip(c.y0 * W + c.x0, 1, W, c.x1 - c.x0); strip((c.y1 - 1) * W + c.x0, 1, -W, c.x1 - c.x0); strip(c.y0 * W + c.x0, W, 1, c.y1 - c.y0); strip(c.y0 * W + c.x1 - 1, W, -1, c.y1 - c.y0);
    }
    for (const c of cells) for (const h of [geo().base, geo().base - geo().xh]) dropLine(clean, c.x0, c.x1, Math.round((c.top + h) * S), t);
    const { lab, list } = blobs(clean, t), letters = [];
    for (const c of cells) {
      const mine = list.filter(p => p.cx >= c.x0 && p.cx < c.x1 && p.cy >= c.y0 && p.cy < c.y1 && p.n >= 14
        // leftover slivers of the box edge
        && !((p.x0 <= c.x0 + 1 || p.x1 >= c.x1 - 2) && p.w < 3 * S) && !((p.y0 <= c.y0 + 1 || p.y1 >= c.y1 - 2) && p.h < 3 * S && p.w > 4 * S));
      if (!mine.length) continue;
      letters.push({ ch: chars[c.r], v: c.v, parts: tidy(clean, lab, mine, chars[c.r]), base: (c.top + geo().base) * S });
    }
    if (!letters.length) return none;
    // Written too high or too low? Line each letter's three versions up with where that letter belongs.
    const off = l => bottom(l) - l.base, firm = letters.filter(l => sitsAt(l.ch)[0] === 0), all = firm.length ? median(firm.map(off)) : 0;
    for (const ch of chars) { const trio = letters.filter(l => l.ch === ch), o = sitsAt(ch)[0] === 0 && trio.length ? median(trio.map(off)) : all; trio.forEach(l => l.base += o); }
    return { glyphs: finish(clean, lab, t, letters, geo().units / S), found: letters.length, total, dark };
  }

  // ---- Plain paper: one letter per row, three across ----
  function split1d(items, n, lo, hi) { // split into n groups along one axis
    const s = [...items].sort((a, b) => a[lo] - b[lo]), runs = [];
    for (const p of s) { const r = runs[runs.length - 1]; if (r && p[lo] <= r.hi) { r.items.push(p); r.hi = Math.max(r.hi, p[hi]); } else runs.push({ lo: p[lo], hi: p[hi], items: [p] }); }
    if (runs.length >= n) {
      const gaps = runs.slice(1).map((r, i) => ({ i, g: r.lo - runs[i].hi })).sort((a, b) => b.g - a.g).slice(0, n - 1).map(g => g.i).sort((a, b) => a - b);
      const out = []; let from = 0;
      for (const g of [...gaps, runs.length - 1]) { out.push(runs.slice(from, g + 1).flatMap(r => r.items)); from = g + 1; }
      return out;
    }
    const mid = p => (p[lo] + p[hi]) / 2, big = s.filter(p => p.n > median(s.map(q => q.n)) * .3), ms = big.map(mid);
    let c = Array.from({ length: n }, (_, i) => Math.min(...ms) + (Math.max(...ms) - Math.min(...ms)) * i / Math.max(1, n - 1));
    const near = v => c.reduce((b, q, i) => Math.abs(q - v) < Math.abs(c[b] - v) ? i : b, 0);
    for (let k = 0; k < 20; k++) { const g = c.map(() => []); big.forEach(p => g[near(mid(p))].push(mid(p))); c = c.map((q, i) => g[i].length ? g[i].reduce((a, b) => a + b) / g[i].length : q); }
    const out = c.map(() => []); s.forEach(p => out[near(mid(p))].push(p)); return out;
  }
  function readPlain(img, quad, setIndex) {
    const chars = SETS[setIndex].chars, side = (a, b) => Math.hypot(quad[a][0] - quad[b][0], quad[a][1] - quad[b][1]);
    const w = (side(0, 1) + side(3, 2)) / 2, h = (side(0, 3) + side(1, 2)) / 2, z = 1100 / Math.max(w, h), W = Math.round(w * z), H = Math.round(h * z);
    const m = .02, page = warp(img, quad, [[W * m, H * m], [W * (1 - m), H * m], [W * (1 - m), H * (1 - m)], [W * m, H * (1 - m)]], W, H); // a little slack around the box
    const { t } = inkLevel(page, [[0, 0, W, H]]), { lab, list } = blobs(page, t), none = { glyphs: {}, found: 0, total: chars.length * 3 };
    const ok = list.filter(p => p.n > 25 && p.w < W * .5 && p.h < H * .6 && !(p.x0 < 3 || p.y0 < 3 || p.x1 > W - 4 || p.y1 > H - 4));
    if (ok.length < chars.length) return none;
    const big = Math.max(...ok.map(p => p.n)), parts = ok.filter(p => p.n > big * .015), letters = [];
    split1d(parts, chars.length, 'y0', 'y1').forEach((row, r) => { if (row.length) split1d(row, 3, 'x0', 'x1').forEach((ps, v) => { if (ps.length) letters.push({ ch: chars[r], v, parts: tidy(page, lab, ps, chars[r]), r }); }); });
    const tall = letters.filter(l => SITS[l.ch][1] - SITS[l.ch][0] >= 320), use = tall.length ? tall : letters;
    const k = median(use.map(l => (sitsAt(l.ch)[1] - sitsAt(l.ch)[0]) / (bottom(l) - topOf(l))));
    for (let r = 0; r < chars.length; r++) { const row = letters.filter(l => l.r === r); if (row.length) { const b = median(row.map(bottom)) + sitsAt(chars[r])[0] / k; row.forEach(l => l.base = b); } }
    return { glyphs: finish(page, lab, t, letters, k), found: letters.length, total: chars.length * 3 };
  }

  // ---- A letter drawn on screen ----
  function readDrawing(canvas, baseY, k) {
    const W = canvas.width, H = canvas.height, d = canvas.getContext('2d').getImageData(0, 0, W, H).data, f = new Float32Array(W * H);
    for (let i = 0; i < f.length; i++) f[i] = 1 - d[i * 4 + 3] / 255;
    for (let x = 0; x < W; x++) f[x] = f[(H - 1) * W + x] = 1;
    for (let y = 0; y < H; y++) f[y * W] = f[y * W + W - 1] = 1;
    blur(f, W, H);
    return toGlyph(trace(f, W, H, .5, 5), baseY, k);
  }

  const outline = (f, W, H, t, step) => { blur(f, W, H); return trace(f, W, H, t, step); };

  // Smooth closed curve through the midpoints of the control points.
  function path(glyph) {
    let s = '';
    for (const c of glyph.c) {
      const n = c.length / 2, X = i => c[(i % n) * 2], Y = i => c[(i % n) * 2 + 1];
      s += `M${(X(0) + X(1)) / 2} ${(Y(0) + Y(1)) / 2}`;
      for (let i = 1; i <= n; i++) s += `Q${X(i)} ${Y(i)} ${(X(i) + X(i + 1)) / 2} ${(Y(i) + Y(i + 1)) / 2}`;
      s += 'Z';
    }
    return s;
  }

  return { PAGE, SET, SETS, MARKS, MARK, BITS, SHEETS, CELL, SAMPLE, BASE, XH, CAP, SITS, code, cellBox, normalize, findSets, readSet, readPlain, readDrawing, clean, path, outline, EXTRA, LOOPS, set script(v) { script = v; }, get geo() { return geo(); } };
})();
