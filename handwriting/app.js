const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const { SHEETS, SETS } = Reader, ALL = SHEETS.map(s => s.chars).join('');

// ---- Saved state ----
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('hand-' + k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem('hand-' + k, JSON.stringify(v)); return true; } catch { return false; } };
if (load('format', 1) !== 2) { save('glyphs', {}); save('format', 2); } // letters read by the first version came out garbled
let glyphs = load('glyphs', {}); // { a: [glyph|null, glyph|null, glyph|null] }
let step = load('step', 1), fontChanged = true;

let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 6000); }
const versions = ch => (glyphs[ch] || []).filter(Boolean);
const any = () => ALL.split('').some(c => versions(c).length);
document.addEventListener('click', e => { if (e.target.closest('[data-close]')) e.target.closest('dialog').close(); });

// ---- The sheets to print ----
const esc = c => ({ '&': '&amp;', '<': '&lt;', '"': '&quot;' }[c] || c);
const FONT = 'font-family="Hanken,Helvetica,Arial,sans-serif"', HAND = 'font-family="PatrickHand,\'Comic Sans MS\',cursive"';
const { SET, CELL, BASE, XH, SAMPLE } = Reader;
const hand = (ch, x, y, color = '#000', extra = '') => `<text transform="translate(${x} ${y})${extra}" font-size="44" text-anchor="middle" fill="${color}" ${HAND}>${esc(ch)}</text>`;
// One writing box: black edges, red line to sit on, dashed line for the tops of small letters.
const box = (x, y, w, edge = 1.7) => `<path d="M${x} ${y + BASE - XH}h${w}" stroke="#ff8095" stroke-width=".8" stroke-dasharray="3 2.5"/><path d="M${x} ${y + BASE}h${w}" stroke="#ff3355" stroke-width="1.2"/><rect x="${x}" y="${y}" width="${w}" height="${CELL.h}" fill="none" stroke="#000" stroke-width="${edge}"/>`;
function setSVG(id) {
  const R = Reader, chars = SETS[id].chars; let o = `<rect width="${SET.w}" height="${SET.h}" fill="#fff" stroke="#8a93a5" stroke-width=".6" stroke-dasharray="2 3"/>`;
  const m = R.MARK / 2, u = R.MARK / 7;
  for (const [x, y] of R.MARKS) o += `<path d="M${x - m} ${y - m}h${2 * m}v${2 * m}h${-2 * m}zM${x - m + u} ${y - m + u}v${5 * u}h${5 * u}v${-5 * u}z" fill="#000" fill-rule="evenodd"/><rect x="${x - 1.5 * u}" y="${y - 1.5 * u}" width="${3 * u}" height="${3 * u}"/>`;
  R.code(id).forEach((b, i) => { if (b) o += `<rect x="${R.BITS.x + i * R.BITS.s}" y="${R.BITS.y}" width="${R.BITS.s + .1}" height="${R.BITS.s}"/>`; });
  o += `<text x="228" y="18" font-size="13" font-weight="700" text-anchor="end" ${FONT}>${chars.split('').map(esc).join('&#160;&#160;')}</text>`;
  chars.split('').forEach((ch, row) => {
    const { y } = R.cellBox(row, 0);
    o += `<rect x="${SAMPLE.x}" y="${y}" width="${SAMPLE.w}" height="${CELL.h}" fill="#f1f1f1"/>` + box(SAMPLE.x, y, SAMPLE.w, .5) + hand(ch, SAMPLE.x + SAMPLE.w / 2, y + BASE);
    for (let v = 0; v < 3; v++) o += box(R.cellBox(row, v).x, y, CELL.w);
  });
  return o + `<text x="131" y="234" font-size="8.5" text-anchor="middle" ${FONT}>Copy the gray example into the three boxes.</text>`;
}
// Where a letter goes in its box. Used on the page and on the printout.
const demo = (x, dy, ok, label) => `<g transform="translate(${x} 22) scale(1.3)">${box(0, 0, CELL.w)}<clipPath id="c${x}"><rect y="-14" width="64" height="85"/></clipPath><g clip-path="url(#c${x})">${hand('g', 32, BASE + dy, ok ? '#1d2b6b' : '#777')}</g></g><text x="${x + 41.6}" y="122" font-size="12" font-weight="700" text-anchor="middle" fill="${ok ? '#14633c' : '#a3202c'}" ${FONT}>${ok ? '✓' : '✗'} ${label}</text>`;
const exampleArt = () => demo(0, 0, true, 'Just right') + demo(97, -17, false, 'Too high') + demo(194, 11, false, 'Too low');
const setsOf = g => SETS.map((s, i) => i).filter(i => SETS[i].group === g);
function pageSVG(p) { // two pages per group
  const ids = setsOf(p >> 1), first = !(p & 1), mine = first ? ids.slice(0, 4) : ids.slice(4);
  const tips = ['Copy the gray example into the three boxes.', 'Sit each letter on the red line.', 'Tails, like on g and y, hang below the line.', 'Use a black or dark blue pen, not red.', 'Don\'t touch the black edges.'];
  return `<svg viewBox="0 0 612 792"><rect width="612" height="792" fill="#fff"/>` + (first ? `<text x="36" y="70" font-size="22" font-weight="700" ${FONT}>${SHEETS[p >> 1].name}</text><g transform="translate(36 88)">${exampleArt()}${tips.map((t, i) => `<text x="306" y="${36 + i * 19}" font-size="11.5" ${FONT}>${i + 1}. ${t}</text>`).join('')}</g>` : '')
    + mine.map((id, i) => { const k = i + (first ? 2 : 0); return `<g transform="translate(${36 + k % 2 * 278} ${24 + (k >> 1) * 249})">${setSVG(id)}</g>`; }).join('') + '</svg>';
}

