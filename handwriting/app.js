const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const { SHEETS, SETS } = Reader, ALL = SHEETS.map(s => s.chars).join('');
const CENTER = '⁣'; // invisible mark at the start of a centered line

// ---- Saved state ----
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('hand-' + k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem('hand-' + k, JSON.stringify(v)); return true; } catch { return false; } };
if (load('format', 1) !== 2) { save('glyphs', {}); save('format', 2); } // letters read by the first version came out garbled
let glyphs = load('glyphs', {}); // { a: [glyph|null, glyph|null, glyph|null] }
const opts = Object.assign({ paper: 'college', space: '1', page: 'letter', ink: '#1d2b6b', size: 21, pen: 10, mess: 3 }, load('opts', {}));

let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 6000); }
const versions = ch => (glyphs[ch] || []).filter(Boolean);
const any = () => ALL.split('').some(c => versions(c).length);

function go(id) {
  if (id !== 'write' && !any()) { toast('Add a picture of your letters first.'); id = 'write'; }
  $$('.view').forEach(v => v.hidden = v.id !== id);
  $$('.steps button').forEach(b => b.dataset.go === id ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'));
  if (id === 'check') drawGrid();
  if (id === 'type') { drawDefs(); drawPages(); }
  scrollTo(0, 0);
}
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]'); if (g) go(g.dataset.go);
  if (e.target.closest('[data-close]')) e.target.closest('dialog').close();
});

// ---- Heading strokes ----
{
  const word = [[0, 'M0 2C1 40 0 70 1 98M1 72C8 48 34 48 34 74C34 102 8 105 1 88'], [46, 'M32 58C18 44 0 56 1 78C2 102 28 102 32 72M33 52C32 70 32 88 41 98', 1],
    [96, 'M0 52C2 68 2 84 2 99M2 72C8 50 30 44 31 68C32 80 31 92 35 98'], [140, 'M29 55C13 46 -3 62 2 83C6 104 26 96 31 68M33 49C35 72 30 92 43 93', 1],
    [190, 'M1 50C0 66 3 82 1 100M1 75C10 52 28 48 30 66C31 80 29 90 33 99'], [232, 'M33 61C21 43 2 53 0 74C-1 99 25 106 33 76M34 55C33 70 33 92 40 101', 1]];
  $('#strokes').innerHTML = word.map(([x, d, a], i) => `<path pathLength="1" class="${a ? 'a' : ''}" transform="translate(${x})" style="animation-delay:${.2 + i * .34}s" d="${d}"/>`).join('');
}

// ---- The sheets to print ----
const esc = c => ({ '&': '&amp;', '<': '&lt;', '"': '&quot;' }[c] || c);
const FONT = 'font-family="Andika,Helvetica,Arial,sans-serif"', HAND = 'font-family="PatrickHand,\'Comic Sans MS\',cursive"';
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
// Where a letter goes in its box, and what a finished row looks like. Used on the page and on the printout.
function exampleArt() {
  const demo = (x, dy, ok, label) => `<g transform="translate(${x} 22) scale(1.3)">${box(0, 0, CELL.w)}<clipPath id="c${x}"><rect y="-14" width="64" height="85"/></clipPath><g clip-path="url(#c${x})">${hand('g', 32, BASE + dy, ok ? '#1d2b6b' : '#777')}</g></g><text x="${x + 41.6}" y="122" font-size="12" font-weight="700" text-anchor="middle" fill="${ok ? '#14633c' : '#a3202c'}" ${FONT}>${ok ? '✓' : '✗'} ${label}</text>`;
  const row = [0, 1, 2].map(v => box(50 + v * 64, 0, 64) + hand('a', [81, 148, 208][v], BASE + [.5, -1, 1][v], '#1d2b6b', [' rotate(-5)', ' rotate(6) scale(1.1 .95)', ' rotate(-1) scale(.94 1.08)'][v])).join('');
  return `<text x="0" y="12" font-size="11.5" ${FONT}>Where the letter goes in the box</text>${demo(0, 0, true, 'Just right')}${demo(97, -17, false, 'Too high')}${demo(194, 11, false, 'Too low')}
    <text x="302" y="12" font-size="11.5" ${FONT}>What a finished row looks like</text><g transform="translate(302 30)"><rect width="50" height="${CELL.h}" fill="#f1f1f1"/>${box(0, 0, 50, .5)}${hand('a', 25, BASE)}${row}</g>
    <text x="327" y="102" font-size="9.5" text-anchor="middle" ${FONT}>example</text><text x="448" y="102" font-size="9.5" text-anchor="middle" ${FONT}>your three versions</text>`;
}
const setsOf = g => SETS.map((s, i) => i).filter(i => SETS[i].group === g);
function pageSVG(p) { // two pages per group
  const ids = setsOf(p >> 1), first = !(p & 1), mine = first ? ids.slice(0, 4) : ids.slice(4);
  const tips = ['Use a black or dark blue pen. A felt tip or gel pen is best. Don\'t use red.', 'Sit each letter on the red line. Tails, like on g and y, hang below it.', 'Stay inside the black box without touching its edges.', 'Write it your normal way each time. Small differences are good.'];
  return `<svg viewBox="0 0 612 792"><rect width="612" height="792" fill="#fff"/>` + (first ? `<text x="36" y="42" font-size="16" font-weight="700" ${FONT}>${SHEETS[p >> 1].name}: how to fill in the boxes</text><g transform="translate(36 56)">${exampleArt()}</g>${tips.map((t, i) => `<text x="36" y="${204 + i * 17}" font-size="11.5" ${FONT}>${i + 1}. ${t}</text>`).join('')}` : '')
    + mine.map((id, i) => { const k = i + (first ? 2 : 0); return `<g transform="translate(${36 + k % 2 * 278} ${24 + (k >> 1) * 249})">${setSVG(id)}</g>`; }).join('') + '</svg>';
}

