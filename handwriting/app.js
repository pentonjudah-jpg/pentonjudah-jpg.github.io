const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const { SHEETS, SETS } = Reader, ALL = SHEETS.map(s => s.chars).join('');

// ---- Saved state ----
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('hand-' + k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem('hand-' + k, JSON.stringify(v)); return true; } catch { return false; } };
if (load('format', 1) !== 2) { save('glyphs', {}); save('format', 2); } // letters read by the first version came out garbled
const KEY = { print: 'glyphs', cursive: 'cursive' }, fonts = { print: load('glyphs', {}), cursive: load('cursive', {}) };
let style = load('style', Object.keys(fonts.print).length ? 'print' : null); // which one is being made; null until you choose
let glyphs = fonts[style || 'print']; // { a: [glyph|null, glyph|null, glyph|null] }
if (!load('tidied', false)) { // letters saved before tidying existed: remove stray dots and close small gaps, once
  save('glyphs-before', glyphs);
  for (const ch in glyphs) glyphs[ch] = glyphs[ch].map(g => { try { return g && Reader.clean(ch, g); } catch { return g; } });
  save('glyphs', glyphs); save('tidied', true);
}
Reader.script = style === 'cursive';
let step = Math.min(4, load('step', 1)), fontChanged = true;

let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 6000); }
const versions = ch => (glyphs[ch] || []).filter(Boolean);
const has = k => Object.values(fonts[k]).some(v => v.some(Boolean)), any = () => has('print') || has('cursive'), anyNow = () => has(style || 'print');
function setStyle(k) { style = k; glyphs = fonts[k]; Reader.script = k === 'cursive'; save('style', k); document.body.dataset.style = k; }
setStyle(style || 'print'); if (!load('style', null) || !any()) style = load('picked', null);
document.addEventListener('click', e => { if (e.target.closest('[data-close]')) e.target.closest('dialog').close(); });

