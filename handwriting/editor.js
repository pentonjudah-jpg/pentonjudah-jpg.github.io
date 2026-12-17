// The paper editor. Letters are drawn straight onto the page; a hidden text box handles typing, undo and the clipboard.
const DEFAULTS = { paper: 'college', space: '1', page: 'letter', ink: '#1d2b6b', size: 21, pen: 10, mess: 3, spell: '1', style: 'print' };
const ALIGN = { '⁣': 'c', '⁤': 'r' }, MARK_FOR = { c: '⁣', r: '⁤' }; // invisible marks at the start of a paragraph
const isMark = c => c in ALIGN, plain = t => t.replace(/[⁣⁤]/g, '');
const ta = $('#ta'), pagesEl = $('#pages');
const rand = n => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };

// ---- Papers ----
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
let papers = load('papers', null);
if (!papers) {
  const old = load('text', null); // the single paper from the earlier version
  papers = [{ id: uid(), title: 'My first paper', text: old || '', opts: { ...DEFAULTS, ...load('opts', {}) }, at: Date.now() }];
}
let cur = papers.find(p => p.id === load('paper', '')) || papers[0], opts = cur.opts;
let saveTimer, saveFailed = false;
function keepPapers() { const ok = save('papers', papers) && save('paper', cur.id); if (!ok && !saveFailed) toast('This browser has run out of room to save. Print this paper, or delete an old one.'); saveFailed = !ok; }
const keepSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(keepPapers, 300); };
addEventListener('pagehide', keepPapers);
function listPapers() {
  $('#list').innerHTML = [...papers].sort((a, b) => b.at - a.at).map(p => `<div class="paper ${p === cur ? 'on' : ''}"><button class="pick1" data-open="${p.id}"><b></b><span></span></button>${p === cur ? `<div><button class="link" data-copy="${p.id}">Make a copy</button><button class="link danger" data-del="${p.id}">Delete</button></div>` : ''}</div>`).join('');
  [...papers].sort((a, b) => b.at - a.at).forEach((p, i) => { const el = $$('#list .pick1')[i]; el.children[0].textContent = p.title || 'Untitled'; el.children[1].textContent = plain(p.text).trim().slice(0, 40) || 'Empty'; });
}
function show(p, focus = true) {
  cur = p; opts = cur.opts = { ...DEFAULTS, ...cur.opts }; if (!has(opts.style)) opts.style = has('print') ? 'print' : 'cursive'; $('#o-style').parentNode.hidden = !(has('print') && has('cursive'));
  $('#title').value = cur.title; for (const k in DEFAULTS) $('#o-' + k).value = opts[k];
  ta.value = cur.text; known = null; ta.setSelectionRange(ta.value.length, ta.value.length);
  draw(); listPapers(); keepPapers(); if (focus) ta.focus({ preventScroll: true }); syncCaret();
}
function add(title, text, o) { const p = { id: uid(), title, text, opts: { ...DEFAULTS, ...(o || opts) }, at: Date.now() }; papers.push(p); show(p); scrollTo(0, 0); return p; }
$('#newPaper').onclick = () => { add('Untitled', ''); $('#title').select(); };
$('#firstPaper').onclick = () => location.hash = '#papers';
$('#list').onclick = e => {
  const d = e.target.closest('button')?.dataset; if (!d) return;
  const p = papers.find(p => p.id === (d.open || d.copy || d.del)); if (!p) return;
  if (d.open) { show(p); scrollTo(0, 0); }
  if (d.copy) add(p.title + ' copy', p.text, p.opts);
  if (d.del && confirm(`Delete "${p.title || 'Untitled'}"? You can't undo this.`)) {
    papers = papers.filter(q => q !== p); if (!papers.length) return add('Untitled', ''); show([...papers].sort((a, b) => b.at - a.at)[0]);
  }
};
$('#title').oninput = () => { cur.title = $('#title').value; cur.at = Date.now(); listPapers(); keepSoon(); };
$('#title').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ta.focus(); } };

// ---- Opening a file ----
async function docxText(file) {
  const buf = new Uint8Array(await file.arrayBuffer()), v = new DataView(buf.buffer);
  let e = buf.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw 0;
  let at = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n--;) {
    const len = v.getUint16(at + 28, true), name = new TextDecoder().decode(buf.subarray(at + 46, at + 46 + len));
    if (name === 'word/document.xml') {
      const off = v.getUint32(at + 42, true), size = v.getUint32(at + 20, true), start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), raw = buf.subarray(start, start + size);
      const xml = v.getUint16(at + 10, true) ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : new TextDecoder().decode(raw);
      const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', out = [];
      for (const p of new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagNameNS(W, 'p')) {
        let t = ''; const jc = p.getElementsByTagNameNS(W, 'jc')[0]?.getAttributeNS(W, 'val'), ind = p.getElementsByTagNameNS(W, 'ind')[0];
        for (const el of p.getElementsByTagNameNS(W, '*')) if (el.parentNode.localName === 'r') { if (el.localName === 't') t += el.textContent; if (el.localName === 'tab') t += '\t'; if (el.localName === 'br') t += '\n'; }
        if (t && !t.startsWith('\t') && +ind?.getAttributeNS(W, 'firstLine') > 0) t = '\t' + t;
        out.push((jc === 'center' ? MARK_FOR.c : jc === 'right' || jc === 'end' ? MARK_FOR.r : '') + t);
      }
      return out.join('\n');
    }
    at += 46 + len + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  throw 0;
}
$('#openFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    if (!/\.(docx|txt|md)$/i.test(f.name)) throw 0;
    const t = /\.docx$/i.test(f.name) ? await docxText(f) : await f.text();
    add(f.name.replace(/\.[^.]+$/, ''), t.replace(/\r\n?/g, '\n').replace(/ /g, ' ').replace(/…/g, '...').trimEnd());
  } catch { toast('That file can\'t be opened here. Use a Word (.docx) or text file, or copy the writing and paste it onto the page.'); }
};

