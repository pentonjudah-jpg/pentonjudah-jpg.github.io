// Writes a real TrueType font file. Three versions of each letter go in, plus a
// "contextual alternates" rule so apps that support it rotate through them.
const FontFile = (() => {
  class Bytes {
    constructor() { this.b = []; }
    u8(...v) { for (const x of v) this.b.push(x & 255); return this; }
    u16(...v) { for (const x of v) this.b.push(x >> 8 & 255, x & 255); return this; }
    u32(...v) { for (const x of v) this.b.push(x >>> 24, x >>> 16 & 255, x >>> 8 & 255, x & 255); return this; }
    str(s) { for (const c of s) this.b.push(c.charCodeAt(0)); return this; }
    add(a) { for (const x of a.b || a) this.b.push(x); return this; }
    pad(n = 4) { while (this.b.length % n) this.b.push(0); return this; }
    get n() { return this.b.length; }
  }
  const B = () => new Bytes();

  function glyf(g) {
    const o = B();
    if (!g || !g.c.length) return o;
    const xs = g.c.flatMap(c => c.filter((_, i) => !(i & 1))), ys = g.c.flatMap(c => c.filter((_, i) => i & 1));
    o.u16(g.c.length, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
    let e = -1; for (const c of g.c) o.u16(e += c.length / 2);
    o.u16(0);
    const flags = [], X = B(), Y = B(); let px = 0, py = 0;
    const enc = (d, out, short, same) => { if (!d) return same; if (Math.abs(d) < 256) { out.u8(Math.abs(d)); return short | (d > 0 ? same : 0); } out.u16(d); return 0; };
    for (let i = 0; i < xs.length; i++) { // every point is an off-curve control point
      flags.push(enc(xs[i] - px, X, 2, 16) | enc(ys[i] - py, Y, 4, 32)); px = xs[i]; py = ys[i];
    }
    for (let i = 0; i < flags.length;) { let r = 0; while (r < 255 && flags[i + r + 1] === flags[i]) r++; r ? o.u8(flags[i] | 8, r) : o.u8(flags[i]); i += r + 1; }
    return o.add(X).add(Y).pad();
  }

  // Rule per letter: look back for the last time it was used and switch to the next version.
  const LOOKBACK = 20;
  function gsub(sets, count) {
    const rot = sets.filter(s => s.length > 1), n = rot.length;
    const look = (type, subs) => { // subs all point through 32-bit extension records
      const h = B().u16(7, 0, subs.length); subs.forEach((_, i) => h.u16(6 + subs.length * 2 + i * 8));
      return { h, type, subs };
    };
    const single = sets => {
      const s = sets.slice().sort((a, b) => a[0] - b[0]), o = B().u16(2, 6 + s.length * 2, s.length);
      s.forEach(p => o.u16(p[1])); o.u16(1, s.length); s.forEach(p => o.u16(p[0])); return o;
    };
    const chain = (letter, v, d, sub) => {
      const recs = sub === null ? 0 : 1, head = 2 + 2 + 2 * d + 2 + 2 + 2 + 2 + 4 * recs, any = head, prev = any + 10, inp = prev + 6;
      const o = B().u16(3, d); for (let i = 1; i < d; i++) o.u16(any);
      o.u16(prev, 1, inp, 0, recs); if (recs) o.u16(0, sub);
      return o.u16(2, 1, 0, count - 1, 0).u16(1, 1, letter[v]).u16(1, 1, letter[0]);
    };
    const lookups = rot.map(l => {
      const subs = [];
      for (let d = 1; d <= LOOKBACK; d++) for (let v = 0; v < l.length; v++) subs.push(chain(l, v, d, v === l.length - 1 ? null : n + v));
      return look(6, subs);
    });
    if (n) lookups.push(look(1, [single(rot.map(l => [l[0], l[1]]))]));
    const three = rot.filter(l => l.length > 2);
    if (three.length) lookups.push(look(1, [single(three.map(l => [l[0], l[2]]))]));
    const langsys = B().u16(4, 0, 0, 0xFFFF, 1, 0);
    const scripts = B().u16(2).str('DFLT').u16(14).str('latn').u16(14).add(langsys);
    const feats = B().u16(1).str('calt').u16(8, 0, n); for (let i = 0; i < n; i++) feats.u16(i);
    const o = B().u16(1, 0, 10, 10 + scripts.n, 10 + scripts.n + feats.n).add(scripts).add(feats);
    const L = B().u16(lookups.length); let at = 2 + lookups.length * 2;
    for (const l of lookups) { L.u16(at); at += l.h.n + l.subs.length * 8; }
    let data = at, pos = 2 + lookups.length * 2; const tail = B();
    for (const l of lookups) {
      L.add(l.h); pos += l.h.n;
      for (const s of l.subs) { L.u16(1, l.type).u32(data - pos); pos += 8; data += s.n; tail.add(s); }
    }
    return o.add(L).add(tail);
  }

  // Pair spacing, one amount per pair of characters.
  function gpos(sets, amount, count) {
    const n = sets.length + 1, classes = B().u16(1, 2, count - 2); sets.forEach((s, i) => s.forEach(() => classes.u16(i + 1)));
    const head = 16 + n * n * 2, sub = B().u16(2, head, 4, 0, head + 10, head + 10, n, n);
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) sub.u16(a && b ? amount(a - 1, b - 1) : 0);
    sub.u16(2, 1, 2, count - 1, 0).add(classes);
    const scripts = B().u16(2).str('DFLT').u16(14).str('latn').u16(14).u16(4, 0, 0, 0xFFFF, 1, 0), feats = B().u16(1).str('kern').u16(8, 0, 1, 0);
    return B().u16(1, 0, 10, 10 + scripts.n, 10 + scripts.n + feats.n).add(scripts).add(feats).u16(1, 4, 2, 0, 1, 8).add(sub);
  }

  // variants: Map(character -> [glyph, ...])
  function build(variants, family, spaceWidth, flows = () => false, extra = () => 0) { // flows(a, b): these two are joined, so leave their spacing alone
    const glyphs = [{ w: 500, c: [] }, { w: spaceWidth, c: [] }], cmap = new Map([[32, 1], [160, 1]]), sets = [], chars = [...variants.keys()];
    for (const [ch, list] of variants) {
      cmap.set(ch.codePointAt(0), glyphs.length);
      sets.push(list.map(g => glyphs.push(g) - 1));
    }
    for (const [to, from] of [['’', "'"], ['‘', "'"], ['“', '"'], ['”', '"'], ['–', '-'], ['—', '-']]) if (cmap.has(from.charCodeAt(0))) cmap.set(to.charCodeAt(0), cmap.get(from.charCodeAt(0)));
    const N = glyphs.length, ASC = 950, DESC = 400;
    const G = B(), loca = B(), hmtx = B(); let maxP = 0, maxC = 0, box = [0, 0, 0, 0], maxW = 0, rsb = 0;
    for (const g of glyphs) {
      loca.u32(G.n); G.add(glyf(g));
      const xs = g.c.flatMap(c => c.filter((_, i) => !(i & 1))), ys = g.c.flatMap(c => c.filter((_, i) => i & 1));
      const lsb = xs.length ? Math.min(...xs) : 0; hmtx.u16(g.w, lsb); maxW = Math.max(maxW, g.w);
      if (xs.length) { box = [Math.min(box[0], lsb), Math.min(box[1], ...ys), Math.max(box[2], ...xs), Math.max(box[3], ...ys)]; rsb = Math.min(rsb, g.w - Math.max(...xs)); }
      maxP = Math.max(maxP, xs.length); maxC = Math.max(maxC, g.c.length);
    }
    loca.u32(G.n);
    const codes = [...cmap.keys()].sort((a, b) => a - b), segs = [];
    for (const c of codes) { const s = segs[segs.length - 1], d = cmap.get(c) - c; if (s && s[1] === c - 1 && s[2] === d) s[1] = c; else segs.push([c, c, d]); }
    segs.push([0xFFFF, 0xFFFF, 1]);
    const sc = segs.length, p2 = 2 ** Math.floor(Math.log2(sc)) * 2, sub = B().u16(4, 16 + sc * 8, 0, sc * 2, p2, Math.log2(p2 / 2), sc * 2 - p2);
    segs.forEach(s => sub.u16(s[1])); sub.u16(0); segs.forEach(s => sub.u16(s[0])); segs.forEach(s => sub.u16(s[2])); segs.forEach(() => sub.u16(0));
    const ps = family.replace(/[^A-Za-z0-9]/g, '') || 'MyHandwriting';
    const names = [[1, family], [2, 'Regular'], [3, ps + '-Regular-1'], [4, family], [5, 'Version 1.000'], [6, ps + '-Regular']];
    const nm = B().u16(0, names.length, 6 + names.length * 12), st = B();
    for (const [id, s] of names) { nm.u16(3, 1, 0x409, id, s.length * 2, st.n); for (const c of s.split('')) st.u16(c.charCodeAt(0)); }
    const date = Math.floor(Date.now() / 1000) + 2082844800;
    const T = {
      'GPOS': gpos(sets, (a, b) => flows(a, b) ? 0 : extra(chars[a], chars[b]) + Math.max(...sets[a].flatMap(i => sets[b].map(j => Quality.kern(glyphs[i], glyphs[j])))), N),
      'GSUB': gsub(sets, N),
      'OS/2': B().u16(4, Math.round(maxW / 2), 400, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0).u8(3, 0, 0, 0, 0, 0, 0, 0, 0, 0).u32(3, 0, 0, 0).str('HAND').u16(64, codes[0], codes[codes.length - 1], ASC, -DESC, 0, Math.max(ASC, box[3]), Math.max(DESC, -box[1])).u32(1, 0).u16(400, 690, 0, 32, LOOKBACK + 1),
      'cmap': B().u16(0, 2, 0, 3).u32(20).u16(3, 1).u32(20).add(sub),
      'glyf': G.pad(),
      'head': B().u32(0x10000, 0x10000, 0, 0x5F0F3CF5).u16(3, 1000).u32(0, date, 0, date).u16(...box, 0, 8, 2, 1, 0),
      'hhea': B().u32(0x10000).u16(ASC, -DESC, 0, maxW, box[0], rsb, box[2], 1, 0, 0, 0, 0, 0, 0, 0, N),
      'hmtx': hmtx, 'loca': loca,
      'maxp': B().u32(0x10000).u16(N, maxP, maxC, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0),
      'name': nm.add(st), 'post': B().u32(0x30000, 0).u16(-100, 50).u32(0, 0, 0, 0, 0),
    };
    const tags = Object.keys(T).sort((a, b) => a < b ? -1 : 1), e = Math.floor(Math.log2(tags.length)), r = 2 ** e * 16;
    const sum = a => { let s = 0; for (let i = 0; i < a.length; i += 4) s = s + ((a[i] << 24 | a[i + 1] << 16 | a[i + 2] << 8 | a[i + 3]) >>> 0) >>> 0; return s; };
    const dir = B().u32(0x10000).u16(tags.length, r, e, tags.length * 16 - r), body = B(); let headAt = 0;
    for (const t of tags) {
      const n = T[t].n, at = 12 + tags.length * 16 + body.n; T[t].pad();
      if (t === 'head') headAt = at;
      dir.str(t).u32(sum(T[t].b), at, n); body.add(T[t]);
    }
    const out = new Uint8Array([...dir.b.slice(), ...[]].length + body.n); out.set(dir.b); out.set(body.b, dir.n);
    new DataView(out.buffer).setUint32(headAt + 8, 0xB1B0AFBA - sum(out) >>> 0);
    return out;
  }
  return { build };
})();