let method = load('method', 'sheet');
const gotSet = id => SETS[id].chars.split('').reduce((t, c) => t + versions(c).length, 0);
const peek = id => SETS[id].chars.split('').map(ch => { const g = versions(ch)[0]; return g ? `<svg viewBox="${g.w / 2 - 400} -760 800 1060"><path transform="scale(1 -1)" d="${Reader.path(g)}"/></svg>` : `<i>${esc(ch)}</i>`; }).join('');
const nextSet = () => { const i = SETS.findIndex((_, i) => !gotSet(i)); return i < 0 ? 0 : i; };
function drawSheets() {
  const plain = method === 'plain';
  $$('[data-for]').forEach(h => h.hidden = h.dataset.for !== method);
  $('#sheetpic').style.display = plain ? 'none' : '';
  $('#sheets').innerHTML = SHEETS.map((s, g) => `<section class="group"><h2>${s.name}</h2><div class="tiles">${setsOf(g).map(id => { const n = gotSet(id), all = SETS[id].chars.length * 3; return `<div class="tile ${n ? 'done' : ''}"><div class="peek">${peek(id)}</div>${n && n < all ? `<span>${n} of ${all}</span>` : ''}</div>`; }).join('')}</div></section>`).join('');
  $('#next').disabled = step === 3 && !any(); $$('.prog button').forEach(b => b.disabled = +b.dataset.step > 3 && !any());
}
$$('[data-method]').forEach(b => b.onclick = () => { method = b.dataset.method; save('method', method); drawSheets(); });
const picked = () => $$('[name=pack]:checked').map(c => +c.value);
$$('[name=pack]').forEach(c => c.onchange = () => { const n = picked().length * 2; $('#printAll').disabled = !n; $('#printAll').textContent = n ? `Print ${n} pages` : 'Pick something to print'; });

// ---- Printing ----
let pageStyle, ready = false;
function printSVGs(list, size) {
  const [w, h] = size === 'a4' ? ['210mm', '296.8mm'] : ['8.5in', '10.99in'];
  pageStyle?.remove(); pageStyle = document.createElement('style');
  pageStyle.textContent = `@page{size:${size === 'a4' ? 'A4' : 'letter'};margin:0}#printout svg{width:${w};height:${h}}`;
  document.head.append(pageStyle);
  $('#printout').innerHTML = list.join(''); ready = true;
  setTimeout(() => window.print(), 60);
}
const printSheets = groups => { const go = () => printSVGs(groups.flatMap(g => [pageSVG(g * 2), pageSVG(g * 2 + 1)]), 'letter'); document.fonts.load('44px PatrickHand').then(go, go); };
$('#printAll').onclick = () => printSheets(picked());