// ---- Letter versions ----
// Each character remembers which version it uses, so editing one spot doesn't reshuffle the rest of the page.
let known = null, vers = [], seeds = [], nextSeed = 0;
function remember(text) {
  if (known === null) { vers = Array(text.length).fill(-1); seeds = [...Array(text.length).keys()]; nextSeed = text.length; }
  else if (known !== text) {
    let a = 0, b = 0; const n = Math.min(known.length, text.length);
    while (a < n && known[a] === text[a]) a++;
    while (b < n - a && known[known.length - 1 - b] === text[text.length - 1 - b]) b++;
    const add = text.length - a - b, fill = Array.from({ length: add }, () => nextSeed++);
    vers = vers.slice(0, a).concat(Array(add).fill(-1), vers.slice(known.length - b)); seeds = seeds.slice(0, a).concat(fill, seeds.slice(known.length - b));
  }
  known = text;
  const after = Array(text.length), last = {};
  for (let i = text.length - 1; i >= 0; i--) { const c = SAME[text[i]] || text[i]; after[i] = last[c] ?? -1; if (vers[i] >= 0) last[c] = vers[i]; }
  const prev = {};
  for (let i = 0; i < text.length; i++) {
    const c = SAME[text[i]] || text[i], n = shapes.get(c)?.length; if (!n) continue;
    const p = prev[c] ?? -1;
    if (vers[i] < 0 || vers[i] >= n || (n > 1 && vers[i] === p)) { let v = (p + 1) % n; if (n > 2 && v === after[i]) v = (v + 1) % n; vers[i] = v; }
    prev[c] = vers[i];
  }
}

// ---- Layout ----
let lay = null; // { lines: [{ a, b, page, y, left, items: [{ i, x, w, g }], end }] , W, H, ... }
function layout(text) {
  const [W, H] = opts.page === 'a4' ? [595, 842] : [612, 792], ruled = opts.paper !== 'plain', rule = opts.paper === 'wide' ? 24.75 : 20.25;
  const size = +opts.size, k = size / 1000, mess = +opts.mess, left = ruled ? 96 : 72, width = W - (ruled ? 40 : 72) - left, head = ruled ? 78 : 72, foot = ruled ? 30 : 64;
  const pitch = (ruled ? rule * Math.max(1, Math.ceil(size / (rule * 1.5))) : size * 1.2) * opts.space;
  const first = head + (ruled ? pitch : size), per = Math.max(1, Math.floor((H - foot - first) / pitch) + 1), lines = [], missing = new Set();
  let at = 0;
  for (const para of text.split('\n')) {
    const align = ALIGN[para[0]] || ''; let line = { a: at, items: [] }, x = 0;
    const end = b => {
      const g = line.items.findLast(t => t.g), used = g ? g.x + g.w : 0, n = lines.length;
      line.b = b; line.end = x; line.page = Math.floor(n / per); line.y = first + (n % per) * pitch - (ruled ? 1.5 : 0);
      line.left = left + (align === 'c' ? (width - used) / 2 : align === 'r' ? width - used : 0); lines.push(line);
    };
    let i = 0;
    while (i < para.length) {
      const c = para[i];
      if (isMark(c) || /\s/.test(c)) { const w = isMark(c) ? 0 : c === '\t' ? 36 : SPACE * k * (1 + rand(seeds[at + i]) * .03 * mess); line.items.push({ i: at + i, x, w }); x += w; i++; continue; }
      const word = [], shapesIn = [], from = i; let w = 0;
      for (; i < para.length && !/\s/.test(para[i]) && !isMark(para[i]); i++) { const ch = SAME[para[i]] || para[i], g = shapes.get(ch)?.[vers[at + i]]; if (!g) missing.add(ch); shapesIn.push(g || null); }
      compose(shapesIn).forEach((t, n, all) => { word.push({ i: at + from + n, x: t.x * k, w: (n === all.length - 1 && t.g ? t.g.w : t.w) * k, g: t.g, join: t.join }); }); { const l = word[word.length - 1]; w = l.x + l.w; }
      if (x + w > width && line.items.some(t => t.g)) { end(word[0].i); line = { a: word[0].i, items: [] }; x = 0; }
      let base = x;
      for (const t of word) {
        if (base + t.x + t.w > width && t.x + base > 0 && line.items.length) { x = base + t.x; end(t.i); line = { a: t.i, items: [] }; base = -t.x; }
        t.x += base; line.items.push(t); x = t.x + t.w;
      }
    }
    at += para.length; end(at); at++;
  }
  return { lines, W, H, per, size, k, mess, ruled, rule, head, foot, pitch, missing, count: Math.floor((lines.length - 1) / per) + 1 };
}
// Where a letter lands: a touch of natural wobble, gentler in cursive so the joins stay smooth.
const place = (t, x, y, mess, size) => { const s = seeds[t.i], calm = opts.style === 'cursive' ? .55 : 1; return { x, y: y + rand(s * 3 + 1) * mess * size * .0045 * calm, r: rand(s * 7 + 2) * mess * .35 * calm }; };
const glyphUse = (t, at, k) => `<use href="#g${t.g.id}" transform="translate(${at.x.toFixed(2)} ${at.y.toFixed(2)}) rotate(${at.r.toFixed(2)}) scale(${k} ${-k})"/>`;
function joinPath(j, a, b, k) { // the line between two letters, following wherever each one landed
  const spin = (at, p) => { const r = at.r * Math.PI / 180, x = p[0] * k, y = -p[1] * k; return [at.x + x * Math.cos(r) - y * Math.sin(r), at.y + x * Math.sin(r) + y * Math.cos(r)]; }, [p, q, r, s] = j.curve, back = v => [v[0] - j.D, v[1]];
  const pt = v => v[0].toFixed(2) + ' ' + v[1].toFixed(2); return `<path d="M${pt(spin(a, p))}C${pt(spin(a, q))} ${pt(spin(b, back(r)))} ${pt(spin(b, back(s)))}" fill="none" stroke-width="${((j.pen + +opts.pen) * k).toFixed(2)}" stroke-linecap="round"/>`;
}
let svgs = [];
function paint() {
  const { W, H, ruled, rule, head, foot, size, k, mess, count } = lay, byPage = Array.from({ length: count }, () => []);
  lay.lines.forEach((l, n) => byPage[l.page].push([l, n]));
  return byPage.map((ls, p) => {
    let o = '';
    if (ruled) { for (let y = head + rule; y < H - foot + 1; y += rule) o += `<path d="M0 ${y.toFixed(2)}H${W}" stroke="#b5d0ea" stroke-width=".7"/>`; o += `<path d="M86 0V${H}" stroke="#eba3b0" stroke-width=".8"/>`; }
    o += `<g fill="${opts.ink}" stroke="${opts.ink}" stroke-width="${opts.pen}" stroke-linejoin="round">`;
    for (const [l, n] of ls) { const tilt = rand(n + 5) * mess * .00035; const spots = l.items.map(t => t.g && place(t, l.left + t.x, l.y + t.x * tilt, mess, size)); l.items.forEach((t, n) => { if (!t.g) return; o += glyphUse(t, spots[n], k); if (t.join && spots[n + 1]) o += joinPath(t.join, spots[n], spots[n + 1], k); }); }
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Page ${p + 1}">${o}</g></svg>`;
  });
}
function draw() {
  if (fontChanged || shown !== opts.style) drawDefs(opts.style);
  remember(ta.value); lay = layout(ta.value);
  const now = paint();
  while (pagesEl.children.length > now.length) pagesEl.lastChild.remove();
  now.forEach((s, i) => {
    let el = pagesEl.children[i];
    if (!el) { el = document.createElement('div'); el.className = 'page'; el.innerHTML = '<div class="ink"></div><svg class="spell"></svg><svg class="marks"></svg>'; pagesEl.append(el); svgs[i] = ''; }
    if (svgs[i] !== s) el.firstChild.innerHTML = s;
    el.lastChild.setAttribute('viewBox', `0 0 ${lay.W} ${lay.H}`); el.children[1].setAttribute('viewBox', `0 0 ${lay.W} ${lay.H}`);
  });
  svgs = now; pagesEl.classList.toggle('empty', !plain(ta.value));
  const m = $('#missing'), list = [...lay.missing]; m.hidden = !list.length;
  m.textContent = list.length ? `Not in your font yet: ${list.slice(0, 20).join(' ')}. Scan those sheets to add them.` : '';
}

