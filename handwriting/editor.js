// The paper editor. Letters are drawn straight onto the page; a hidden text box handles typing, undo and the clipboard.
const DEFAULTS = { paper: 'college', space: '1', page: 'letter', ink: '#1d2b6b', size: 21, pen: 10, mess: 3 };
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
  cur = p; opts = cur.opts = { ...DEFAULTS, ...cur.opts };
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
      const word = []; let w = 0;
      for (; i < para.length && !/\s/.test(para[i]) && !isMark(para[i]); i++) {
        const ch = SAME[para[i]] || para[i], list = shapes.get(ch), g = list?.[vers[at + i]];
        if (!g) missing.add(ch);
        const cw = g ? g.w * k : SPACE * k; word.push({ i: at + i, x: w, w: cw, g }); w += cw;
      }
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
const glyphUse = (t, x, y, k, mess, size) => { const s = seeds[t.i]; return `<use href="#g${t.g.id}" transform="translate(${x.toFixed(2)} ${(y + rand(s * 3 + 1) * mess * size * .0045).toFixed(2)}) rotate(${(rand(s * 7 + 2) * mess * .35).toFixed(2)}) scale(${k} ${-k})"/>`; };
let svgs = [];
function paint() {
  const { W, H, ruled, rule, head, foot, size, k, mess, count } = lay, byPage = Array.from({ length: count }, () => []);
  lay.lines.forEach((l, n) => byPage[l.page].push([l, n]));
  return byPage.map((ls, p) => {
    let o = '';
    if (ruled) { for (let y = head + rule; y < H - foot + 1; y += rule) o += `<path d="M0 ${y.toFixed(2)}H${W}" stroke="#b5d0ea" stroke-width=".7"/>`; o += `<path d="M86 0V${H}" stroke="#eba3b0" stroke-width=".8"/>`; }
    o += `<g fill="${opts.ink}" stroke="${opts.ink}" stroke-width="${opts.pen}" stroke-linejoin="round">`;
    for (const [l, n] of ls) { const tilt = rand(n + 5) * mess * .00035; for (const t of l.items) if (t.g) o += glyphUse(t, l.left + t.x, l.y + t.x * tilt, k, mess, size); }
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Page ${p + 1}">${o}</g></svg>`;
  });
}
function draw() {
  if (fontChanged) drawDefs();
  remember(ta.value); lay = layout(ta.value);
  const now = paint();
  while (pagesEl.children.length > now.length) pagesEl.lastChild.remove();
  now.forEach((s, i) => {
    let el = pagesEl.children[i];
    if (!el) { el = document.createElement('div'); el.className = 'page'; el.innerHTML = '<div class="ink"></div><svg class="marks"></svg>'; pagesEl.append(el); svgs[i] = ''; }
    if (svgs[i] !== s) el.firstChild.innerHTML = s;
    el.lastChild.setAttribute('viewBox', `0 0 ${lay.W} ${lay.H}`);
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
  if (!lay) return;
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
  const i = hit(e), d = Math.min(3, e.detail || 1);
  if (e.shiftKey) { readSel(); drag = { d: 1, a: anchor, b: anchor }; setSel(anchor, i); } else { const [a, b] = span(i, d); drag = { d, a, b }; setSel(a, b); }
});
addEventListener('mousemove', e => { if (!drag || !(e.buttons & 1)) return; const [a, b] = span(hit(e), drag.d); a < drag.a ? setSel(drag.b, a) : setSel(drag.a, b); });
addEventListener('mouseup', () => drag = null);

ta.addEventListener('keydown', e => {
  lastKey = e.key; const cmd = e.metaKey || e.ctrlKey, go = i => { e.preventDefault(); readSel(); setSel(e.shiftKey ? anchor : i, i); syncCaret(true); };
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
function changed() { cur.text = ta.value; cur.at = Date.now(); draw(); syncCaret(true); keepSoon(); clearTimeout(changed.t); changed.t = setTimeout(listPapers, 400); }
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
function openEditor() { $('#papers').hidden = false; show(cur, innerWidth > 800); }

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
    let x = 0; const y = n * 1300; o += `<path d="M-9999 ${y}H99999" stroke="#b5d0ea" stroke-width="8"/>`;
    for (const c of text) { const v = shapes.get(c); if (!v) { x += c === ' ' ? SPACE : 0; continue; } const g = v[turn[c] = ((turn[c] ?? -1) + 1) % v.length]; o += `<use href="#g${g.id}" transform="translate(${x} ${y}) scale(1 -1)"/>`; x += g.w; }
    wide = Math.max(wide, x);
  });
  return `<svg viewBox="-20 -860 ${wide + 40} ${texts.length * 1300}" role="img" aria-label="${texts.join(' ')}" fill="#1d2b6b">${o}</svg>`;
}

addEventListener('hashchange', route);
drawSheets(); route();