const method = () => $('[name=method]:checked').value;
const gotSet = id => SETS[id].chars.split('').reduce((t, c) => t + versions(c).length, 0);
const peek = id => SETS[id].chars.split('').map(ch => { const g = versions(ch)[0]; return g ? `<svg viewBox="${g.w / 2 - 400} -760 800 1060"><path transform="scale(1 -1)" d="${Reader.path(g)}"/></svg>` : `<i>${esc(ch)}</i>`; }).join('');
const nextSet = () => { const i = SETS.findIndex((_, i) => !gotSet(i)); return i < 0 ? 0 : i; };
function drawSheets() {
  const plain = method() === 'plain';
  $$('.how').forEach(h => h.hidden = h.dataset.for !== method());
  $('#printAll').hidden = plain;
  $('#example').innerHTML = exampleArt();
  $('#setpic').innerHTML = setSVG(0);
  $('#sheets').innerHTML = SHEETS.map((s, g) => `<section class="group"><div class="ghead"><h2>${s.name}</h2>${plain ? '' : `<button class="plainbtn" data-print="${g}">Print (2 pages)</button>`}</div>
    <div class="tiles">${setsOf(g).map(id => { const n = gotSet(id), all = SETS[id].chars.length * 3; return `<div class="tile ${n ? 'done' : ''}"><div class="peek">${peek(id)}</div><span>${n ? (n >= all ? 'Done' : `${n} of ${all}`) : 'Not yet'}</span></div>`; }).join('')}</div></section>`).join('');
}
$$('[name=method]').forEach(r => r.onchange = drawSheets);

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
const printSheets = groups => { const go = () => printSVGs(groups.flatMap(g => [pageSVG(g * 2), pageSVG(g * 2 + 1)]), opts.page); document.fonts.load('44px PatrickHand').then(go, go); };
$('#printAll').onclick = () => printSheets([0, 1, 2]);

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
    if (method() === 'plain') { job = { canvas, set: nextSet() }; toastOff(); return askCorners(false); }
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
function keep() { if (!save('glyphs', glyphs)) toast('This browser won\'t save your letters. Download the font before you close this page.'); }
$('#photos').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) openPhotos(f); };
document.addEventListener('click', e => { const p = e.target.dataset?.print; if (p !== undefined) printSheets([+p]); });

// ---- Camera: watches for a set, takes several looks, keeps the sharpest ----
let stream, camRead = [];
const say = t => $('#cam-say').textContent = t;
$('#useCam').onclick = async () => {
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 3840 }, height: { ideal: 2160 }, facingMode: 'environment' } }); }
  catch { toast('The camera isn\'t available. Allow camera access in your browser, or choose pictures instead.'); return; }
  const plain = method() === 'plain', v = $('#video');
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
  $('#grid').innerHTML = SHEETS.map(s => `<h2>${s.name}</h2>` + s.chars.split('').map(ch => `<div class="trio"><b>${esc(ch)}</b>${[0, 1, 2].map(v => {
    const g = glyphs[ch]?.[v];
    return `<button data-edit="${esc(ch)}" data-v="${v}" class="${g ? '' : 'none'}" aria-label="${esc(ch)}, version ${v + 1}${g ? '' : ', empty'}">${g ? `<svg viewBox="${g.w / 2 - 600} -880 1200 1320"><path transform="scale(1 -1)" d="${Reader.path(g)}"/></svg>` : ''}</button>`;
  }).join('')}</div>`).join('')).join('');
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
$('#erase').onclick = () => { if (!confirm('Delete all your letters from this browser? You would need to add your pictures again.')) return; glyphs = {}; keep(); drawSheets(); go('write'); };