// ---- Caret and selection ----
const xOf = (l, i) => { const t = l.items.find(t => t.i === i); return l.left + (t ? t.x : l.end); };
const lineOf = i => { let n = 0; while (n + 1 < lay.lines.length && lay.lines[n + 1].a <= i) n++; return n; };
let anchor = 0, focusAt = 0, goalX = null, lastKey = '';
const readSel = () => { const back = ta.selectionDirection === 'backward'; anchor = back ? ta.selectionEnd : ta.selectionStart; focusAt = back ? ta.selectionStart : ta.selectionEnd; };
const setSel = (a, f) => { ta.setSelectionRange(Math.min(a, f), Math.max(a, f), f < a ? 'backward' : 'forward'); syncCaret(); };
function syncCaret(reveal) {
  if (!lay) return; underline();
  const was = focusAt; readSel();
  if (anchor === focusAt && isMark(ta.value[focusAt])) { // never rest in front of an invisible mark
    const to = was === focusAt + 1 && lastKey === 'ArrowLeft' && focusAt > 0 ? focusAt - 1 : focusAt + 1;
    ta.setSelectionRange(to, to); anchor = focusAt = to;
  }
  const s = ta.selectionStart, e = ta.selectionEnd, n = lineOf(focusAt), l = lay.lines[n], h = lay.size * 1.05, out = Array(lay.count).fill('');
  if (s !== e) for (let i = lineOf(s); i <= lineOf(e); i++) { const q = lay.lines[i], x0 = xOf(q, Math.max(s, q.a)), x1 = e > q.b || (e === q.b && i < lineOf(e)) ? q.left + q.end + (q.end ? 0 : 5) : xOf(q, e); out[q.page] += `<rect class="sel" x="${x0}" y="${q.y - h * .78}" width="${Math.max(0, x1 - x0)}" height="${h * 1.1}"/>`; }
  else out[l.page] += `<rect class="caret" x="${xOf(l, focusAt) - .5}" y="${l.y - h * .74}" width="1.5" height="${h}"/>`;
  [...pagesEl.children].forEach((el, i) => { if (el.lastChild.innerHTML !== out[i]) el.lastChild.innerHTML = out[i] || ''; });
  const r = pagesEl.children[l.page].getBoundingClientRect(), z = r.width / lay.W, box = ta.parentNode.getBoundingClientRect(), cy = r.top + l.y * z;
  ta.style.left = Math.max(0, r.left - box.left + xOf(l, focusAt) * z) + 'px'; ta.style.top = cy - box.top - h * z * .8 + 'px';
  if (reveal) { const top = $('.tools').getBoundingClientRect().bottom + h * z, low = innerHeight - 40; if (cy < top) scrollBy(0, cy - top - 20); else if (cy > low) scrollBy(0, cy - low + 60); }
  const a = ALIGN[ta.value[ta.value.lastIndexOf('\n', focusAt - 1) + 1]] || ''; $$('[data-align]').forEach(b => b.setAttribute('aria-pressed', b.dataset.align === a));
}
function indexAt(page, x, y) {
  const on = lay.lines.map((l, n) => [l, n]).filter(([l]) => l.page === page); let l = on[0][0];
  for (const [q] of on) if (Math.abs(q.y - lay.size * .25 - y) < Math.abs(l.y - lay.size * .25 - y)) l = q;
  return inLine(l, x);
}
function inLine(l, x) {
  for (const t of l.items) if (!isMark(ta.value[t.i]) && x < l.left + t.x + t.w / 2) return t.i;
  const next = lay.lines[lay.lines.indexOf(l) + 1]; return next && next.a === l.b ? Math.max(l.a, l.b - 1) : l.b; // a wrapped line ends before its last space
}
const hit = e => {
  const els = [...pagesEl.children]; let p = els.findIndex(el => e.clientY <= el.getBoundingClientRect().bottom); if (p < 0) p = els.length - 1;
  const r = els[p].getBoundingClientRect(); return indexAt(p, (e.clientX - r.left) / r.width * lay.W, (e.clientY - r.top) / r.height * lay.H);
};
let drag = null;
const span = (i, d) => {
  const v = ta.value; if (d < 2) return [i, i];
  const ok = d === 2 ? c => c !== undefined && /[^\s⁣⁤]/.test(c) : c => c !== undefined && c !== '\n'; let a = i, b = i;
  while (ok(v[a - 1])) a--; while (ok(v[b])) b++; return [a, b];
};
pagesEl.addEventListener('mousedown', e => {
  if (e.button) return; e.preventDefault(); ta.focus({ preventScroll: true }); goalX = null; lastKey = '';
  const i = hit(e), d = Math.min(3, e.detail || 1); typing = false; hideFix();
  if (e.shiftKey) { readSel(); drag = { d: 1, a: anchor, b: anchor }; setSel(anchor, i); } else { const [a, b] = span(i, d); drag = { d, a, b }; setSel(a, b); }
});
addEventListener('mousemove', e => { if (!drag || !(e.buttons & 1)) return; const [a, b] = span(hit(e), drag.d); a < drag.a ? setSel(drag.b, a) : setSel(drag.a, b); });
addEventListener('mouseup', () => drag = null);