// ---- The sheets to print ----
const esc = c => ({ '&': '&amp;', '<': '&lt;', '"': '&quot;' }[c] || c);
const FONT = 'font-family="Hanken,Helvetica,Arial,sans-serif"', HAND = 'font-family="PatrickHand,\'Comic Sans MS\',cursive"';
const { SET, CELL, SAMPLE } = Reader, base = () => Reader.geo.base;
// A cursive example letter, drawn from its outline, with the line in and the line out.
const script = (ch, x, y, color, extra = '') => { const e = EXAMPLES[ch]; return e ? `<path transform="translate(${x} ${y})${extra} scale(.0375 -.0375) translate(${-e[0] / 2} 0)" d="${e[1]}" fill="${color}"/>` : ''; };
const hand = (ch, x, y, color = '#000', extra = '') => style === 'cursive' && EXAMPLES[ch] ? script(ch, x, y, color, extra) : `<text transform="translate(${x} ${y})${extra}" font-size="${style === 'cursive' ? 35 : 44}" text-anchor="middle" fill="${color}" ${HAND}>${esc(ch)}</text>`;
// One writing box: black edges, red line to sit on, dashed line for the tops of small letters.
const box = (x, y, w, edge = 1.7) => `<path d="M${x} ${y + base() - Reader.geo.xh}h${w}" stroke="#ff8095" stroke-width=".8" stroke-dasharray="3 2.5"/><path d="M${x} ${y + base()}h${w}" stroke="#ff3355" stroke-width="1.2"/><rect x="${x}" y="${y}" width="${w}" height="${CELL.h}" fill="none" stroke="#000" stroke-width="${edge}"/>`;
function setSVG(id) {
  const R = Reader, chars = SETS[id].chars; let o = `<rect width="${SET.w}" height="${SET.h}" fill="#fff" stroke="#8a93a5" stroke-width=".6" stroke-dasharray="2 3"/>`;
  const m = R.MARK / 2, u = R.MARK / 7;
  for (const [x, y] of R.MARKS) o += `<path d="M${x - m} ${y - m}h${2 * m}v${2 * m}h${-2 * m}zM${x - m + u} ${y - m + u}v${5 * u}h${5 * u}v${-5 * u}z" fill="#000" fill-rule="evenodd"/><rect x="${x - 1.5 * u}" y="${y - 1.5 * u}" width="${3 * u}" height="${3 * u}"/>`;
  R.code(id, style === 'cursive').forEach((b, i) => { if (b) o += `<rect x="${R.BITS.x + i * R.BITS.s}" y="${R.BITS.y}" width="${R.BITS.s + .1}" height="${R.BITS.s}"/>`; });
  o += `<text x="228" y="18" font-size="13" font-weight="700" text-anchor="end" ${FONT}>${chars.split('').map(esc).join('&#160;&#160;')}</text>`;
  chars.split('').forEach((ch, row) => {
    const { y } = R.cellBox(row, 0);
    o += `<rect x="${SAMPLE.x}" y="${y}" width="${SAMPLE.w}" height="${CELL.h}" fill="#f1f1f1"/>` + box(SAMPLE.x, y, SAMPLE.w, .5) + hand(ch, SAMPLE.x + SAMPLE.w / 2, y + base());
    for (let v = 0; v < 3; v++) o += box(R.cellBox(row, v).x, y, CELL.w);
  });
  return o + `<text x="131" y="234" font-size="8.5" text-anchor="middle" ${FONT}>${style === 'cursive' ? 'Copy it three times, with the lines in and out.' : 'Copy the gray example into the three boxes.'}</text>`;
}
// Where a letter goes in its box. Shown on the site only, never printed.
const demo = (x, dy, ok, label) => `<g transform="translate(${x} 22) scale(1.3)">${box(0, 0, CELL.w)}<clipPath id="c${x}"><rect y="-14" width="64" height="85"/></clipPath><g clip-path="url(#c${x})">${hand('g', 32, base() + dy, ok ? '#1d2b6b' : '#777')}</g></g><text x="${x + 41.6}" y="122" font-size="12" font-weight="700" text-anchor="middle" fill="${ok ? '#14633c' : '#a3202c'}" ${FONT}>${ok ? '✓' : '✗'} ${label}</text>`;
const exampleArt = () => demo(0, 0, true, 'Just right') + demo(97, -17, false, 'Too high') + demo(194, 11, false, 'Too low');
const setsOf = g => SETS.map((s, i) => i).filter(i => SETS[i].group === g);
// Six sets to a page, for whichever groups were picked.
function sheetPages(groups) {
  const ids = groups.flatMap(setsOf), out = [];
  for (let i = 0; i < ids.length; i += 6) out.push(`<svg viewBox="0 0 612 792"><rect width="612" height="792" fill="#fff"/>${ids.slice(i, i + 6).map((id, k) => `<g transform="translate(${36 + k % 2 * 278} ${24 + (k >> 1) * 249})">${setSVG(id)}</g>`).join('')}</svg>`);
  return out;
}