// ---- Typing ----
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
  $('#defs defs').innerHTML = o;
}
const SPACE = 270;
const rand = n => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
let pageSVGs = [];
function drawPages() {
  const [W, H] = opts.page === 'a4' ? [595, 842] : [612, 792], ruled = opts.paper !== 'plain', rule = opts.paper === 'wide' ? 24.75 : 20.25;
  const size = +opts.size, k = size / 1000, mess = +opts.mess, left = ruled ? 96 : 72, right = W - (ruled ? 40 : 72), head = ruled ? 78 : 72, foot = ruled ? 30 : 64;
  const pitch = (ruled ? rule * Math.max(1, Math.ceil(size / (rule * 1.5))) : size * 1.2) * opts.space, width = right - left;
  const turn = {}, missing = new Set(), lines = []; let serial = 0;
  for (let para of $('#text').value.split('\n')) {
    const mid = para.startsWith(CENTER); para = para.replaceAll(CENTER, '');
    let line = [], x = 0;
    const end = () => { while (line.length && !line[line.length - 1].g) line.pop(); const l = line[line.length - 1]; lines.push({ items: line, dx: mid && l ? (width - l.x - l.w) / 2 : 0 }); line = []; x = 0; };
    for (const tok of para.match(/\s+|\S+/g) || []) {
      if (/\s/.test(tok)) { for (const c of tok) { line.push({ x, w: 0 }); x += SPACE * k * (c === '\t' ? 6 : 1 + rand(++serial) * .03 * mess); } continue; }
      const word = []; let w = 0;
      for (let c of tok) {
        c = SAME[c] || c; const v = shapes.get(c);
        if (!v) { missing.add(c); w += SPACE * k; continue; }
        const g = v[(turn[c] = (turn[c] ?? -1) + 1) % v.length]; // the next version of this letter
        word.push({ g, x: w, w: g.w * k, n: ++serial }); w += g.w * k;
      }
      if (x + w > width && line.some(i => i.g)) end();
      for (const i of word) { if (x + i.x + i.w > width && line.length) { const s = i.x; const tail = word.slice(word.indexOf(i)); end(); tail.forEach(t => t.x -= s); } i.x += x; line.push(i); }
      const last = word[word.length - 1]; x = last && line.length ? Math.max(last.x + last.w, w === 0 ? 0 : last.x + last.w) : x + w;
    }
    end();
  }
  const first = head + (ruled ? pitch : size), per = Math.max(1, Math.floor((H - foot - first) / pitch) + 1);
  pageSVGs = [];
  for (let p = 0; p === 0 || p * per < lines.length; p++) {
    let o = '';
    if (ruled) { for (let y = head + rule; y < H - foot + 1; y += rule) o += `<path d="M0 ${y.toFixed(2)}H${W}" stroke="#b5d0ea" stroke-width=".7"/>`; o += `<path d="M86 0V${H}" stroke="#eba3b0" stroke-width=".8"/>`; }
    o += `<g fill="${opts.ink}" stroke="${opts.ink}" stroke-width="${opts.pen}" stroke-linejoin="round">`;
    lines.slice(p * per, p * per + per).forEach((l, i) => {
      const y = first + i * pitch - (ruled ? 1.5 : 0), tilt = rand(p * 99 + i) * mess * .00035;
      for (const t of l.items) if (t.g) {
        const gx = left + l.dx + t.x, dy = rand(t.n * 3) * mess * size * .0045 + t.x * tilt;
        o += `<use href="#g${t.g.id}" transform="translate(${gx.toFixed(2)} ${(y + dy).toFixed(2)}) rotate(${(rand(t.n * 7) * mess * .35).toFixed(2)}) scale(${k} ${-k})"/>`;
      }
    });
    pageSVGs.push(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Page ${p + 1}">${o}</g></svg>`);
  }
  $('#pages').innerHTML = pageSVGs.join('');
  const m = $('#missing'); m.hidden = !missing.size;
  m.textContent = missing.size ? `Not in your handwriting yet: ${[...missing].slice(0, 20).join(' ')}` : '';
}
let timer;
const text = $('#text');
text.value = load('text', null) ?? 'This is my own handwriting.\n\nEvery time I use a letter again, it switches to a different version, so it looks like I really wrote it.';
text.oninput = () => { clearTimeout(timer); timer = setTimeout(() => { save('text', text.value); drawPages(); }, 80); };
$('#center').onclick = () => {
  const v = text.value, c = text.selectionStart, s = v.lastIndexOf('\n', c - 1) + 1, on = v[s] === CENTER;
  text.focus(); text.setRangeText(on ? '' : CENTER, s, s + (on ? 1 : 0), 'preserve'); text.oninput();
};
for (const k in opts) { const el = $('#o-' + k); el.value = opts[k]; el.oninput = () => { opts[k] = el.value; save('opts', opts); drawPages(); }; }
$('#print').onclick = () => { drawPages(); printSVGs(pageSVGs, opts.page); };
// Cmd+P works too: it prints the paper, or the sheets when you're on the first step.
addEventListener('beforeprint', () => {
  if (!ready) $('#printout').innerHTML = $('#type').hidden ? [0, 1, 2, 3, 4, 5].map(pageSVG).join('') : pageSVGs.join('');
  ready = false;
});
$('#download').onclick = () => {
  const file = new Blob([FontFile.build(fontSet(), 'My Handwriting', SPACE)], { type: 'font/ttf' }), a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = 'MyHandwriting.ttf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('Font downloaded. Open the file to install it.');
};

drawSheets();
go(any() ? 'type' : 'write');