ta.addEventListener('keydown', e => {
  lastKey = e.key; if (/^(Arrow|Home|End|Page|Escape)/.test(e.key)) { typing = false; hideFix(); } const cmd = e.metaKey || e.ctrlKey, go = i => { e.preventDefault(); readSel(); setSel(e.shiftKey ? anchor : i, i); syncCaret(true); };
  if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !cmd && !e.altKey) {
    readSel(); const n = lineOf(focusAt), l = lay.lines[n], to = lay.lines[n + (e.key === 'ArrowUp' ? -1 : 1)], x = goalX ?? xOf(l, focusAt);
    go(to ? inLine(to, x) : e.key === 'ArrowUp' ? 0 : ta.value.length); goalX = x; return;
  }
  goalX = null;
  const l = () => { readSel(); return lay.lines[lineOf(focusAt)]; };
  if (e.key === 'Home' || (e.metaKey && e.key === 'ArrowLeft')) return go(l().a);
  if (e.key === 'End' || (e.metaKey && e.key === 'ArrowRight')) return go(inLine(l(), Infinity));
  if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); put('\t'); }
  if (e.key === 'Escape') ta.blur();
  requestAnimationFrame(() => syncCaret(true));
});
const put = t => { if (!document.execCommand(t ? 'insertText' : 'delete', false, t)) { ta.setRangeText(t, ta.selectionStart, ta.selectionEnd, 'end'); changed(); } };
function changed() { typing = true; if (fixing) setFixing(false); hideFix(); cur.text = ta.value; cur.at = Date.now(); draw(); syncCaret(true); keepSoon(); clearTimeout(changed.t); changed.t = setTimeout(() => { listPapers(); remind('paper'); }, 400); }
ta.addEventListener('input', changed);
document.addEventListener('selectionchange', () => { if (document.activeElement === ta && !drag && (ta.selectionStart !== Math.min(anchor, focusAt) || ta.selectionEnd !== Math.max(anchor, focusAt))) syncCaret(); });
for (const ev of ['copy', 'cut']) ta.addEventListener(ev, e => { const t = ta.value.slice(ta.selectionStart, ta.selectionEnd); if (!t) return; e.preventDefault(); e.clipboardData.setData('text/plain', plain(t)); if (ev === 'cut') put(''); });
ta.addEventListener('focus', () => pagesEl.classList.add('live')); ta.addEventListener('blur', () => pagesEl.classList.remove('live'));
addEventListener('resize', () => { if (!$('#papers').hidden) syncCaret(); });