// ---- Getting pictures ----
let job = null; // { set, canvas, img, marked }
const spaced = id => SETS[id].chars.split('').join(' ');
const shrink = (src, w, h, max) => { const z = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * z); c.height = Math.round(h * z); c.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0, c.width, c.height); return c; };
const wait = ms => new Promise(r => setTimeout(r, ms));
async function openPhotos(files) {
  const read = [], best = {}; let lost = null, missed = 0;
  toast('Reading your letters…'); await wait(40);
  for (const file of files) {
    let src;
    try { src = await createImageBitmap(file); } catch { toast('This browser can\'t open that picture. Save it as a JPEG or PNG and try again.'); return; }
    const canvas = shrink(src, src.width, src.height, 3000);
    if (method === 'plain') { job = { canvas, set: nextSet() }; toastOff(); return askCorners(false); }
    const img = Reader.normalize(canvas, true), seen = Reader.findSets(Reader.normalize(canvas));
    const good = seen.map(s => ({ id: s.set, r: Reader.readSet(img, s.quad, s.set) })).filter(x => x.r.found);
    good.forEach((x, i) => { // the same set can be in several pictures: keep the clearest
      const score = x.r.found * 10 + seen.find(s => s.set === x.id).scale; if (score <= (best[x.id] || 0)) return;
      best[x.id] = score; store(x.id, x.r); if (!read.includes(x.id)) read.push(x.id);
    });
    if (!good.length) { missed++; if (!seen.length) lost = canvas; }
    await wait(0);
  }
  if (!read.length && lost && files.length === 1) { job = { canvas: lost, set: nextSet() }; toastOff(); return askCorners(true); }
  if (!read.length) return toast('The boxes in that picture look empty. Use a darker pen or more light.');
  finishRead(read, missed);
}
const toastOff = () => $('#toast').classList.remove('on');
function store(id, r) { for (const c of SETS[id].chars) delete glyphs[c]; Object.assign(glyphs, r.glyphs); keep(); }
function finishRead(ids, missed = 0) {
  drawSheets();
  const short = ids.filter(id => gotSet(id) < SETS[id].chars.length * 3);
  toast(`Read ${ids.length > 4 ? `${ids.length} sets` : ids.map(spaced).join(', ')}.` + (short.length ? ` Some boxes in ${short.map(spaced).join(', ')} were empty or unclear.` : '') + (missed ? ` ${missed} picture${missed > 1 ? 's' : ''} couldn't be read.` : ''));
}
function keep() { fontChanged = true; if (!save('glyphs', glyphs)) toast('This browser won\'t save your letters. Download the font before you close this page.'); }
$('#photos').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) openPhotos(f); };

// ---- Camera: watches for a set, takes several looks, keeps the sharpest ----
let stream, camRead = [];
const say = t => $('#cam-say').textContent = t;
$('#useCam').onclick = async () => {
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 3840 }, height: { ideal: 2160 }, facingMode: 'environment' } }); }
  catch { toast('The camera isn\'t available. Allow camera access in your browser, or choose pictures instead.'); return; }
  const plain = method === 'plain', v = $('#video');
  camRead = []; $('#cam-got').innerHTML = ''; $('#cam-box').innerHTML = ''; $('#snap').hidden = !plain; $('#cam-done').hidden = plain;
  say(plain ? 'Write one set of three letters, hold it up, and take the picture.' : 'Hold one set of three letters up to the camera. It takes the picture by itself.');
  v.srcObject = stream; $('#camera').showModal(); await v.play().catch(() => {});
  if (!plain) watch(stream);
};
async function watch(mine) {
  const v = $('#video'); let looks = [], target = -1;
  while (stream === mine && $('#camera').open) {
    await wait(120);
    if (!v.videoWidth) continue;
    const c = shrink(v, v.videoWidth, v.videoHeight, 2200), seen = Reader.findSets(Reader.normalize(c)), next = seen.find(s => !camRead.includes(s.set)), show = next || seen[0];
    $('#cam-box').setAttribute('viewBox', `0 0 ${c.width} ${c.height}`);
    $('#cam-box').innerHTML = show ? `<polygon points="${show.quad.join(' ')}" class="${next ? '' : 'got'}" vector-effect="non-scaling-stroke"/>` : '';
    if (next && next.fit < .35 && next.scale > 1.5) { say('Hold it flat and still.'); continue; }
    if (!next) { target = -1; looks = []; if (show) say(`Got ${spaced(show.set)}. Hold up the next set.`); continue; }
    if (next.scale < 1.5) { say('Move a little closer.'); continue; }
    if (next.set !== target) { target = next.set; looks = []; }
    say(`Reading ${spaced(target)}. Hold still…`);
    looks.push(Reader.readSet(Reader.normalize(c, true), next.quad, next.set));
    if (looks.length < 4) continue;
    const best = looks.reduce((a, b) => b.found - b.dark * 3 > a.found - a.dark * 3 ? b : a); looks = [];
    if (!best.found) { say(`I can see ${spaced(target)}, but the boxes look empty. Try more light or a darker pen.`); await wait(1500); continue; }
    store(target, best); camRead.push(target);
    $('#cam-got').insertAdjacentHTML('afterbegin', `<div class="peek">${peek(target)}</div>`);
    say(`Got ${spaced(target)}${best.found < best.total ? ` (${best.found} of ${best.total} boxes)` : ''}. Hold up the next set.`);
  }
}
$('#camera').addEventListener('close', () => { stream?.getTracks().forEach(t => t.stop()); stream = null; $('#video').srcObject = null; if (camRead.length) finishRead(camRead); });
$('#snap').onclick = () => {
  const v = $('#video'); if (!v.videoWidth) return;
  const c = shrink(v, v.videoWidth, v.videoHeight, 3000); $('#camera').close(); job = { canvas: c, set: nextSet() }; askCorners(false);
};