let method = load('method', 'sheet');
const gotSet = id => SETS[id].chars.split('').reduce((t, c) => t + versions(c).length, 0);
const peek = id => SETS[id].chars.split('').map(ch => { const g = versions(ch)[0]; return g ? `<svg viewBox="${g.w / 2 - 400} -760 800 1060"><path transform="scale(1 -1)" d="${Reader.path(g)}"/></svg>` : `<i>${esc(ch)}</i>`; }).join('');
const nextSet = () => { const i = SETS.findIndex((_, i) => !gotSet(i)); return i < 0 ? 0 : i; };
function drawSheets() {
  const plain = method === 'plain';
  $$('[data-for]').forEach(h => h.hidden = h.dataset.for !== method);
  const cur = style === 'cursive'; $$('[data-style-for]').forEach(h => h.hidden = (h.dataset.styleFor === 'cursive') !== cur);
  $('#sheetpic').innerHTML = sheetPages([0])[0].replace(/^<svg[^>]*>|<\/svg>$/g, ''); $('#example').innerHTML = exampleArt(); $('#plainpic').innerHTML = plainArt();
  $('#which').innerHTML = style ? `Making your ${style} font. <button class="link" id="swap">Switch to ${cur ? 'print' : 'cursive'}</button>` : ''; $$('[data-choose]').forEach(b => b.setAttribute('aria-pressed', b.dataset.choose === style));
  $('#sheetpic').style.display = plain ? 'none' : '';
  const bad = Quality.rough(glyphs), done = SETS.filter((_, i) => gotSet(i)).length;
  $('#sheets').innerHTML = SHEETS.map((s, g) => `<section class="group"><h2>${s.name}</h2><div class="tiles">${setsOf(g).map(id => { const n = gotSet(id), off = SETS[id].chars.split('').some(c => [0, 1, 2].some(v => bad.has(c + v))); return `<button class="tile ${n ? (off ? 'off' : 'done') : ''}" data-retake="${id}" aria-label="${n ? 'Retake' : 'Scan'} ${esc(spaced(id))}"><span class="peek">${peek(id)}</span></button>`; }).join('')}</div></section>`).join('');
  $('#count').textContent = done ? `${done} of ${SETS.length} sets scanned. Click one to take it again.` : ''; $('#after').hidden = !done;
  const list = [...bad].filter(([k]) => ALL.includes(k[0]));
  $('#doubt-title').textContent = list.length ? `${list.length} letter${list.length > 1 ? 's are' : ' is'} hard to recognize` : 'Your letters look good';
  $('#doubt-say').textContent = list.length ? 'You can read everything else just fine.' : 'Every one is easy to recognize. You can move on.';
  $('#doubt').innerHTML = list.map(([k, why]) => { const ch = k[0], v = +k[1], g = glyphs[ch]?.[v], id = SETS.findIndex(s => s.chars.includes(ch)); return `<div class="bad"><div class="badpic">${g ? pic(g) : ''}</div><div><b>${esc(ch)}</b> <span>version ${v + 1}</span><p>${why}</p><div><button class="link" data-retake="${id}">Retake</button><button class="link" data-edit="${esc(ch)}" data-v="${v}">Draw it</button>${g ? `<button class="link" data-fine="${esc(ch)}" data-v="${v}">It's fine</button>` : ''}</div></div></div>`; }).join('');
  if ($('#allLetters').open) drawGrid(bad);
  $('#next').disabled = step === 3 && !anyNow(); $$('.prog button').forEach(b => b.disabled = +b.dataset.step > 3 && !anyNow());
}
$$('[data-method]').forEach(b => b.onclick = () => { method = b.dataset.method; save('method', method); drawSheets(); });
const picked = () => $$('[name=pack]:checked').map(c => +c.value);
$$('[name=pack]').forEach(c => c.onchange = () => { const n = sheetPages(picked()).length; $('#printAll').disabled = !n; $('#printAll').textContent = n ? `Print ${n} pages` : 'Pick something to print'; });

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
const printSheets = groups => { const go = () => printSVGs(sheetPages(groups), 'letter'); document.fonts.load('44px PatrickHand').then(go, go); };
$('#printAll').onclick = () => printSheets(picked());

// ---- Getting pictures ----
let job = null; // { set, canvas, img, marked }
const spaced = id => SETS[id].chars.split('').join(' ');
const shrink = (src, w, h, max) => { const z = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * z); c.height = Math.round(h * z); c.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0, c.width, c.height); return c; };
const wait = ms => new Promise(r => setTimeout(r, ms));
// `only` limits the reading to one set, for retakes.
async function openPhotos(files, only = null) {
  const read = [], best = {}, small = new Set(); let lost = null, missed = 0, wrongKind = false;
  toast('Reading your letters…'); await wait(40);
  for (const file of files) {
    let src;
    try { src = await createImageBitmap(file); } catch { toast('This browser can\'t open that picture. Save it as a JPEG or PNG and try again.'); return; }
    const canvas = shrink(src, src.width, src.height, 3000);
    if (method === 'plain') { job = { canvas, set: only ?? nextSet() }; toastOff(); return askCorners(false); }
    const img = Reader.normalize(canvas, true), all = Reader.findSets(Reader.normalize(canvas)), seen = all.filter(s => s.cursive === (style === 'cursive') && (only === null || s.set === only));
    if (all.length && !seen.length && all.some(s => s.cursive !== (style === 'cursive'))) { wrongKind = true; continue; }
    const good = seen.map(s => ({ id: s.set, r: Reader.readSet(img, s.quad, s.set) })).filter(x => x.r.found);
    good.forEach((x, i) => { // the same set can be in several pictures: keep the clearest
      const { scale } = seen.find(s => s.set === x.id), score = x.r.found * 10 + scale; if (score <= (best[x.id] || 0)) return;
      scale < 2 ? small.add(x.id) : small.delete(x.id); best[x.id] = score; store(x.id, x.r); if (!read.includes(x.id)) read.push(x.id);
    });
    if (!good.length) { missed++; if (!seen.length) lost = canvas; }
    await wait(0);
  }
  if (!read.length && wrongKind) return toast(kindMix());
  if (!read.length && lost && files.length === 1) { job = { canvas: lost, set: only ?? nextSet() }; toastOff(); return askCorners(true); }
  if (!read.length) return toast('The boxes in that picture look empty. Use a darker pen or more light.');
  finishRead(read, missed, [...small]);
}
const kindMix = () => style === 'cursive' ? 'That\'s a print sheet. Switch to print, or hold up a cursive one.' : 'That\'s a cursive sheet. Switch to cursive, or hold up a print one.';
const toastOff = () => $('#toast').classList.remove('on');
function store(id, r) { for (const c of SETS[id].chars) delete glyphs[c]; Object.assign(glyphs, r.glyphs); keep(); }
function finishRead(ids, missed = 0, small = []) {
  drawSheets();
  const off = [...Quality.rough(glyphs).keys()].filter(k => ids.some(id => SETS[id].chars.includes(k[0]))).length;
  toast(`Read ${ids.length > 4 ? `${ids.length} sets` : ids.map(spaced).join(', ')}.` + (off ? ` ${off} letter${off > 1 ? 's are' : ' is'} hard to recognize, see below.` : '') + (missed ? ` ${missed} picture${missed > 1 ? 's' : ''} couldn't be read.` : '') + (small.length ? ` ${small.map(spaced).join(', ')} looked far away. Retake closer if the letters look rough.` : ''));
}
function keep() { fontChanged = true; save('fontat', Date.now()); if (!save(KEY[style], glyphs)) toast('This browser won\'t save your letters. Download the font before you close this page.'); }
$('#photos').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) openPhotos(f); };