// ---- Toolbar ----
$$('[data-align]').forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = () => {
  ta.focus({ preventScroll: true }); let s = ta.selectionStart, e = ta.selectionEnd; const starts = [ta.value.lastIndexOf('\n', s - 1) + 1];
  for (let i = s; i < e - 1; i++) if (ta.value[i] === '\n') starts.push(i + 1);
  for (const p of starts.reverse()) { const had = isMark(ta.value[p]), want = MARK_FOR[b.dataset.align] || ''; if (!had && !want) continue; ta.setSelectionRange(p, p + had); put(want); const d = want.length - had; if (p <= s) s = Math.max(p, s + d); e = Math.max(s, e + d); }
  setSel(s, e);
}; });
for (const k in DEFAULTS) $('#o-' + k).oninput = e => { opts[k] = e.target.value; cur.at = Date.now(); draw(); syncCaret(); keepSoon(); };
document.addEventListener('mousedown', e => { if (!e.target.closest('#more')) $('#more').open = false; });
$('#print').onclick = () => { draw(); printSVGs(svgs, opts.page); };
// Cmd+P works too: it prints the open paper, or the sheets while you're making your font.
addEventListener('beforeprint', () => {
  if (!ready) $('#printout').innerHTML = $('#papers').hidden ? sheetPages(picked()).join('') : svgs.join('');
  ready = false;
});
function openEditor() { $('#papers').hidden = false; loadWords(); backedUp(); show(cur, innerWidth > 800); }