// Corner picker, used for plain paper and when the corner squares can't be found
let quad;
function askCorners(marked) {
  job.marked = marked;
  $('#corner-set').innerHTML = SETS.map((_, i) => `<option value="${i}">${esc(spaced(i).replaceAll('&', '＆'))}</option>`).join(''); $('#corner-set').value = job.set;
  $('#corner-help').textContent = marked ? 'No set was found automatically. Pick which set this is, then put each handle on the middle of one of its corner squares, with the letters the right way up.'
    : 'Pick which set this is, then fit the box closely around those nine letters. Leave out everything else.';
  const { width: w, height: h } = job.canvas, i = marked ? .08 : .04;
  quad = [[w * i, h * i], [w * (1 - i), h * i], [w * (1 - i), h * (1 - i)], [w * i, h * (1 - i)]];
  const p = $('#photo'); p.width = w; p.height = h; p.getContext('2d').drawImage(job.canvas, 0, 0);
  const s = $('#quad'); s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  s.innerHTML = '<polygon/>' + quad.map((_, i) => `<circle data-i="${i}" r="${Math.max(w, h) * .02}" vector-effect="non-scaling-stroke"/>`).join('');
  s.firstChild.setAttribute('vector-effect', 'non-scaling-stroke');
  showQuad(); if (!$('#corners').open) $('#corners').showModal();
}
function showQuad() { $('#quad polygon').setAttribute('points', quad.join(' ')); $$('#quad circle').forEach((c, i) => { c.setAttribute('cx', quad[i][0]); c.setAttribute('cy', quad[i][1]); }); }
{
  let held = -1; const s = $('#quad');
  s.addEventListener('pointerdown', e => {
    const r = s.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * job.canvas.width, y = (e.clientY - r.top) / r.height * job.canvas.height;
    const d = quad.map(q => Math.hypot(q[0] - x, q[1] - y)); held = d.indexOf(Math.min(...d)); s.setPointerCapture(e.pointerId); move(e);
  });
  const move = e => {
    if (held < 0) return; const r = s.getBoundingClientRect(), c = job.canvas;
    quad[held] = [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * c.width, Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * c.height]; showQuad();
  };
  s.addEventListener('pointermove', move); s.addEventListener('pointerup', () => held = -1); s.addEventListener('pointercancel', () => held = -1);
}
$('#corner-rotate').onclick = () => {
  const o = job.canvas, c = document.createElement('canvas'); c.width = o.height; c.height = o.width;
  const x = c.getContext('2d'); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(o, 0, 0); job.canvas = c; job.set = +$('#corner-set').value; askCorners(job.marked);
};
$('#corner-go').onclick = () => {
  $('#corners').close(); toast('Reading your letters…');
  setTimeout(() => {
    const id = +$('#corner-set').value, r = job.marked ? Reader.readSet(Reader.normalize(job.canvas, true), quad, id) : Reader.readPlain(Reader.normalize(job.canvas), quad, id);
    if (!r.found) return toast('No letters found in that picture. Use a darker pen or more light.');
    store(id, r); finishRead([id]);
  }, 40);
};