// ---- Camera: watches for a set, waits until it's close enough, takes several looks, keeps the sharpest ----
let stream, camRead = [], camOnly = null, pending = null;
const say = t => $('#cam-say').textContent = t;
const pic = g => `<svg viewBox="${g.w / 2 - 600} -880 1200 1320"><path transform="scale(1 -1)" d="${Reader.path(g)}"/></svg>`;
const nine = (id, set, bad) => SETS[id].chars.split('').map(ch => [0, 1, 2].map(v => `<span class="${bad.has(ch + v) ? 'off' : ''}">${set[ch]?.[v] ? pic(set[ch][v]) : ''}</span>`).join('')).join('');
function review(p) {
  pending = p; const on = !!p;
  $('#cam-review').hidden = $('#cam-keep').hidden = $('#cam-again').hidden = !on; $('#cam-view').hidden = on; $('#cam-done').hidden = on || method === 'plain'; $('#cam-file').hidden = on;
  if (on) {
    const bad = Quality.rough({ ...glyphs, ...p.r.glyphs }), n = SETS[p.id].chars.split('').reduce((t, c) => t + [0, 1, 2].filter(v => bad.has(c + v)).length, 0);
    $('#cam-review').innerHTML = nine(p.id, p.r.glyphs, bad); say(n ? `${spaced(p.id)}: the yellow ${n > 1 ? `${n} look` : 'one looks'} hard to recognize. Keep or retake?` : `${spaced(p.id)} looks good.`); $(n ? '#cam-again' : '#cam-keep').focus();
  }
}
async function openCamera(only = null) {
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 3840 }, height: { ideal: 2160 }, facingMode: 'environment' } }); }
  catch { toast('The camera isn\'t available. Allow camera access in your browser, or go to the Scan step and choose pictures instead.'); return; }
  const plain = method === 'plain', v = $('#video');
  camRead = []; camOnly = only; $('#cam-got').innerHTML = ''; $('#cam-box').innerHTML = ''; review(null); $('#snap').hidden = !plain;
  $('#cam-title').textContent = only === null ? 'Show one set at a time' : `Retake ${spaced(only)}`; $('#cam-done').textContent = only === null ? 'Done' : 'Cancel';
  say(plain ? 'Hold up one set of three letters, close enough to fill the picture, then take it.' : `Hold ${only === null ? 'one set' : spaced(only)} close, so it fills the dashed frame. The picture takes itself.`);
  v.srcObject = stream; $('#camera').showModal(); await v.play().catch(() => {});
  if (!plain) watch(stream);
}
$('#useCam').onclick = () => openCamera();
async function watch(mine) {
  const v = $('#video'); let looks = [], target = -1;
  while (stream === mine && $('#camera').open) {
    await wait(120);
    if (!v.videoWidth || pending) continue;
    const VW = v.videoWidth, VH = v.videoHeight, full = document.createElement('canvas'); full.width = VW; full.height = VH; full.getContext('2d').drawImage(v, 0, 0);
    const c = shrink(full, VW, VH, 2000), z = VW / c.width, all = Reader.findSets(Reader.normalize(c)), seen = all.filter(s => s.cursive === (style === 'cursive')), next = seen.find(s => camOnly === null ? !camRead.includes(s.set) : s.set === camOnly), show = next || seen[0];
    const need = Math.min(2.4, VW * .34 / Reader.SET.w), far = next && next.scale * z < need, W = c.width, H = c.height, fh = Math.min(H * .8, W * .45), fw = fh * 262 / 243;
    $('#cam-box').setAttribute('viewBox', `0 0 ${W} ${H}`);
    $('#cam-box').innerHTML = `<rect x="${(W - fw) / 2}" y="${(H - fh) / 2}" width="${fw}" height="${fh}" rx="14" vector-effect="non-scaling-stroke"/>` + (show ? `<polygon points="${show.quad.join(' ')}" class="${next ? (far ? 'far' : '') : 'got'}" vector-effect="non-scaling-stroke"/>` : '');
    if (all.length && !seen.length) { say(kindMix()); target = -1; looks = []; continue; }
    if (!next) { target = -1; looks = []; if (show) say(camOnly === null ? `You already have ${spaced(show.set)}. Hold up the next set.` : `That's ${spaced(show.set)}. Hold up ${spaced(camOnly)}.`); continue; }
    if (far) { say('Too far away. Move it closer until it fills the dashed frame.'); looks = []; continue; }
    if (next.fit < .35) { say('Hold it flat and still.'); continue; }
    if (next.set !== target) { target = next.set; looks = []; }
    say(`Reading ${spaced(target)}. Hold still…`);
    // Read from just this part of the picture, at the camera's full detail.
    const q = next.quad.map(p => p.map(n => n * z)), xs = q.map(p => p[0]), ys = q.map(p => p[1]), m = 30 * next.scale * z;
    const x0 = Math.max(0, Math.floor(Math.min(...xs) - m)), y0 = Math.max(0, Math.floor(Math.min(...ys) - m)), cw = Math.min(VW, Math.ceil(Math.max(...xs) + m)) - x0, ch = Math.min(VH, Math.ceil(Math.max(...ys) + m)) - y0;
    const part = document.createElement('canvas'); part.width = cw; part.height = ch; part.getContext('2d', { willReadFrequently: true }).drawImage(full, -x0, -y0);
    looks.push({ fit: next.fit, ...Reader.readSet(Reader.normalize(part, true), q.map(p => [p[0] - x0, p[1] - y0]), target) });
    if (looks.length < 5) continue;
    const grade = l => l.found + l.fit * 3 - l.dark * 3, best = looks.reduce((a, b) => grade(b) > grade(a) ? b : a); looks = [];
    if (!best.found) { say(`I can see ${spaced(target)}, but the boxes look empty. Try more light or a darker pen.`); await wait(1500); continue; }
    review({ id: target, r: best });
  }
}
$('#cam-again').onclick = () => { const id = pending.id; review(null); say(`Hold ${spaced(id)} close, so it fills the dashed frame.`); };
$('#cam-keep').onclick = () => {
  const { id, r } = pending; store(id, r); camRead.push(id); if (camOnly !== null) return $('#camera').close();
  $('#cam-got').insertAdjacentHTML('afterbegin', `<div><div class="peek">${peek(id)}</div></div>`); review(null);
  const left = SETS.findIndex((_, i) => !gotSet(i)); say(left < 0 ? 'That\'s every set. Click Done.' : `Kept. Hold up the next set, like ${spaced(left)}.`);
};
$('#cam-pics').onchange = e => { const f = [...e.target.files], only = camOnly; e.target.value = ''; if (f.length) { $('#camera').close(); openPhotos(f, only); } };
$('#camera').addEventListener('close', () => { stream?.getTracks().forEach(t => t.stop()); stream = null; pending = null; $('#video').srcObject = null; if (camRead.length) finishRead(camRead); });
$('#snap').onclick = () => {
  const v = $('#video'); if (!v.videoWidth) return;
  const c = shrink(v, v.videoWidth, v.videoHeight, 3000); $('#camera').close(); job = { canvas: c, set: camOnly ?? nextSet() }; askCorners(false);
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
const trio = (ch, bad) => `<div class="trio"><b>${esc(ch)}</b>${[0, 1, 2].map(v => {
  const g = glyphs[ch]?.[v];
  return `<button data-edit="${esc(ch)}" data-v="${v}" class="${g ? '' : 'none'} ${bad.has(ch + v) ? 'off' : ''}" aria-label="${esc(ch)}, version ${v + 1}${g ? '' : ', empty'}">${g ? pic(g) : ''}</button>`;
}).join('')}</div>`;
function drawGrid(bad = Quality.rough(glyphs)) {
  $('#grid').innerHTML = SETS.map((s, id) => gotSet(id) ? `<div class="setrow">${s.chars.split('').map(c => trio(c, bad)).join('')}<button class="btn line" data-retake="${id}" aria-label="Retake ${esc(spaced(id))}">Retake</button></div>` : '').join('');
}
$('#allLetters').ontoggle = () => { if ($('#allLetters').open) drawGrid(); };
$('[data-s="3"]').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const { retake, fine, edit, v } = b.dataset;
  if (retake !== undefined) openCamera(+retake);
  if (fine !== undefined) { glyphs[fine][v].ok = 1; keep(); drawSheets(); }
  if (edit !== undefined) startDraw(edit, +v);
});
const pad = $('#pad'), ctx = pad.getContext('2d'); let editing, pen = null, inked = false;
const clearPad = () => { ctx.clearRect(0, 0, 640, 640); inked = false; };
function startDraw(ch, v) {
  editing = { ch, v }; $('#draw-title').textContent = `Draw ${ch}, version ${v + 1}`;
  $('#draw-remove').hidden = !glyphs[ch]?.[v]; clearPad(); $('#draw').showModal();
}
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
  (glyphs[editing.ch] ||= [null, null, null])[editing.v] = { ...g, ok: 1 }; $('#draw').close(); keep(); drawSheets();
};
$('#draw-remove').onclick = () => { glyphs[editing.ch][editing.v] = null; $('#draw').close(); keep(); drawSheets(); };
$('#erase').onclick = () => { if (!confirm(`Delete all your ${style} letters from this browser? You would need to add your pictures again.`)) return; glyphs = fonts[style] = {}; keep(); drawSheets(); location.hash = '#make/1'; };

