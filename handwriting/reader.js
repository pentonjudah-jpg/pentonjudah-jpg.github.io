// Reads a photo of handwritten letters and turns each letter into smooth outlines.
// Everything runs in the browser; photos are never uploaded.
const Reader = (() => {
  // ---- The sheet (all sizes in points, US Letter) ----
  const PAGE = { w: 612, h: 792 };
  const MARKS = [[40, 40], [572, 40], [572, 752], [40, 752]]; // clockwise from top left
  const IDS = [[266, 40], [306, 40], [346, 40]];
  const CELL = 56, GROUP_W = 182, ROW_H = 72.5, LEFT = 40, TOP = 72, LABEL_H = 13;
  const BASE = 39, XH = 17, CAP = 32;
  const SHEETS = [
    { id: 'lower', name: 'Lowercase', chars: 'abcdefghijklmnopqrstuvwxyz' },
    { id: 'upper', name: 'Capitals', chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
    { id: 'other', name: 'Numbers and punctuation', chars: '0123456789.,!?\'"()-:;&/$%+=' },
  ];
  const cellBox = i => {
    const g = Math.floor(i / 3);
    return { x: LEFT + (g % 3) * GROUP_W + (i % 3) * CELL, y: TOP + Math.floor(g / 3) * ROW_H + LABEL_H };
  };
  const SITS_LOW = new Set('gjpqy,;\'"-+=()Q'); // characters whose bottom edge is not the baseline
  const X_HEIGHT = new Set('acemnorsuvwxz');

  // ---- Photo to even-lit greyscale, 0 = black ink, 1 = paper ----
  function normalize(canvas) {
    const W = canvas.width, H = canvas.height;
    const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const g = new Float32Array(W * H);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = d[j] * .3 + d[j + 1] * .59 + d[j + 2] * .11;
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

  // ---- Find the four corner targets on a printed sheet ----
  function findMarks(img) {
    const big = Math.max(img.W, img.H), { list } = blobs(img, .55);
    const c = list.filter(b => b.n > 12 && b.w < big * .12);
    const hits = [];
    for (const a of c) {
      if (a.w < big * .008 || a.w / a.h > 2 || a.h / a.w > 2) continue;
      const fill = a.n / (a.w * a.h); if (fill < .22 || fill > .78) continue;
      for (const b of c) {
        if (b === a || b.x0 <= a.x0 || b.x1 >= a.x1 || b.y0 <= a.y0 || b.y1 >= a.y1) continue;
        const r = b.n / a.n;
        if (r > .18 && r < .7 && b.n / (b.w * b.h) > .5 && Math.hypot(a.cx - b.cx, a.cy - b.cy) < a.w * .15) { hits.push({ x: b.cx, y: b.cy, s: a.w }); break; }
      }
    }
    if (hits.length < 4 || hits.length > 14) return null;
    let best = null, bestArea = 0;
    const n = hits.length;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let e = b + 1; e < n; e++) for (let f = e + 1; f < n; f++) {
      const q = [hits[a], hits[b], hits[e], hits[f]], s = q.map(p => p.s);
      if (Math.max(...s) > Math.min(...s) * 2) continue;
      const mx = q.reduce((t, p) => t + p.x, 0) / 4, my = q.reduce((t, p) => t + p.y, 0) / 4;
      q.sort((p, r) => Math.atan2(p.y - my, p.x - mx) - Math.atan2(r.y - my, r.x - mx));
      const area = Math.abs(q.reduce((t, p, i) => { const r = q[(i + 1) % 4]; return t + p.x * r.y - r.x * p.y; }, 0)) / 2;
      if (area > bestArea) { bestArea = area; best = q.map(p => [p.x, p.y]); }
    }
    return bestArea > img.W * img.H * .05 ? best : null;
  }
  // Which way up is it, and which sheet is it?
  function identify(img, quad) {
    let best = null;
    for (let r = 0; r < 4; r++) {
      const q = quad.map((_, i) => quad[(i + r) % 4]), f = homography(MARKS, q);
      const v = IDS.map(([x, y]) => {
        let s = 0; for (let a = -3; a <= 3; a += 3) for (let b = -3; b <= 3; b += 3) s += sample(img, ...f(x + a, y + b));
        return s / 9;
      });
      const k = v.indexOf(Math.min(...v)), gap = Math.min(...v.filter((_, i) => i !== k)) - v[k];
      if (v[k] < .6 && (!best || gap > best.gap)) best = { quad: q, sheet: k, gap };
    }
    return best && best.gap > .25 ? best : null;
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
  // Cut one letter (a set of blobs) out of the page and trace it, in page pixels.
  function cut(img, lab, parts, t) {
    const P = 5;
    const x0 = Math.min(...parts.map(p => p.x0)) - P, y0 = Math.min(...parts.map(p => p.y0)) - P;
    const W = Math.max(...parts.map(p => p.x1)) + P - x0 + 1, H = Math.max(...parts.map(p => p.y1)) + P - y0 + 1;
    const ids = new Set(parts.map(p => p.id)), keep = new Uint8Array(W * H), f = new Float32Array(W * H).fill(1);
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
      const u = x + x0, v = y + y0;
      if (u < 0 || v < 0 || u >= img.W || v >= img.H || !ids.has(lab[v * img.W + u])) continue;
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) keep[(y + b) * W + x + a] = 1;
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x + x0, v = y + y0;
      if (keep[y * W + x] && u >= 0 && v >= 0 && u < img.W && v < img.H) f[y * W + x] = img.d[v * img.W + u];
    }
    blur(f, W, H); 
    return trace(f, W, H, t, 2.8).map(c => c.map(([x, y]) => [x + x0, y + y0]));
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
    return Math.max(.45, Math.min(.8, (1 + p / 100) / 2));
  }

  // letters: [{ch, v, parts, base}] -> glyph set. `fixedK` keeps capitals in proportion to lowercase.
  function finish(img, lab, t, letters, sheet, fixedK) {
    for (const l of letters) { l.top = Math.min(...l.parts.map(p => p.y0)); l.bot = Math.max(...l.parts.map(p => p.y1)) + 1; }
    const ruler = letters.filter(l => sheet.id === 'lower' ? X_HEIGHT.has(l.ch) : sheet.id === 'upper' ? l.ch !== 'Q' && l.ch !== 'J' : /\d/.test(l.ch));
    const goal = { lower: 400, upper: 690, other: 640 }[sheet.id];
    const k = fixedK || goal / median((ruler.length ? ruler : letters).map(l => l.bot - l.top));
    const glyphs = {};
    for (const l of letters) {
      const g = toGlyph(cut(img, lab, l.parts, t), l.base, k);
      if (g) (glyphs[l.ch] ||= [null, null, null])[l.v] = g;
    }
    return { glyphs, k };
  }

  // ---- Printed sheet ----
  const S = 3.5; // output pixels per point
  function readSheet(img, quad, sheetIndex, ratio) {
    const sheet = SHEETS[sheetIndex];
    const page = warp(img, quad, MARKS.map(p => p.map(v => v * S)), PAGE.w * S, PAGE.h * S);
    for (let i = 0; i < sheet.chars.length; i++) { // wipe the small printed labels
      const b = cellBox(i * 3);
      for (let y = Math.round((b.y - LABEL_H) * S); y < (b.y - 1) * S; y++) for (let x = Math.round((b.x - 2) * S); x < (b.x + 16) * S; x++) page.d[y * page.W + x] = 1;
    }
    const n = sheet.chars.length * 3, boxes = [];
    for (let i = 0; i < n; i++) { const b = cellBox(i); boxes.push([(b.x + 3) * S, (b.y + 3) * S, (b.x + CELL - 3) * S, (b.y + CELL - 3) * S]); }
    const t = inkLevel(page, boxes), { lab, list } = blobs(page, t), cells = new Map();
    for (const p of list) {
      if (p.n < 14 || p.w > CELL * 1.6 * S || p.h > CELL * 1.6 * S) continue;
      for (let i = 0; i < n; i++) {
        const b = cellBox(i), x = p.cx / S - b.x, y = p.cy / S - b.y;
        if (x > 0 && x < CELL && y > -4 && y < CELL + 3) { cells.has(i) ? cells.get(i).push(p) : cells.set(i, [p]); break; }
      }
    }
    const letters = [];
    for (const [i, parts] of cells) {
      const big = Math.max(...parts.map(p => p.n)), b = cellBox(i);
      letters.push({ ch: sheet.chars[Math.floor(i / 3)], v: i % 3, parts: parts.filter(p => p.n > big * .03), base: (b.y + BASE) * S });
    }
    if (!letters.length) return { glyphs: {}, found: 0, total: n };
    const off = letters.filter(l => !SITS_LOW.has(l.ch)).map(l => Math.max(...l.parts.map(p => p.y1)) + 1 - l.base);
    const shift = off.length ? median(off) : 0;
    letters.forEach(l => l.base += shift);
    const r = finish(page, lab, t, letters, sheet, ratio);
    return { glyphs: r.glyphs, ratio: r.k, found: letters.length, total: n };
  }

  // ---- Plain paper: letters in order, nine across ----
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
  function readPlain(img, quad, sheetIndex) {
    const sheet = SHEETS[sheetIndex], side = (a, b) => Math.hypot(quad[a][0] - quad[b][0], quad[a][1] - quad[b][1]);
    const w = (side(0, 1) + side(3, 2)) / 2, h = (side(0, 3) + side(1, 2)) / 2, z = 2600 / Math.max(w, h), W = Math.round(w * z), H = Math.round(h * z);
    const m = .025, page = warp(img, quad, [[W * m, H * m], [W * (1 - m), H * m], [W * (1 - m), H * (1 - m)], [W * m, H * (1 - m)]], W, H); // a little slack around the box
    const t = inkLevel(page, [[0, 0, W, H]]), { lab, list } = blobs(page, t);
    const ok = list.filter(p => p.n > 25 && p.w < W * .3 && p.h < H * .3 && !(p.x0 < 3 || p.y0 < 3 || p.x1 > W - 4 || p.y1 > H - 4));
    if (ok.length < sheet.chars.length) return { glyphs: {}, found: 0, total: sheet.chars.length * 3 };
    const typical = median(ok.map(p => p.n)), parts = ok.filter(p => p.n > typical * .025);
    const rows = Math.ceil(sheet.chars.length / 3), letters = [], lines = [];
    split1d(parts, rows, 'y0', 'y1').forEach((row, r) => {
      const chars = sheet.chars.slice(r * 3, r * 3 + 3), mine = [];
      if (!row.length) return;
      split1d(row, chars.length * 3, 'x0', 'x1').forEach((ps, i) => { if (ps.length) mine.push({ ch: chars[Math.floor(i / 3)], v: i % 3, parts: ps }); });
      lines.push(mine); letters.push(...mine);
    });
    // Find the line each row sits on, allowing for rows that slope.
    const at = l => ({ x: (Math.min(...l.parts.map(p => p.x0)) + Math.max(...l.parts.map(p => p.x1))) / 2, y: Math.max(...l.parts.map(p => p.y1)) + 1 });
    const info = lines.map(row => {
      const firm = row.filter(l => !SITS_LOW.has(l.ch)), round = row.filter(l => '()'.includes(l.ch)), pts = (firm.length ? firm : round.length ? round : row).map(at), slopes = [];
      if (firm.length) for (const a of pts) for (const b of pts) if (b.x - a.x > W * .3) slopes.push((b.y - a.y) / (b.x - a.x));
      return { pts, slope: slopes.length > 5 ? median(slopes) : null };
    });
    const known = info.filter(i => i.slope !== null).map(i => i.slope), usual = known.length ? median(known) : 0;
    lines.forEach((row, i) => {
      const k = info[i].slope ?? usual, c = median(info[i].pts.map(p => p.y - k * p.x));
      row.forEach(l => l.base = c + k * at(l).x);
    });
    const r = finish(page, lab, t, letters, sheet);
    return { glyphs: r.glyphs, found: letters.length, total: sheet.chars.length * 3 };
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

  return { PAGE, MARKS, IDS, SHEETS, CELL, LABEL_H, BASE, XH, CAP, SIDE, cellBox, normalize, findMarks, identify, readSheet, readPlain, readDrawing, path };
})();
