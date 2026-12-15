const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const { SHEETS } = Reader, ALL = SHEETS.map(s => s.chars).join('');
const CENTER = '⁣'; // invisible mark at the start of a centered line

// ---- Saved state ----
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('hand-' + k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem('hand-' + k, JSON.stringify(v)); return true; } catch { return false; } };
let glyphs = load('glyphs', {}); // { a: [glyph|null, glyph|null, glyph|null] }
let ratio = load('ratio', null);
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

// ---- The sheet to print ----
const esc = c => ({ '&': '&amp;', '<': '&lt;', '"': '&quot;' }[c] || c);
function sheetSVG(n, plain) {
  const R = Reader, s = SHEETS[n]; let o = '';
  if (plain) {
    for (let i = 0; i < s.chars.length * 3; i++) {
      const g = Math.floor(i / 3), c = g % 3 * 3 + i % 3;
      o += `<text x="${62 + c * 61}" y="${96 + Math.floor(g / 3) * 78}" font-size="40" text-anchor="middle" fill="#1e2740" font-family="Andika,sans-serif">${esc(s.chars[g])}</text>`;
    }
    return o;
  }
  for (const [x, y] of R.MARKS) o += `<path d="M${x - 14} ${y - 14}h28v28h-28zM${x - 10} ${y - 10}v20h20v-20z" fill="#000" fill-rule="evenodd"/><rect x="${x - 6}" y="${y - 6}" width="12" height="12"/>`;
  R.IDS.forEach(([x, y], i) => o += `<rect x="${x - 7}" y="${y - 7}" width="14" height="14" fill="${i === n ? '#000' : 'none'}" ${i === n ? '' : 'stroke="#c9dcee" stroke-width=".8"'}/>`);
  for (let i = 0; i < s.chars.length * 3; i++) {
    const { x, y } = R.cellBox(i);
    if (i % 3 === 0) o += `<text x="${x + 1}" y="${y - 3}" font-size="11" fill="#6d86a3" font-family="Andika,Helvetica,Arial,sans-serif">${esc(s.chars[i / 3])}</text>`;
    o += `<rect x="${x}" y="${y}" width="${R.CELL}" height="${R.CELL}" fill="none" stroke="#c9dcee" stroke-width=".7"/><path d="M${x} ${y + R.BASE}h${R.CELL}" stroke="#bcd3ea" stroke-width=".9"/><path d="M${x} ${y + R.BASE - R.XH}h${R.CELL}M${x} ${y + R.BASE - R.CAP}h${R.CELL}" stroke="#d6e4f2" stroke-width=".6" stroke-dasharray="3 2.5"/>`;
  }
  return o + `<text x="306" y="762" font-size="9.5" text-anchor="middle" fill="#6d86a3" font-family="Andika,Helvetica,Arial,sans-serif">Write one letter in each box with a dark pen. Keep all four corner squares in the picture.</text>`;
}
const method = () => $('[name=method]:checked').value;
function drawSheets() {
  const plain = method() === 'plain';
  $$('.how').forEach(h => h.hidden = h.dataset.for !== method());
  $('#sheets').innerHTML = SHEETS.map((s, i) => {
    const have = s.chars.split('').filter(c => versions(c).length).length;
    return `<section class="sheet"><svg class="thumb" viewBox="0 0 612 792" role="img" aria-label="${s.name} sheet layout">${sheetSVG(i, plain)}</svg>
    <h2>${s.name}</h2><p class="${have ? 'done' : ''}">${have ? `${have} of ${s.chars.length} characters added` : 'Not added yet'}</p>
    <div class="row">${plain ? '' : `<button class="plainbtn" data-print="${i}">Print</button>`}<label class="file">Choose picture<input type="file" accept="image/*" data-photo="${i}"></label><button class="plainbtn" data-cam="${i}">Use camera</button></div></section>`;
  }).join('');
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
const printSheets = ids => printSVGs(ids.map(i => `<svg viewBox="0 0 612 792">${sheetSVG(i)}</svg>`), opts.page);
$('#printAll').onclick = () => printSheets([0, 1, 2]);

// ---- Getting a picture ----
let job = null; // { sheet, canvas, img }
async function openPhoto(file, sheet) {
  let src;
  try { src = await createImageBitmap(file); }
  catch { toast('This browser can\'t open that picture. Save it as a JPEG or PNG and try again.'); return; }
  startJob(src, src.width, src.height, sheet);
}
function startJob(src, w, h, sheet) {
  const z = Math.min(1, 3000 / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.round(w * z); c.height = Math.round(h * z); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  job = { sheet, canvas: c };
  toast('Reading your letters…');
  setTimeout(() => {
    if (method() === 'plain') { toastOff(); return askCorners(false); }
    job.img = Reader.normalize(c);
    const q = Reader.findMarks(job.img), id = q && Reader.identify(job.img, q);
    if (!id) { toastOff(); return askCorners(true); }
    accept(Reader.readSheet(job.img, id.quad, id.sheet, id.sheet ? ratio : null), id.sheet, id.sheet === 0);
  }, 40);
}
const toastOff = () => $('#toast').classList.remove('on');
function accept(r, sheet, setRatio) {
  const name = SHEETS[sheet].name.toLowerCase();
  if (r.found < 3) { toast('No letters found in that picture. Use a darker pen or more light, and keep the whole page in view.'); return; }
  for (const c of SHEETS[sheet].chars) delete glyphs[c];
  Object.assign(glyphs, r.glyphs);
  if (sheet === 0) { ratio = setRatio ? r.ratio : null; save('ratio', ratio); }
  keep(); drawSheets(); go('check');
  toast(r.found === r.total ? `Read all ${r.total} from your ${name} page.` : `Read ${r.found} of ${r.total} from your ${name} page. Click an empty box to draw what's missing.`);
}
function keep() { if (!save('glyphs', glyphs)) toast('This browser won\'t save your letters. Download the font before you close this page.'); }

document.addEventListener('change', e => { const i = e.target.dataset?.photo; if (i !== undefined && e.target.files[0]) { openPhoto(e.target.files[0], +i); e.target.value = ''; } });

// Camera
let stream, camSheet;
document.addEventListener('click', async e => {
  const p = e.target.dataset?.print, c = e.target.dataset?.cam;
  if (p !== undefined) printSheets([+p]);
  if (c === undefined) return;
  camSheet = +c;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 3840 }, height: { ideal: 2160 }, facingMode: 'environment' } }); }
  catch { toast('The camera isn\'t available. Allow camera access in your browser, or choose a picture instead.'); return; }
  $('#video').srcObject = stream; $('#video').play(); $('#camera').showModal();
});
$('#camera').addEventListener('close', () => { stream?.getTracks().forEach(t => t.stop()); $('#video').srcObject = null; });
$('#snap').onclick = () => {
  const v = $('#video'); if (!v.videoWidth) return;
  const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
  $('#camera').close(); startJob(c, c.width, c.height, camSheet);
};