// ---- The font ----
const SAME = { '’': "'", '‘': "'", '“': '"', '”': '"', '–': '-', '—': '-' };
let shapes = new Map(); // character -> [{id, w}]
function grow(g, f) { return { w: Math.round((g.w - 64) * f + 64), c: g.c.map(c => c.map((v, i) => Math.round(i % 2 ? v * f : (v - 32) * f + 32))) }; }
// Characters ready to use. A capital you haven't written borrows an enlarged lowercase letter.
function fontSet(k = style) {
  const m = new Map(), versions = ch => (fonts[k][ch] || []).filter(Boolean);
  // Bring your usual lowercase height to a standard size, whether you write big or small.
  const tall = 'acemnorsuvwxz'.split('').flatMap(versions).map(g => { const y = g.c.flatMap(c => c.filter((_, i) => i % 2)); return Math.max(...y) - Math.min(...y); }).sort((a, b) => a - b);
  const f = tall.length ? Math.max(.6, Math.min(1.8, 400 / tall[tall.length >> 1])) : 1;
  for (const ch of ALL) {
    let v = versions(ch).map(g => grow(g, f));
    if (!v.length && k === 'print' && /[A-Z]/.test(ch)) v = versions(ch.toLowerCase()).map(g => grow(g, 1.4 * f));
    if (v.length) m.set(ch, v);
  }
  return m;
}
const nudges = load('nudges', {}), nudge = (a, b) => nudges[shown + ':' + a.ch + b.ch] || 0; // your own spacing fixes, by pair of letters
let shown = null, nextId = 0; // which style the shapes on the page are in
const made = new Map(), pulls = new Map(); // cropped letters and pair spacing already worked out
function drawDefs(k) {
  shapes = new Map(); shown = k; nextId = 0; made.clear(); pulls.clear(); let o = '';
  for (const [ch, list] of fontSet(k)) shapes.set(ch, list.map(g => { o += `<path id="g${nextId}" d="${Reader.path(g)}"/>`; return { id: nextId++, w: g.w, c: g.c, shape: g, ch }; }));
  $('#defs defs').innerHTML = o; fontChanged = false;
}
function cropped(s, i, o) { // a cursive letter with its tails cut to fit its neighbours
  const key = s.id + i + o; let f = made.get(key); if (f) return f;
  const a = Cursive.form(s.ch, s.shape, i, o); if (a.c === s.shape.c) f = { ...a, id: s.id, ch: s.ch };
  else { f = { ...a, id: nextId++, ch: s.ch }; $('#defs defs').insertAdjacentHTML('beforeend', `<path id="g${f.id}" d="${Reader.path(f)}"/>`); }
  made.set(key, f); return f;
}
function pull(a, b) { const k = a.id + '_' + b.id; let v = pulls.get(k); if (v === undefined) pulls.set(k, v = Quality.kern(a, b)); return v; }
// Lay out the letters of one word. Takes shapes (or null for a missing one), returns [{ g, x, w, join }] in font units.
function compose(list) {
  const flow = shown === 'cursive', J = list.map((a, i) => flow && a && list[i + 1] && Cursive.joins(a, list[i + 1])); let x = 0;
  const out = list.map((s, i) => s && (flow && /[a-zA-Z]/.test(s.ch) ? cropped(s, i && J[i - 1] ? Cursive.entry(list[i - 1], s) : 'full', J[i] ? 'cut' : 'full') : s));
  return out.map((g, i) => {
    const next = out[i + 1]; let w = g ? g.w : SPACE, join = null;
    if (g && next) { if (J[i]) { const k = 'j' + g.id + '_' + next.id; join = pulls.get(k); if (!join) pulls.set(k, join = Cursive.link(g, next, nudge(g, next))); w = join.D; } else w += pull(g, next) + nudge(g, next); }
    const r = { g, x, w, join }; x += w; return r;
  });
}
const SPACE = 270;
$('#download').onclick = () => {
  shown = style; fontChanged = true; let set = fontSet(), flows; const cur = style === 'cursive';
  if (cur) { // bake the joining lines into each letter
    const ends = []; set = new Map([...set].map(([ch, list], i) => { const b = list.map(g => Cursive.baked(ch, g) || g); ends[i] = [b.every(g => g.flow?.[0]), b.every(g => g.flow?.[1])]; return [ch, b]; })); flows = (a, b) => ends[a][1] && ends[b][0];
  }
  const name = cur ? 'My Cursive' : 'My Handwriting', file = new Blob([FontFile.build(set, name, SPACE, flows, (a, b) => nudges[style + ':' + a + b] || 0)], { type: 'font/ttf' }), a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name.replace(' ', '') + '.ttf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(`Font downloaded. Open the file and click Install, then pick ${name} in Word or Pages.`);
};