// ---- Spell check: a word list that comes with the page, so nothing you write is sent anywhere ----
let rank = null, typing = false, wrong = []; // rank: word -> how common it is, 0 is most common
let okWords = new Set(load('okwords', []));
async function loadWords() {
  if (rank) return; rank = new Map();
  try { const t = await (await fetch('words.txt?v=6')).text(); t.split('\n').forEach((l, i) => l.split(' ').forEach(w => rank.set(w, i))); underline(); } catch { rank = null; }
}
const bare = w => w.replace(/\u2019/g, '\'').toLowerCase();
const isWord = w => rank.has(w) || okWords.has(w) || (w.endsWith('\'s') && (rank.has(w.slice(0, -2)) || okWords.has(w.slice(0, -2)))) || (w.endsWith('s\'') && rank.has(w.slice(0, -1)));
function near1(w) { const A = 'abcdefghijklmnopqrstuvwxyz\'', out = []; for (let i = 0; i <= w.length; i++) { const a = w.slice(0, i), b = w.slice(i); if (b) out.push(a + b.slice(1)); if (b.length > 1) out.push(a + b[1] + b[0] + b.slice(2)); for (const c of A) { if (b) out.push(a + c + b.slice(1)); out.push(a + c + b); } } return out; }
const tips = new Map();
function suggest(word) {
  const w = bare(word); if (tips.has(w)) return tips.get(w);
  const found = new Map(), swap = [...w].sort().join(''), add = (s, far) => { if (s !== w && rank.has(s) && !found.has(s)) found.set(s, far * 4 + rank.get(s) + (s[0] === w[0] ? 0 : 2.5) + (s.length === 1 ? 5 : 0) - (s.length === w.length && [...s].sort().join('') === swap ? 1.2 : 0) - (s.replace(/(.)\1/g, '$1') === w.replace(/(.)\1/g, '$1') ? 3 : 0)); };
  const one = near1(w); one.forEach(s => add(s, 1));
  for (const s of one) if (s.replace('\'', '') === w && rank.has(s)) found.set(s, -1); // a forgotten apostrophe
  const two = { alot: 'a lot', aswell: 'as well', infact: 'in fact', atleast: 'at least', eachother: 'each other', noone: 'no one', incase: 'in case' }[w]; if (two) found.set(two, -2);
  for (let i = 1; i < w.length; i++) { const a = w.slice(0, i), b = w.slice(i); if (!found.has(a + ' ' + b) && rank.get(a) <= 1 && rank.get(b) <= 1 && (a.length > 1 || 'ai'.includes(a)) && (b.length > 1 || 'ai'.includes(b))) found.set(a + ' ' + b, 4.5); }
  if (found.size < 3 && w.length > 3 && w.length < 15) for (const s of new Set(one)) near1(s).forEach(t => add(t, 2));
  const out = [...found].sort((a, b) => a[1] - b[1]).slice(0, 4).map(x => x[0]); tips.set(w, out); return out;
}
function findWrong(text) {
  const out = [];
  for (const m of text.matchAll(/[\p{L}\p{N}]+(?:['\u2019][\p{L}]+)*['\u2019]?/gu)) {
    let w = m[0]; if (!/^[A-Za-z'\u2019]+$/.test(w)) continue;
    let lw = bare(w); if (lw.endsWith('\'') && !lw.endsWith('s\'')) { w = w.slice(0, -1); lw = lw.slice(0, -1); }
    if (lw.length < 2 || isWord(lw) || isWord(lw.replace(/'$/, '')) || (w.length > 1 && w === w.toUpperCase())) continue;
    if (/^[A-Z]/.test(w)) { const before = text.slice(0, m.index).trimEnd(); if (before && !/[.!?\n\u2063\u2064]["')\u201d]?$/.test(before) && !/\n[\s"'\u2063\u2064]*$/.test(text.slice(0, m.index))) continue; if (!near1(lw).some(s => rank.get(s) < 4)) continue; } // probably a name
    out.push({ a: m.index, b: m.index + w.length, w });
  }
  return out;
}
let checkedText = null;
function underline() {
  if (!lay) return; const on = opts.spell !== '0' && rank?.size;
  if (!on) wrong = []; else if (checkedText !== ta.value) wrong = findWrong(ta.value); checkedText = on ? ta.value : null;
  const show = wrong.filter(q => !(typing && ta.selectionStart === q.b)), out = Array(lay.count).fill('');
  for (const q of show) { const l = lay.lines[lineOf(q.a)], end = l.items.find(t => t.i === Math.min(q.b, l.b) - 1); if (end) { const x0 = l.left + l.items.find(t => t.i === q.a).x, x1 = l.left + end.x + end.w; let d = `M${x0.toFixed(1)} ${(l.y + 3).toFixed(1)}`; for (let x = x0, k = 0; x < x1; x += 2.5, k++) d += `l2.5 ${k % 2 ? 2 : -2}`; out[l.page] += `<path d="${d}"/>`; } }
  [...pagesEl.children].forEach((el, i) => { if (el.children[1].dataset.d !== out[i]) { el.children[1].innerHTML = out[i] || ''; el.children[1].dataset.d = out[i] || ''; } });
  $('#spell').hidden = !show.length; $('#spell').textContent = `Check spelling (${show.length})`;
}
const hideFix = () => $('#fix').hidden = true;
function showFix(q) {
  const l = lay.lines[lineOf(q.a)], r = pagesEl.children[l.page].getBoundingClientRect(), z = r.width / lay.W, box = ta.parentNode.getBoundingClientRect(), f = $('#fix'), list = suggest(q.w);
  f.innerHTML = (list.length ? list.map(() => '<button class="tip"></button>').join('') : '<p>No suggestions</p>') + '<button class="keepword">Keep it as it is</button>';
  f.querySelectorAll('.tip').forEach((b, i) => { const t = /^[A-Z]/.test(q.w) || /^i'/.test(list[i]) ? list[i][0].toUpperCase() + list[i].slice(1) : list[i]; b.textContent = t; b.onclick = () => { hideFix(); ta.focus({ preventScroll: true }); ta.setSelectionRange(q.a, q.b); put(t); typing = false; syncCaret(); }; });
  f.querySelector('.keepword').onclick = () => { okWords.add(bare(q.w)); save('okwords', [...okWords]); checkedText = null; hideFix(); underline(); ta.focus({ preventScroll: true }); };
  f.hidden = false; f.style.left = Math.max(8, Math.min(box.width - f.offsetWidth - 8, r.left - box.left + xOf(l, q.a) * z)) + 'px'; f.style.top = r.top - box.top + (l.y + lay.size * .5) * z + 'px';
}
pagesEl.addEventListener('click', e => { if (fixing) return pickGap(ta.selectionStart); if (e.detail !== 1 || ta.selectionStart !== ta.selectionEnd) return; const i = ta.selectionStart, q = wrong.find(q => i >= q.a && i <= q.b); if (q) showFix(q); });
$('#spell').onclick = () => { typing = false; const i = ta.selectionStart, q = wrong.find(q => q.a > i) || wrong[0]; if (!q) return; ta.focus({ preventScroll: true }); setSel(q.a, q.a); syncCaret(true); showFix(q); };
document.addEventListener('mousedown', e => { if (!e.target.closest('#fix, #pages, #spell')) hideFix(); });

// ---- Fixing the space between two letters ----
let fixing = false, gap = null; // gap: where the pair being fixed starts
function setFixing(on) { fixing = on; gap = null; hideFix(); $('#gapfix').setAttribute('aria-pressed', on); pagesEl.classList.toggle('fixing', on); if (on) toast('Click between two letters that look wrong.'); else toastOff(); }
$('#gapfix').onclick = () => setFixing(!fixing);
const shapeAt = i => { const c = ta.value[i]; return c && shapes.get(SAME[c] || c) ? SAME[c] || c : null; };
function pickGap(i) { // i is the spot nearest the click, between two letters
  if (!shapeAt(i - 1) || !shapeAt(i)) { if (shapeAt(i) && shapeAt(i + 1)) i++; else if (shapeAt(i - 1) && shapeAt(i - 2)) i--; else return toast('Click between two letters in the same word.'); }
  gap = i - 1; showGap();
}
function showGap() {
  const pair = shapeAt(gap) + shapeAt(gap + 1), key = opts.style + ':' + pair, f = $('#fix'); setSel(gap, gap + 2);
  f.innerHTML = '<p class="pair"></p><div class="row"><button data-by="-1">Closer</button><button data-by="1">Farther</button></div><button data-by="0">Put it back</button><button data-by="done">Done</button>';
  f.querySelector('.pair').textContent = `Changes every \u201c${pair}\u201d`; f.querySelector('[data-by="0"]').hidden = !nudges[key]; f.hidden = false;
  const l = lay.lines[lineOf(gap)], r = pagesEl.children[l.page].getBoundingClientRect(), z = r.width / lay.W, box = ta.parentNode.getBoundingClientRect();
  f.style.left = Math.max(8, Math.min(box.width - f.offsetWidth - 8, r.left - box.left + xOf(l, gap) * z - f.offsetWidth / 2)) + 'px'; f.style.top = r.top - box.top + (l.y + lay.size * .5) * z + 'px';
  f.onclick = e => {
    const by = e.target.dataset.by; if (by === undefined || gap === null) return; if (by === 'done') return setFixing(false);
    const v = by === '0' ? 0 : Math.max(-240, Math.min(240, (nudges[key] || 0) + by * 14)); if (v) nudges[key] = v; else delete nudges[key];
    save('nudges', nudges); pulls.clear(); draw(); showGap(); if (by !== '0') f.querySelector(`[data-by="${by}"]`).focus();
  };
}
addEventListener('keydown', e => { if (e.key === 'Escape' && fixing) setFixing(false); });

// ---- A nudge to back up, after finishing a font or writing a lot ----
function remind(kind) {
  const last = load('backup', 0), quiet = Date.now() - load('later', 0) < 864e5, made = load('fontat', 1); if (quiet || !any() || !$('#remind').hidden) return;
  if (kind === 'font' ? made <= last : !(cur.at > last && Date.now() - last > 864e5 && plain(cur.text).split(/\s+/).length >= 150)) return;
  $('#remind p').textContent = kind === 'font' ? 'Your font is finished. Save a backup so you can\'t lose it.' : 'You\'ve written a lot. Save a backup so you can\'t lose it.'; $('#remind').hidden = false;
}
$('#remind').onclick = e => { const b = e.target.closest('button'); if (!b) return; $('#remind').hidden = true; if (b.dataset.backup === undefined) save('later', Date.now()); };

// ---- Heading ----
$('#heading').onclick = () => {
  const h = load('heading', {}); for (const k of ['name', 'teacher', 'class']) $('#h-' + k).value = h[k] || '';
  $('#h-date').value = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }); $('#h-side').value = h.side === 'r' ? 'r' : 'l';
  const has = cur.head && ta.value.startsWith(cur.head); $('#h-add').textContent = has ? 'Update heading' : 'Add heading'; $('#h-remove').hidden = !has; $('#headbox').showModal();
};
function setHeading(text) {
  const old = cur.head && ta.value.startsWith(cur.head) ? cur.head.length : 0, stay = Math.max(0, ta.selectionStart - old);
  $('#headbox').close(); ta.focus({ preventScroll: true }); cur.head = text; ta.setSelectionRange(0, old); if (old || text) put(text); typing = false; setSel(text.length + stay, text.length + stay); keepPapers(); scrollTo(0, 0);
}
$('#headform').onsubmit = e => {
  e.preventDefault(); const v = k => $('#h-' + k).value.trim(), side = v('side'); save('heading', { name: v('name'), teacher: v('teacher'), class: v('class'), side });
  const lines = ['name', 'teacher', 'class', 'date'].map(v).filter(Boolean); if (!lines.length) return $('#headbox').close();
  setHeading(lines.map(t => (side === 'r' ? MARK_FOR.r : '') + t).join('\n') + '\n');
};
$('#h-remove').onclick = () => setHeading('');

// ---- Backup: one file with the font and every paper ----
function backedUp() { const t = load('backup', 0); $('#backed').textContent = t ? `Last backup ${new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : 'Not backed up yet'; }
function saveBackup() {
  keepPapers(); const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'handwritten', version: 1, glyphs: fonts.print, cursive: fonts.cursive, papers, okWords: [...okWords], nudges, heading: load('heading', {}) })], { type: 'application/json' }));
  a.download = `Handwritten backup ${day}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); save('backup', Date.now()); backedUp(); toast('Backup saved to your downloads. Keep it somewhere safe, like Google Drive.');
}
// Only take what we recognise from a file, so a damaged or tampered one can't break the page.
function readBackup(d) {
  if (d?.app !== 'handwritten' || typeof d.glyphs !== 'object') throw 0;
  const num = n => Number.isFinite(n) && Math.abs(n) < 20000, read = from => { const font = {};
  for (const ch of ALL) if (Array.isArray(from?.[ch])) font[ch] = [0, 1, 2].map(v => { const g = from[ch][v]; return g && num(g.w) && Array.isArray(g.c) && g.c.length && g.c.every(c => Array.isArray(c) && c.length >= 6 && c.length % 2 === 0 && c.every(num)) ? { w: g.w, c: g.c, ...(g.ok ? { ok: 1 } : {}) } : null; }); return font; }, font = read(d.glyphs), cursive = read(d.cursive);
  const list = (Array.isArray(d.papers) ? d.papers : []).filter(p => p && typeof p.text === 'string').map(p => {
    const o = {}; for (const k in DEFAULTS) { const el = $('#o-' + k), v = String(p.opts?.[k] ?? DEFAULTS[k]); o[k] = el.options ? ([...el.options].some(x => x.value === v) ? v : DEFAULTS[k]) : num(+v) ? Math.max(+el.min, Math.min(+el.max, +v)) : DEFAULTS[k]; }
    return { id: /^[a-z0-9]{1,40}$/.test(p.id) ? p.id : uid(), title: String(p.title ?? 'Untitled').slice(0, 80), text: p.text, at: num(p.at / 1e9) ? p.at : Date.now(), opts: o, ...(typeof p.head === 'string' ? { head: p.head } : {}) };
  });
  const s = x => typeof x === 'string' ? x.slice(0, 80) : '', h = d.heading || {};
  const nudged = {}; for (const [k, v] of Object.entries(d.nudges || {})) if (/^(print|cursive):..$/u.test(k) && num(v) && Math.abs(v) <= 240) nudged[k] = v;
  return { font, cursive, nudged, list, words: (Array.isArray(d.okWords) ? d.okWords : []).filter(w => typeof w === 'string').slice(0, 5000), heading: { name: s(h.name), teacher: s(h.teacher), class: s(h.class), side: h.side === 'r' ? 'r' : 'l' } };
}
async function openBackup(e) {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; let b;
  try { b = readBackup(JSON.parse(await f.text())); } catch { return toast('That isn\'t a Handwritten backup. Look for a file named Handwritten backup in your downloads.'); }
  const full = f => Object.values(f).flat().filter(Boolean).length, letters = full(b.font) + full(b.cursive);
  for (const [k, f] of [['print', b.font], ['cursive', b.cursive]]) if (full(f) && (!has(k) || JSON.stringify(f) === JSON.stringify(fonts[k]) || confirm(`Replace the ${k} font in this browser with the one in the backup? Your papers here will be kept.`))) { fonts[k] = f; save(KEY[k], f); fontChanged = true; }
  if (!style || !has(style)) { style = has('print') ? 'print' : has('cursive') ? 'cursive' : style; if (style) save('picked', style); } if (style) setStyle(style);
  if (papers.length === 1 && !plain(papers[0].text).trim() && b.list.length) papers = [];
  for (const p of b.list) { const i = papers.findIndex(q => q.id === p.id); if (i < 0) papers.push(p); else if (p.at > papers[i].at) papers[i] = p; }
  if (!papers.length) papers = [{ id: uid(), title: 'My first paper', text: '', opts: { ...DEFAULTS }, at: Date.now() }];
  Object.assign(nudges, b.nudged); save('nudges', nudges); pulls.clear(); b.words.forEach(w => okWords.add(w)); save('okwords', [...okWords]); if (!load('heading', null)) save('heading', b.heading);
  cur = papers.find(p => p.id === cur.id) || [...papers].sort((a, b) => b.at - a.at)[0]; opts = cur.opts; keepPapers(); checkedText = null;
  toast(`Backup opened: ${b.list.length} paper${b.list.length === 1 ? '' : 's'}${letters ? ' and your font' : ''}.`); location.hash === '#papers' ? route() : location.hash = any() ? '#papers' : '#make/3';
}
$$('[data-backup]').forEach(b => b.onclick = saveBackup); $$('[data-restore]').forEach(i => i.onchange = openBackup);

// ---- Google Docs: it can't load personal fonts, so the writing goes over as a picture ----
function pagePicture(p, withPaper) {
  const ls = lay.lines.filter(l => l.page === p && l.items.some(t => t.g)), left = opts.paper === 'plain' ? 72 : 96, wide = lay.W - (opts.paper === 'plain' ? 72 : 40) - left;
  const box = withPaper || !ls.length ? [0, 0, lay.W, lay.H] : [left - 4, ls[0].y - lay.size * 1.05, wide + 8, ls[ls.length - 1].y - ls[0].y + lay.size * 1.65];
  const doc = new DOMParser().parseFromString(svgs[p], 'text/html').querySelector('svg'), used = new Set([...doc.querySelectorAll('use')].map(u => u.getAttribute('href').slice(1)));
  const paths = [...used].map(id => document.getElementById(id).outerHTML).join(''), Z = 3;
  const inner = withPaper ? `<rect width="${lay.W}" height="${lay.H}" fill="#fff"/>${doc.innerHTML}` : doc.querySelector('g').outerHTML;
  const src = `<svg xmlns="http://www.w3.org/2000/svg" width="${box[2] * Z}" height="${box[3] * Z}" viewBox="${box.join(' ')}"><defs>${paths}</defs>${inner}</svg>`;
  return new Promise((ok, no) => {
    const im = new Image(), url = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml' }));
    im.onload = () => { const c = document.createElement('canvas'); c.width = Math.round(box[2] * Z); c.height = Math.round(box[3] * Z); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); c.toBlob(b => b ? ok(b) : no(), 'image/png'); };
    im.onerror = no; im.src = url;
  });
}
$('#gdocs').onclick = () => {
  draw(); const has = !!plain(ta.value).trim();
  $('#gd-pages').innerHTML = has ? svgs.map((_, i) => `<button class="btn blue" data-page="${i}">${svgs.length > 1 ? `Copy page ${i + 1}` : 'Copy my writing'}</button>`).join('') : '<p>This paper is empty. Close this and write something first.</p>';
  $('#gd').showModal();
};
$('#gd-pages').onclick = async e => {
  const b = e.target.closest('[data-page]'); if (!b) return; const p = +b.dataset.page, pic = pagePicture(p, $('#gd-lines').checked);
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': pic })]); $$('#gd-pages .btn').forEach(x => x.classList.remove('did')); b.classList.add('did'); b.textContent = svgs.length > 1 ? `Page ${p + 1} copied` : 'Copied'; }
  catch { // no clipboard access: hand over a file instead
    const a = document.createElement('a'); a.href = URL.createObjectURL(await pic); a.download = `${cur.title || 'My paper'} page ${p + 1}.png`; a.click(); b.textContent = 'Saved as a picture. Drag it into your doc';
  }
};
$('#toDocs').onclick = () => { location.hash = '#papers'; toast('Write your paper here, then click Google Docs at the top.'); };

// One line of writing in the new font, for the finished step.
function inkLine(...texts) {
  const turn = {}; let wide = 0, o = '';
  texts.forEach((text, n) => {
    const y = n * 1300; let x = 0; o += `<path d="M-9999 ${y}H99999" stroke="#b5d0ea" stroke-width="8"/>`;
    for (const word of text.split(' ')) {
      const set = compose([...word].map(c => { const v = shapes.get(c); return v ? v[turn[c] = ((turn[c] ?? -1) + 1) % v.length] : null; }));
      set.forEach(t => { if (!t.g) return; o += `<use href="#g${t.g.id}" transform="translate(${x + t.x} ${y}) scale(1 -1)"/>`; if (t.join) o += `<path d="${'M' + t.join.curve.map(p => `${p[0] + x + t.x} ${y - p[1]}`).join(' ').replace(/^(\S+ \S+) /, '$1C')}" fill="none" stroke="#1d2b6b" stroke-width="${t.join.pen}" stroke-linecap="round"/>`; });
      const l = set[set.length - 1]; x += l.x + (l.g ? l.g.w : 0) + SPACE;
    }
    wide = Math.max(wide, x);
  });
  return `<svg viewBox="-20 -860 ${wide + 40} ${texts.length * 1300}" role="img" aria-label="${texts.join(' ')}" fill="#1d2b6b">${o}</svg>`;
}

addEventListener('hashchange', route);
drawSheets(); route();