// ---- Checking and redrawing letters ----
function drawGrid() {
  $('#grid').innerHTML = SHEETS.map(s => `<h2>${s.name}</h2>` + (s.chars.split('').some(c => versions(c).length) ? s.chars.split('').map(ch => `<div class="trio"><b>${esc(ch)}</b>${[0, 1, 2].map(v => {
    const g = glyphs[ch]?.[v];
    return `<button data-edit="${esc(ch)}" data-v="${v}" class="${g ? '' : 'none'}" aria-label="${esc(ch)}, version ${v + 1}${g ? '' : ', empty'}">${g ? `<svg viewBox="${g.w / 2 - 600} -880 1200 1320"><path transform="scale(1 -1)" d="${Reader.path(g)}"/></svg>` : ''}</button>`;
  }).join('')}</div>`).join('') : `<p class="fine">You haven't scanned these yet. Go back a step to add them, or skip them for now.</p>`)).join('');
}
const pad = $('#pad'), ctx = pad.getContext('2d'); let editing, pen = null, inked = false;
const clearPad = () => { ctx.clearRect(0, 0, 640, 640); inked = false; };
$('#grid').addEventListener('click', e => {
  const b = e.target.closest('[data-edit]'); if (!b) return;
  editing = { ch: b.dataset.edit, v: +b.dataset.v };
  $('#draw-title').textContent = `Draw ${editing.ch}, version ${editing.v + 1}`;
  $('#draw-remove').hidden = !glyphs[editing.ch]?.[editing.v]; clearPad(); $('#draw').showModal();
});
const at = e => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 640, (e.clientY - r.top) / r.height * 640]; };
pad.addEventListener('pointerdown', e => { pad.setPointerCapture(e.pointerId); pen = at(e); inked = true; ctx.beginPath(); ctx.arc(...pen, 11, 0, 7); ctx.fill(); });
pad.addEventListener('pointermove', e => {
  if (!pen) return; ctx.lineWidth = 22; ctx.lineCap = 'round';
  for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = at(q); ctx.beginPath(); ctx.moveTo(...pen); ctx.lineTo(...p); ctx.stroke(); pen = p; }
});
pad.addEventListener('pointerup', () => pen = null); pad.addEventListener('pointercancel', () => pen = null);
$('#draw-clear').onclick = clearPad;
$('#draw-save').onclick = () => {
  if (!inked) return toast('Draw the letter first.');
  const g = Reader.readDrawing(pad, 440, 2); if (!g) return;
  (glyphs[editing.ch] ||= [null, null, null])[editing.v] = g; $('#draw').close(); keep(); drawGrid(); drawSheets();
};
$('#draw-remove').onclick = () => { glyphs[editing.ch][editing.v] = null; $('#draw').close(); keep(); drawGrid(); drawSheets(); };
$('#erase').onclick = () => { if (!confirm('Delete all your letters from this browser? You would need to add your pictures again.')) return; glyphs = {}; keep(); drawSheets(); location.hash = '#make/1'; };

// ---- The font ----
const SAME = { '’': "'", '‘': "'", '“': '"', '”': '"', '–': '-', '—': '-' };
let shapes = new Map(); // character -> [{id, w}]
function grow(g, f) { return { w: Math.round((g.w - 64) * f + 64), c: g.c.map(c => c.map((v, i) => Math.round(i % 2 ? v * f : (v - 32) * f + 32))) }; }
// Characters ready to use. A capital you haven't written borrows an enlarged lowercase letter.
function fontSet() {
  const m = new Map();
  // Bring your usual lowercase height to a standard size, whether you write big or small.
  const tall = 'acemnorsuvwxz'.split('').flatMap(versions).map(g => { const y = g.c.flatMap(c => c.filter((_, i) => i % 2)); return Math.max(...y) - Math.min(...y); }).sort((a, b) => a - b);
  const f = tall.length ? Math.max(.6, Math.min(1.8, 400 / tall[tall.length >> 1])) : 1;
  for (const ch of ALL) {
    let v = versions(ch).map(g => grow(g, f));
    if (!v.length && /[A-Z]/.test(ch)) v = versions(ch.toLowerCase()).map(g => grow(g, 1.4 * f));
    if (v.length) m.set(ch, v);
  }
  return m;
}
function drawDefs() {
  shapes = new Map(); let o = '', n = 0;
  for (const [ch, list] of fontSet()) shapes.set(ch, list.map(g => { o += `<path id="g${n}" d="${Reader.path(g)}"/>`; return { id: n++, w: g.w }; }));
  $('#defs defs').innerHTML = o; fontChanged = false;
}
const SPACE = 270;
$('#download').onclick = () => {
  const file = new Blob([FontFile.build(fontSet(), 'My Handwriting', SPACE)], { type: 'font/ttf' }), a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = 'MyHandwriting.ttf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('Font downloaded. Open the file to install it.');
};