// ---- Getting around: #home, #make/0 to #make/4, #papers ----
const NEXT = { 1: 'Next', 2: 'I\'ve written them', 3: 'Finish my font' };
function route() {
  let [id, n] = location.hash.slice(1).split('/');
  if (!['home', 'make', 'papers'].includes(id)) id = 'home';
  if (id === 'papers' && !any()) { toast('Make your font first, then you can write papers with it.'); return location.replace('#make/' + Math.min(step, 3)); }
  if (id === 'make') {
    step = style ? Math.min(4, n === undefined ? step : +n || 0) : 0; if (step > 3 && !anyNow()) step = 3;
    save('step', step);
    $$('.step').forEach(s => s.hidden = +s.dataset.s !== step);
    $$('.prog button').forEach(b => { const i = +b.dataset.step; b.className = i < step ? 'past' : ''; b.disabled = i > 3 && !anyNow(); i === step ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); });
    $('#next').style.visibility = step ? '' : 'hidden'; $('#back').style.visibility = step === 0 ? 'hidden' : ''; $('#next').hidden = step === 4; $('#next').textContent = NEXT[step] || '';
    drawSheets(); $('#next').disabled = step === 3 && !anyNow();
    if (step === 4) { drawDefs(style); $('#proof').innerHTML = inkLine('This is my handwriting.', 'Hello, hello, hello'); const f = style === 'cursive' ? 'My Cursive' : 'My Handwriting'; $('#fname').textContent = f; }
  }
  $$('.view').forEach(v => v.hidden = v.id !== id);
  $$('[data-nav]').forEach(a => a.dataset.nav === id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  document.body.dataset.view = id;
  if (id === 'home') { const done = any(); $('#home-go').textContent = done ? 'Write a paper' : 'Make my font'; $('#home-go').href = done ? '#papers' : '#make'; $('#home-papers').textContent = 'Edit my font'; $('#home-papers').href = '#make/3'; $('#home-papers').hidden = !done; }
  if (id === 'papers') openEditor(); $('#remind').hidden = true; if (id === 'make' && step === 4) remind('font');
  scrollTo(0, 0);
}
document.addEventListener('click', e => {
  const c = e.target.closest('[data-choose]')?.dataset.choose; if (!c && e.target.id !== 'swap') return;
  setStyle(c || (style === 'cursive' ? 'print' : 'cursive')); save('picked', style); const to = c ? '#make/1' : anyNow() ? '#make/3' : '#make/1'; if (location.hash === to) route(); else location.hash = to;
});
$('#next').onclick = () => location.hash = '#make/' + (step + 1);
$('#back').onclick = () => location.hash = '#make/' + (step - 1);
$$('.prog button').forEach(b => b.onclick = () => location.hash = '#make/' + b.dataset.step);

