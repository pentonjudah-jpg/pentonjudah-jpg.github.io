// Cursive: finds the stroke that leads into each letter and the one that leaves it, crops them,
// and works out the curve that joins one letter to the next.
const Cursive = (() => {
  const Q = 5, XH = 400; // font units per pixel, height of small letters
  const OUT = 140, IN = 200; // where a rising stroke is cut: leaving a letter, entering the next
  const HIGH = new Set('obvw'), TOP = new Set('acdgijmnopqrstuvwxyz'); // leave at the top; can be entered at the top
  const CAPS = new Set('ACEHJKLMNQRUXYZ'); // capitals that join the next letter
  const known = new WeakMap(), forms = new WeakMap();

  function thin(m, W, H) { // shrink the ink to a one pixel line
    const s = Uint8Array.from(m), n = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1];
    for (let go = true; go;) {
      go = false;
      for (const odd of [0, 1]) {
        const kill = [];
        for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
          const i = y * W + x; if (!s[i]) continue;
          const p = n.map(d => s[i + d]), b = p.reduce((a, v) => a + v, 0); if (b < 2 || b > 6) continue;
          let a = 0; for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) a++; if (a !== 1) continue;
          if (odd ? (p[0] * p[2] * p[6] || p[0] * p[4] * p[6]) : (p[0] * p[2] * p[4] || p[2] * p[4] * p[6])) continue;
          kill.push(i);
        }
        if (kill.length) { go = true; for (const i of kill) s[i] = 0; }
      }
    }
    return s;
  }
  const around = W => [-W, 1, W, -1, -W + 1, W + 1, W - 1, -W - 1];
  function branches(s, W, i) { const n = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1]; let a = 0; for (let k = 0; k < 8; k++) if (!s[i + n[k]] && s[i + n[(k + 1) % 8]]) a++; return a; }
  function walk(s, W, start) { // follow the line from a loose end to the first crossing
    const path = [start], seen = new Set(path); let i = start;
    for (;;) {
      const next = around(W).map(d => i + d).filter(j => s[j] && !seen.has(j)); if (!next.length) return { path, crossing: false };
      i = next[0]; path.push(i); seen.add(i); if (path.length > 2 && branches(s, W, i) > 2) return { path, crossing: true };
    }
  }

  function study(ch, g) {
    if (known.has(g)) return known.get(g);
    const xs = g.c.flatMap(c => c.filter((_, i) => !(i % 2))), ys = g.c.flatMap(c => c.filter((_, i) => i % 2));
    const left = Math.min(...xs) / Q - 6, top = Math.max(...ys) / Q + 6, W = Math.ceil(Math.max(...xs) / Q - left + 6), H = Math.ceil(top - Math.min(...ys) / Q + 6);
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true });
    x.setTransform(1 / Q, 0, 0, -1 / Q, -left, top); x.fill(new Path2D(Reader.path(g)));
    const px = x.getImageData(0, 0, W, H).data, ink = new Float32Array(W * H), m = new Uint8Array(W * H);
    for (let i = 0; i < ink.length; i++) { ink[i] = px[i * 4 + 3] / 255; m[i] = ink[i] > .5 ? 1 : 0; }
    for (let i = 0; i < W; i++) m[i] = m[(H - 1) * W + i] = 0; for (let y = 0; y < H; y++) m[y * W] = m[y * W + W - 1] = 0;
    const at = i => [(i % W + .5 + left) * Q, (top - Math.floor(i / W) - .5) * Q], pen = Math.max(20, Quality.look(g).pen), s = thin(m, W, H);
    // Keep the main body only (not dots), and prune little spurs the thinning leaves behind.
    const body = new Uint8Array(W * H); { let best = []; const seen = new Uint8Array(W * H); for (let i = 0; i < s.length; i++) if (s[i] && !seen[i]) { const q = [i]; seen[i] = 1; for (let k = 0; k < q.length; k++) for (const d of around(W)) { const j = q[k] + d; if (s[j] && !seen[j]) { seen[j] = 1; q.push(j); } } if (q.length > best.length) best = q; } best.forEach(i => body[i] = 1); }
    const loose = () => { const o = []; for (let i = W; i < body.length - W; i++) if (body[i] && around(W).filter(d => body[i + d]).length === 1) o.push(i); return o; };
    for (const e of loose()) { const w = walk(body, W, e); if (w.crossing && w.path.length * Q < pen * .9) w.path.slice(0, -1).forEach(i => body[i] = 0); }
    const pts = []; for (let i = 0; i < body.length; i++) if (body[i]) pts.push(i);
    const r = { ch, g, W, H, left, top, ink, m, body, at, pen, x0: Infinity, x1: -Infinity }; known.set(g, r); if (!pts.length) return r;
    for (const i of pts) { const a = at(i)[0]; r.x0 = Math.min(r.x0, a); r.x1 = Math.max(r.x1, a); }
    const w = r.x1 - r.x0, ends = loose().map(i => ({ i, x: at(i)[0], y: at(i)[1] })), low = /[a-z]/.test(ch);
    if (low) {
      // The leftmost loose end is a lead-in only if it sweeps up to the right, and the letter's own legs are there besides it.
      const legs = ends.filter(e => e.y < 150 && e.y > -90).length, enough = legs >= ({ n: 3, h: 3, k: 3, m: 4, x: 3 }[ch] || 0), sweeps = e => {
        const { path } = walk(body, W, e.i); let k = path.findIndex(i => at(i)[1] >= IN); if (e.y >= IN) return true; if (k < 0) k = path.length - 1;
        let far = e.x; for (let j = 0; j <= k; j++) { const [a, b] = at(path[j]); if (a < far - 30 || b < e.y - 45) return false; // doubles back or dives: that's the letter itself
          far = Math.max(far, a); } return at(path[k])[0] - e.x > 20;
      };
      const first = ends.filter(e => e.x < r.x0 + w * .45 && e.y < XH * .75 && e.y > -90).sort((a, b) => a.x - b.x)[0];
      const e = (enough && first && sweeps(first) && first) || ('uiwtmnrvyxpjs'.includes(ch) && ends.filter(e => e.x < r.x0 + w * .4 && e.y >= XH * .75 && e.y < XH * 1.25).sort((a, b) => a.x - b.x)[0]);
      if (e) r.in = { ...walk(body, W, e.i), y: e.y };
      else { // no lead-in written: meet the letter partway up its left side, or near the top of a round one
        const [a, b] = 'acdgoqnmrxs'.includes(ch) ? [.66, .86] : [.4, .62], side = pts.map(i => ({ i, p: at(i) })).filter(q => q.p[1] > XH * a && q.p[1] < XH * b).sort((a, b) => a.p[0] - b.p[0])[0];
        if (side) r.meet = { p: side.p, t: [.6, .8] };
      }
    }
    if (low || CAPS.has(ch)) {
      const right = ends.filter(e => e.x > r.x0 + w * (low ? .42 : .75)), lows = right.filter(e => e.y < XH * .72 && e.y > -70).sort((a, b) => b.x - a.x)[0], highs = low && right.filter(e => e.y > XH * .45 && e.y < XH * 1.3).sort((a, b) => b.x - a.x)[0];
      const e = HIGH.has(ch) ? highs || lows : lows; if (e) r.out = { ...walk(body, W, e.i), y: e.y, high: e === highs && e.y > XH * .5 };
      else if (low && !'gjyzqf'.includes(ch)) { // no tail written: leave from the side of an o, or from the foot of anything else
        const top = 'ov'.includes(ch), [a, b] = top ? [.68, .9] : [-.04, .2], side = pts.map(at).filter(p => p[1] > XH * a && p[1] < XH * b).sort((a, b) => b[0] - a[0])[0];
        if (side) r.leave = { p: side, t: top ? [1, 0] : [.9, .3], high: top };
      }
    }
    return r;
  }

  // Direction of the stroke at step k, looking `way` along the path, averaged over a short stretch.
  function heading(r, path, k, way) {
    const n = Math.max(3, Math.round(r.pen / Q * .9)), a = r.at(path[Math.max(0, Math.min(path.length - 1, k))]), b = r.at(path[Math.max(0, Math.min(path.length - 1, k + way * n))]), d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return d < 1 ? null : [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  }
  function cutIn(r, mode) { // how many steps of the lead-in to take off
    const p = r.in.path, Y = k => r.at(p[k])[1], X = k => r.at(p[k])[0], end = p.length - (r.in.crossing ? 1 : Math.ceil(p.length * .6));
    if (mode === 'full') { let k = p.findIndex((_, i) => Y(i) >= IN); if (k < 0) k = end; let j = 0; while (j < k && X(k) - X(j) > 210) j++; return j; } // a first letter keeps its start, unless it's very long
    if (r.in.y >= IN && mode !== 'high') return 0;
    const goal = mode === 'high' ? XH * .78 : mode === 'dip' ? 95 : IN; let k = 0, up = Y(0); while (k < end && Y(k) < goal) { up = Math.max(up, Y(k)); if (Y(k) < up - 35) return 0; k++; } return k;
  }
  function cutOut(r, mode) {
    const p = r.out.path, Y = k => r.at(p[k])[1], X = k => r.at(p[k])[0], most = p.length - (r.out.crossing ? 1 : Math.ceil(p.length * .55));
    if (r.out.high) { let k = 0; while (k < most && X(0) - X(k) < 400 && Math.abs(Y(k + 4 < p.length ? k + 4 : k) - Y(k)) < Math.abs(X(k + 4 < p.length ? k + 4 : k) - X(k)) * 1.2) k++; let j = 0; while (j < k && X(j) - X(k) > (mode === 'cut' ? 90 : 170)) j++; return j; }
    let turn = 0; for (let k = 1; k < most; k++) { if (Y(k) < Y(turn)) turn = k; else if (Y(k) > Y(turn) + r.pen * .8) break; }
    if (mode === 'full') { let j = 0; while (j < turn && X(j) - X(turn) > 230) j++; return j; }
    let k = turn; while (k > 0 && Y(k) < OUT && X(k) - X(turn) < 170) k--; return k;
  }

  // One letter with its tails cropped. `i`: full, low or high. `o`: full or cut.
  function form(ch, g, i, o) {
    let mine = forms.get(g); if (!mine) forms.set(g, mine = {}); const key = i + o; if (mine[key]) return mine[key];
    const r = study(ch, g), res = { w: g.w, c: g.c, pen: r.pen }, gone = new Set();
    if (r.in) { const k = cutIn(r, i); for (let n = 0; n < k; n++) gone.add(r.in.path[n]); res.S = { p: r.at(r.in.path[k]), t: heading(r, r.in.path, k, 1) }; } else if (r.meet) res.S = r.meet;
    if (r.out) { const k = cutOut(r, o); for (let n = 0; n < k; n++) gone.add(r.out.path[n]); const t = heading(r, r.out.path, k, 1); res.E = { p: r.at(r.out.path[k]), t: t && [-t[0], -t[1]], high: r.out.high }; }
    if (r.leave) res.E = r.leave;
    if (gone.size) { // rub out the ink that belongs to the cropped part of the line
      const { W, H } = r, near = new Int32Array(W * H).fill(-1), q = [], f = new Float32Array(W * H);
      for (let k = 0; k < r.body.length; k++) if (r.body[k]) { near[k] = gone.has(k) ? 1 : 0; q.push(k); }
      for (let k = 0; k < q.length; k++) for (const d of [1, -1, W, -W]) { const j = q[k] + d; if (r.ink[j] > .02 && near[j] < 0) { near[j] = near[q[k]]; q.push(j); } }
      for (let k = 0; k < f.length; k++) f[k] = near[k] === 1 ? 1 : 1 - r.ink[k];
      const lines = Reader.outline(f, W, H, .5, 2.4).map(c => c.flatMap(([x, y]) => [Math.round((x + .5 + r.left) * Q), Math.round((r.top - y - .5) * Q)]));
      if (lines.length) res.c = lines;
    }
    return mine[key] = res;
  }

  const unit = (t, dx, dy) => { let [x, y] = t || [dx, dy]; if (x < .25) { x = dx; y = dy; } const d = Math.hypot(x, y); return [x / d, y / d]; };
  const joins = (a, b) => /[a-z]/.test(b.ch) && /[a-zA-Z]/.test(a.ch) && !!(study(a.ch, a.shape).out || study(a.ch, a.shape).leave) && !!(study(b.ch, b.shape).in || study(b.ch, b.shape).meet);
  const entry = (a, b) => { const s = study(a.ch, a.shape); return (s.out || s.leave).high ? (TOP.has(b.ch) ? 'high' : 'dip') : 'low'; };
  // Where b sits after a, and the curve between them, measured from a's own origin.
  function link(a, b, extra = 0) {
    const { E, pen } = a, { S } = b, rise = S.p[1] - E.p[1], u = unit(E.t, .8, .6), v = unit(S.t, .7, .7), lean = Math.max(.7, Math.min(1.7, (u[1] + v[1]) / (u[0] + v[0])));
    const step = E.high ? (rise < -90 ? 85 - rise * .42 : 115) : rise > 0 ? Math.max(24, Math.min(170, rise / lean + (rise < 90 ? 8 : 0))) : 45 - rise * .5; // carry on at the slope the pen was already moving
    let D = E.p[0] + step - S.p[0];
    const lo = Math.min(E.p[1], S.p[1]) - 50, hi = Math.max(E.p[1], S.p[1]) + 50, room = Quality.room(a, b, (y0, y1) => y1 < lo || y0 > hi) + D - a.w; // keep the bodies from touching
    if (room < 52) D += Math.min(190, 52 - room);
    D += extra;
    const s = [S.p[0] + D, S.p[1]], d = Math.hypot(s[0] - E.p[0], s[1] - E.p[1]), t0 = E.high ? unit(E.t && [E.t[0], Math.min(E.t[1], .1) - .25], 1, -.3) : unit(E.t, .8, .6), t1 = unit(S.t, .7, .7), h = d * .38;
    return { D, pen: (pen + b.pen) / 2 * .97, curve: [E.p, [E.p[0] + t0[0] * h, E.p[1] + t0[1] * h], [s[0] - t1[0] * h, s[1] - t1[1] * h], s] };
  }
  function ribbon([a, b, c, d], w) { // the same curve as a filled shape, for the font file
    const L = [], R = [], N = 14;
    for (let i = 0; i <= N; i++) {
      const t = i / N, u = 1 - t, p = k => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k], v = k => 3 * u * u * (b[k] - a[k]) + 6 * u * t * (c[k] - b[k]) + 3 * t * t * (d[k] - c[k]), l = Math.hypot(v(0), v(1)) || 1, n = [-v(1) / l * w / 2, v(0) / l * w / 2];
      L.push(p(0) + n[0], p(1) + n[1]); R.unshift(p(0) - n[0], p(1) - n[1]);
    }
    return [...L, ...R].map(Math.round); // clockwise, like the letters
  }
  // For the font file every letter starts and ends at the same height, so any two line up.
  function baked(ch, g) {
    const r = study(ch, g), low = /[a-z]/.test(ch); if (!low && !r.out && !r.leave) return null;
    const f = form(ch, g, low ? 'low' : 'full', 'cut'), J = 170, c = f.c.slice(); let x0 = Math.min(...c.flatMap(k => k.filter((_, i) => !(i % 2)))) - 32, x1 = Math.max(...c.flatMap(k => k.filter((_, i) => !(i % 2)))) + 32;
    if (low && f.S) { const S = f.S.p, go = 30 + Math.abs(S[1] - J) * .6, a = [S[0] - go, J], t = unit(f.S.t, .7, .7), h = go * .42; x0 = a[0]; c.push(ribbon([[a[0] - 5, J - 3], [a[0] + h * .8, J + h * .5], [S[0] - t[0] * h, S[1] - t[1] * h], S], f.pen)); }
    if (f.E) { const E = f.E.p, go = f.E.high ? 95 : 30 + Math.abs(J - E[1]) * .6, b = [E[0] + go, J], t = f.E.high ? unit([1, -.3], 1, -.3) : unit(f.E.t, .8, .6), h = go * .42; x1 = b[0]; c.push(ribbon([E, [E[0] + t[0] * h, E[1] + t[1] * h], [b[0] - h * .8, J - (f.E.high ? -h * .1 : h * .5)], [b[0] + 5, J + 3]], f.pen)); }
    return { w: Math.round(x1 - x0), c: c.map(k => k.map((v, i) => Math.round(i % 2 ? v : v - x0))), flow: [low && !!f.S, !!f.E] };
  }
  return { study, form, joins, entry, link, baked };
})();