// Corner picker, used for plain paper and when the corner squares can't be found
let quad;
function askCorners(marked) {
  job.marked = marked;
  $('#corner-help').textContent = marked ? 'The corner squares weren\'t clear enough to find. Put each handle on the middle of a corner square, with the page the right way up.'
    : 'Make the box fit closely around your letters, with the first row at the top. Leave out page edges, shadows and anything else on the table.';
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
  const x = c.getContext('2d'); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(o, 0, 0); job.canvas = c; job.img = null; askCorners(job.marked);
};
$('#corner-go').onclick = () => {
  $('#corners').close(); toast('Reading your letters…');
  setTimeout(() => {
    job.img ||= Reader.normalize(job.canvas);
    if (job.marked) accept(Reader.readSheet(job.img, quad, job.sheet, job.sheet ? ratio : null), job.sheet, true);
    else accept(Reader.readPlain(job.img, quad, job.sheet), job.sheet, false);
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
$('#erase').onclick = () => { if (!confirm('Delete all your letters from this browser? You would need to add your pictures again.')) return; glyphs = {}; ratio = null; keep(); save('ratio', null); drawSheets(); go('write'); };

// ---- Typing ----
const SAME = { '’': "'", '‘': "'", '“': '"', '”': '"', '–': '-', '—': '-' };
let shapes = new Map(); // character -> [{id, w}]
function grow(g, f) { return { w: Math.round((g.w - 64) * f + 64), c: g.c.map(c => c.map((v, i) => Math.round(i % 2 ? v * f : (v - 32) * f + 32))) }; }
// Characters ready to use. A capital you haven't written borrows an enlarged lowercase letter.
function fontSet() {
  const m = new Map();
  for (const ch of ALL) {
    let v = versions(ch);
    if (!v.length && /[A-Z]/.test(ch)) v = versions(ch.toLowerCase()).map(g => grow(g, 1.4));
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
  if (!ready) $('#printout').innerHTML = $('#type').hidden ? [0, 1, 2].map(i => `<svg viewBox="0 0 612 792">${sheetSVG(i)}</svg>`).join('') : pageSVGs.join('');
  ready = false;
});
$('#download').onclick = () => {
  const file = new Blob([FontFile.build(fontSet(), 'My Handwriting', SPACE)], { type: 'font/ttf' }), a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = 'MyHandwriting.ttf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('Font downloaded. Open the file to install it.');
};

drawSheets();
go(any() ? 'type' : 'write');