// Pictures
$('#pic1').innerHTML = sheetPages([0])[0].replace(/^<svg[^>]*>|<\/svg>$/g, '');
$('#pic2').innerHTML = setSVG(0) + [0, 1, 2].flatMap(r => [0, 1, 2].map(v => { const b = Reader.cellBox(r, v); return hand('abc'[r], b.x + 31 + [-3, 4, 1][v], b.y + base() + [.5, -1, 0][v], '#1d2b6b', ` rotate(${[-4, 5, 0][v]})`); })).join('') + '<rect x="4" y="4" width="254" height="235" rx="6" fill="none" stroke="#ffb800" stroke-width="4"/>';
function plainArt() { return '<rect width="300" height="230" fill="#fff" stroke="#d5dceb"/>' + [0, 1, 2].flatMap(r => [0, 1, 2].map(v => hand('abc'[r], 70 + v * 80, 66 + r * 64, '#1d2b6b', ` rotate(${[-4, 5, 0][v]})`))).join(''); }
$('#say-cursive').innerHTML = `<svg viewBox="${SAYS[0]}" aria-hidden="true"><path d="${SAYS[1]}"/></svg>`;
$('#pic3').innerHTML = '<rect width="320" height="245" fill="#fff"/>' + [1, 2, 3, 4, 5, 6].map(i => `<path d="M0 ${i * 36}H320" stroke="#b5d0ea"/>`).join('') + '<path d="M44 0V245" stroke="#eba3b0"/>' + ['My big essay,', 'written by me', '(and my font)'].map((t, i) => `<text x="58" y="${70 + i * 36}" font-size="34" fill="#1d2b6b" ${HAND}>${t}</text>`).join('');