// ---- Getting around: #home, #make/1 to #make/5, #papers ----
const NEXT = { 1: 'Next', 2: 'I\'ve written them', 3: 'Check my letters', 4: 'Finish my font' };
function route() {
  let [id, n] = location.hash.slice(1).split('/');
  if (!['home', 'make', 'papers'].includes(id)) id = 'home';
  if (id === 'papers' && !any()) { toast('Make your font first, then you can write papers with it.'); return location.replace('#make/' + Math.min(step, 3)); }
  if (id === 'make') {
    step = +n || step; if (step > 3 && !any()) step = 3;
    save('step', step);
    $$('.step').forEach(s => s.hidden = +s.dataset.s !== step);
    $$('.prog button').forEach(b => { const i = +b.dataset.step; b.className = i < step ? 'past' : ''; b.disabled = i > 3 && !any(); i === step ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); });
    $('#back').style.visibility = step === 1 ? 'hidden' : ''; $('#next').hidden = step === 5; $('#next').textContent = NEXT[step] || '';
    drawSheets(); $('#next').disabled = step === 3 && !any();
    if (step === 4) drawGrid();
    if (step === 5) { drawDefs(); $('#proof').innerHTML = inkLine('This is my handwriting.', 'Hello, hello, hello'); }
  }
  $$('.view').forEach(v => v.hidden = v.id !== id);
  $$('[data-nav]').forEach(a => a.dataset.nav === id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  document.body.dataset.view = id;
  if (id === 'home') { const has = any(); $('#home-go').textContent = has ? 'Write a paper' : 'Make my font'; $('#home-go').href = has ? '#papers' : '#make'; $('#home-papers').textContent = 'Edit my font'; $('#home-papers').href = '#make/4'; $('#home-papers').hidden = !has; }
  if (id === 'papers') openEditor();
  scrollTo(0, 0);
}
$('#next').onclick = () => location.hash = '#make/' + (step + 1);
$('#back').onclick = () => location.hash = '#make/' + (step - 1);
$$('.prog button').forEach(b => b.onclick = () => location.hash = '#make/' + b.dataset.step);

// Pictures
$('#example').innerHTML = exampleArt();
$('#sheetpic').innerHTML = $('#pic1').innerHTML = pageSVG(0).replace(/^<svg[^>]*>|<\/svg>$/g, '');
$('#pic2').innerHTML = setSVG(0) + [0, 1, 2].flatMap(r => [0, 1, 2].map(v => { const b = Reader.cellBox(r, v); return hand('abc'[r], b.x + 31 + [-3, 4, 1][v], b.y + BASE + [.5, -1, 0][v], '#1d2b6b', ` rotate(${[-4, 5, 0][v]})`); })).join('') + '<rect x="4" y="4" width="254" height="235" rx="6" fill="none" stroke="#ffb800" stroke-width="4"/>';
$('#plainpic').innerHTML = '<rect width="300" height="230" fill="#fff" stroke="#d5dceb"/>' + [0, 1, 2].flatMap(r => [0, 1, 2].map(v => hand('abc'[r], 70 + v * 80, 66 + r * 64, '#1d2b6b', ` rotate(${[-4, 5, 0][v]})`))).join('');
$('#pic3').innerHTML = '<rect width="320" height="245" fill="#fff"/>' + [1, 2, 3, 4, 5, 6].map(i => `<path d="M0 ${i * 36}H320" stroke="#b5d0ea"/>`).join('') + '<path d="M44 0V245" stroke="#eba3b0"/>' + ['My big essay,', 'written by me', '(and my font)'].map((t, i) => `<text x="58" y="${70 + i * 36}" font-size="34" fill="#1d2b6b" ${HAND}>${t}</text>`).join('');
