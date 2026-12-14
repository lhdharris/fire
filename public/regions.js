// Regions (key R, or "regions" in the menu / tune panel): shapes drawn on the picture, each lit
// by a sound of its own choosing. Draw a shape around part of the fire, pick what it listens to
// (the volume, bass, kick, snare, hi-hats, vocals or treble), how loud that has to get before it
// lights, how much brighter (or darker) it gets and how long it lingers.
//
// The shapes are saved to public/regions.json through the dev server (PUT /regions), and the app
// ships that file: what is drawn here is what everyone gets. They are kept in video coordinates
// (x 0..1 left to right, y 0..1 bottom to top), so they stay on the same part of the fire whatever
// the window's shape.
//
// On the GPU every region is a soft mask in one channel of two RGBA textures (so at most 8), made
// again only when a shape changes; each frame only the regions' current strengths are sent.
import { NBANDS } from './audio.js';

export const SOUNDS = [
  { k: 'kick', name: 'kick', note: 'each beat of the kick drum' },
  { k: 'bass', name: 'bass', note: 'the bass line and low drums, below ~120 Hz' },
  { k: 'snare', name: 'snare', note: 'snare hits and claps' },
  { k: 'hats', name: 'hi-hats', note: 'hi-hats and cymbal ticks' },
  { k: 'vocals', name: 'vocals', note: 'voices and melody: guitar, keys, strings (~250 Hz – 3 kHz)' },
  { k: 'treble', name: 'treble', note: 'cymbals, air and shine, above ~3 kHz' },
  { k: 'volume', name: 'volume', note: 'how loud the music is, all of it together' },
];
const HITS = new Set(['kick', 'snare', 'hats']);   // a hit lights at once, then fades
const soundOf = k => SOUNDS.find(s => s.k === k) || SOUNDS[0];
// The audio's bands run log-spaced from 30 Hz to 14 kHz (see audio.js).
const bandAt = f => Math.round(NBANDS * Math.log(f / 30) / Math.log(14000 / 30));
const VOC = [bandAt(250), bandAt(3000)], TRE = [bandAt(3000), NBANDS];

export const MAX = 8;
// The sliders: [key, label, min, max, step, default, shown as]. The shape's light runs from "darkest"
// (music playing, its sound below "lights above") to "lightest" (its sound at full), each as a change
// from the footage: 0 unchanged, +60% brighter, −30% darker. With no music at all it is the footage.
const pct = v => Math.abs(v) < 0.005 ? 'unchanged' : (v < 0 ? '−' : '+') + Math.round(Math.abs(v) * 100) + '%' + (v < 0 ? ' darker' : ' brighter');
const KNOBS = [
  ['above', 'lights above', 0, 0.95, 0.01, 0.1, v => Math.round(v * 100) + '%'],
  ['low', 'darkest', -0.9, 2.5, 0.05, 0, pct],
  ['amount', 'lightest', -0.9, 2.5, 0.05, 0.6, pct],
  ['linger', 'fades over', 0.05, 2, 0.05, 0.3, v => v.toFixed(2) + ' s'],
  ['soft', 'soft edge', 0, 0.1, 0.005, 0.03, v => (v * 100).toFixed(1) + '%'],
];
const KNOB = Object.fromEntries(KNOBS.map(k => [k[0], k]));
const AREAS = [['flames', 'flames only'], ['all', 'everything']];

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const num = (x, d) => (typeof x === 'number' && isFinite(x) ? x : d);
// A region as saved, checked and put in range (anything missing or broken gets its default; a shape
// with fewer than 3 usable points is dropped).
function clean(r) {
  if (!r || !Array.isArray(r.pts)) return null;
  const pts = r.pts.filter(p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]))
    .map(p => [clamp(+p[0], 0, 1), clamp(+p[1], 0, 1)]);
  if (pts.length < 3) return null;
  const g = { pts, sound: SOUNDS.some(s => s.k === r.sound) ? r.sound : 'kick',
    area: AREAS.some(a => a[0] === r.area) ? r.area : 'flames' };
  for (const [k, , min, max, , def] of KNOBS) g[k] = clamp(num(r[k], def), min, max);
  return g;
}
const tidy = g => ({ sound: g.sound, low: g.low, amount: g.amount, above: g.above, linger: g.linger, soft: g.soft, area: g.area,
  pts: g.pts.map(p => [+p[0].toFixed(4), +p[1].toFixed(4)]) });

// Ramer–Douglas–Peucker: the fewest points that keep a drawn line within eps of where it went.
function simplify(P, eps) {
  if (P.length < 3) return P.slice();
  const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1;
  const stack = [[0, P.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let far = -1, fd = eps;
    for (let i = a + 1; i < b; i++) { const d = segDist(P[i], P[a], P[b]); if (d > fd) { fd = d; far = i; } }
    if (far >= 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return P.filter((_, i) => keep[i]);
}
function segDist(p, a, b) { const q = nearestOnSeg(p, a, b); return Math.hypot(p[0] - q[0], p[1] - q[1]); }
function nearestOnSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2, 0, 1) : 0;
  return [a[0] + t * dx, a[1] + t * dy];
}
const area = P => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
// Inside a shape (even-odd, as the masks are filled, so a shape drawn crossing itself matches).
function inside(p, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++)
    if ((P[i][1] > p[1]) !== (P[j][1] > p[1]) && p[0] < (P[j][0] - P[i][0]) * (p[1] - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c;
  return c;
}

// The masks: 320 × 180 (the clip's shape), row 0 at the bottom of the picture.
const W = 320, H = 180;
function boxBlur(src, dst, r, horiz) {   // running-sum box blur, edges held
  const n = 2 * r + 1, len = horiz ? W : H, lines = horiz ? H : W;
  for (let l = 0; l < lines; l++) {
    const at = i => horiz ? l * W + clamp(i, 0, W - 1) : clamp(i, 0, H - 1) * W + l;
    let s = 0;
    for (let i = -1 - r; i <= -1 + r; i++) s += src[at(i)];
    for (let i = 0; i < len; i++) { s += src[at(i + r)] - src[at(i - r - 1)]; dst[at(i)] = s / n; }
  }
}

export function createRegions({ gl, canvas, audio, aspect, panel, svg, onOpen, onClose }) {
  let regions = [], sel = -1, open = false, drag = null, confirmDel = false, saveMsg = '', saveTimer = 0, sliding = false, slideAt = 0;
  const undo = [];
  const lvl = new Float32Array(MAX), out = new Float32Array(MAX);
  let playing = 0;                  // 0 no music … 1 music playing (eased), so "darkest" only shows with music
  // While a darkest / lightest / soft edge slider is dragged (and a moment after), its shape is held
  // at that look on the picture, so you see what you are choosing.
  let hold = null;                  // { i, k, until }
  const RF = new Float32Array(MAX), RA = new Float32Array(MAX);
  let masksDirty = true;

  // ---------- the masks ----------
  const scratch = document.createElement('canvas'); scratch.width = W; scratch.height = H;
  const sctx = scratch.getContext('2d', { willReadFrequently: true });
  const buf = [new Uint8Array(W * H * 4), new Uint8Array(W * H * 4)], f = new Float32Array(W * H), tmp = new Float32Array(W * H);
  const tex = buf.map(b => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_2D, p, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, b);
    return t;
  });
  function buildMasks() {
    masksDirty = false;
    buf[0].fill(0); buf[1].fill(0);
    regions.forEach((g, i) => {
      sctx.clearRect(0, 0, W, H); sctx.fillStyle = '#fff'; sctx.beginPath();
      g.pts.forEach(([x, y], j) => j ? sctx.lineTo(x * W, (1 - y) * H) : sctx.moveTo(x * W, (1 - y) * H));
      sctx.closePath(); sctx.fill('evenodd');
      const d = sctx.getImageData(0, 0, W, H).data;
      for (let p = 0; p < W * H; p++) f[p] = d[p * 4 + 3] / 255;
      const r = Math.round(g.soft * W / 2);          // three box passes: a near-gaussian soft edge
      if (r > 0) for (let k = 0; k < 3; k++) { boxBlur(f, tmp, r, true); boxBlur(tmp, f, r, false); }
      const b = buf[i >> 2], ch = i & 3;
      for (let row = 0; row < H; row++) {           // canvas rows run top down; the texture's bottom up
        const to = (H - 1 - row) * W, from = row * W;
        for (let x = 0; x < W; x++) b[(to + x) * 4 + ch] = Math.round(f[from + x] * 255);
      }
    });
    tex.forEach((t, k) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf[k]); });
  }

  // ---------- listening: each region's sound, its meter level, and how much it lights ----------
  const avg = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += audio.bands[i]; return s / (b - a); };
  // k: how far the fire may answer at all (sleep winding down, the "music" strength setting).
  function step(dt, beat, quiet, k) {
    const cont = quiet ? null : { volume: Math.min(1, audio.level), bass: Math.min(1, audio.bass), vocals: avg(VOC[0], VOC[1]), treble: avg(TRE[0], TRE[1]) };
    const hit = quiet ? null : { kick: beat ? 0.6 + 0.4 * audio.beat : 0, snare: audio.snare || 0, hats: audio.hat || 0 };
    RF.fill(0); RA.fill(0);
    playing += ((quiet ? 0 : 1) - playing) * Math.min(1, dt * (quiet ? 0.5 : 2));
    const pv = hold && hold.until > performance.now() ? hold : null;
    regions.forEach((g, i) => {
      const fade = Math.exp(-dt / g.linger);
      if (HITS.has(g.sound)) lvl[i] = Math.max(lvl[i] * fade, hit ? hit[g.sound] : 0);
      else {
        const to = cont ? cont[g.sound] : 0;
        lvl[i] = to > lvl[i] ? to + (lvl[i] - to) * Math.exp(-dt / 0.03) : to + (lvl[i] - to) * fade;   // quick up, down over "fades over"
      }
      out[i] = clamp((lvl[i] - g.above) / (1 - g.above), 0, 1);
      let o = out[i], p = playing;
      if (pv && pv.i === i) { o = pv.k === 'low' ? 0 : 1; p = 1; }
      (g.area === 'all' ? RA : RF)[i] = (g.low * (1 - o) * p + g.amount * o) * k;
    });
  }
  function bind(u) {
    if (masksDirty) buildMasks();
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, tex[0]);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, tex[1]);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.uM0, 4); gl.uniform1i(u.uM1, 5);
    gl.uniform4fv(u.uRF0, RF.subarray(0, 4)); gl.uniform4fv(u.uRF1, RF.subarray(4, 8));
    gl.uniform4fv(u.uRA0, RA.subarray(0, 4)); gl.uniform4fv(u.uRA1, RA.subarray(4, 8));
    gl.uniform1f(u.uRegions, regions.length ? 1 : 0);
  }

  // ---------- saving (dev server) and undo ----------
  function load() {
    fetch('regions.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : []).then(j => {
      if (drag || undo.length) return;               // already being edited: keep what's on screen
      regions = (Array.isArray(j) ? j : []).map(clean).filter(Boolean).slice(0, MAX);
      masksDirty = true; render();
    }).catch(() => {});
  }
  function changed() {
    masksDirty = true; confirmDel = false;
    clearTimeout(saveTimer); saveTimer = setTimeout(persist, 400);
  }
  function persist() {
    fetch('regions', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Fire': '1' }, body: JSON.stringify(regions.map(tidy)) })
      .then(r => r.ok ? 'saved' : r.text().then(t => 'not saved: ' + (t || r.status)))
      .catch(() => 'not saved: the fire\'s server isn\'t running (start it with run.sh)')
      .then(m => { saveMsg = m; const el = panel.querySelector('.saved'); if (el) el.textContent = m; });
  }
  const snap = () => { undo.push(JSON.stringify({ regions, sel })); if (undo.length > 100) undo.shift(); };
  function doUndo() {
    if (!undo.length) return;
    const u = JSON.parse(undo.pop());
    regions = u.regions; sel = u.sel < regions.length ? u.sel : -1; lvl.fill(0); tipUntil = 0;
    changed(); render();
  }

  // ---------- the picture ↔ the screen ----------
  // The picture covers the canvas keeping its proportions (as the fire is drawn: see resize in app.js).
  let rect = canvas.getBoundingClientRect();
  const getScale = () => { const sa = rect.width / rect.height; return sa > aspect ? [1, aspect / sa] : [sa / aspect, 1]; };
  const toVid = (cx, cy) => {
    const s = getScale(), ux = (cx - rect.left) / rect.width, uy = 1 - (cy - rect.top) / rect.height;
    return [(ux - 0.5) * s[0] + 0.5, (uy - 0.5) * s[1] + 0.5];
  };
  const toScr = p => { const s = getScale(); return [((p[0] - 0.5) / s[0] + 0.5) * rect.width, (1 - ((p[1] - 0.5) / s[1] + 0.5)) * rect.height]; };
  const local = e => [e.clientX - rect.left, e.clientY - rect.top];

  // ---------- the shapes on the picture ----------
  const NS = 'http://www.w3.org/2000/svg';
  let polys = [], preview = null;
  function render() { drawSvg(); renderPanel(); }
  function drawSvg() {
    if (!open) { svg.innerHTML = ''; polys = []; return; }
    rect = canvas.getBoundingClientRect();
    svg.style.left = rect.left + 'px'; svg.style.top = rect.top + 'px';
    svg.style.width = rect.width + 'px'; svg.style.height = rect.height + 'px';
    svg.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
    const pts = P => P.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
    let h = '';
    regions.forEach((g, i) => {
      const P = g.pts.map(toScr), c = P.reduce((a, p) => [a[0] + p[0] / P.length, a[1] + p[1] / P.length], [0, 0]);
      h += `<polygon class="reg${i === sel ? ' sel' : ''}" points="${pts(P)}"/>` +
        `<text x="${c[0].toFixed(1)}" y="${c[1].toFixed(1)}" class="${i === sel ? 'sel' : ''}">${i + 1} ${soundOf(g.sound).name}</text>`;
    });
    if (sel >= 0 && regions[sel]) for (const p of regions[sel].pts.map(toScr)) h += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="5"/>`;
    h += `<polyline class="draw" points=""/>`;
    svg.innerHTML = h;
    polys = [...svg.querySelectorAll('polygon')];
    preview = svg.querySelector('polyline');
  }

  // What is under the pointer: a point of the chosen shape, the chosen shape (or its edge), another
  // shape, or empty picture. (Screen pixels for distances, so it feels the same at any size.)
  function hitTest(e) {
    const m = local(e), v = toVid(e.clientX, e.clientY);
    if (sel >= 0 && regions[sel]) {
      const P = regions[sel].pts.map(toScr);
      let best = -1, bd = 11;
      P.forEach((p, j) => { const d = Math.hypot(p[0] - m[0], p[1] - m[1]); if (d < bd) { bd = d; best = j; } });
      if (best >= 0) return { kind: 'pt', i: sel, j: best };
      let edge = -1, ed = 9;
      P.forEach((p, j) => { const d = segDist(m, p, P[(j + 1) % P.length]); if (d < ed) { ed = d; edge = j; } });
      if (edge >= 0 || inside(v, regions[sel].pts)) return { kind: 'shape', i: sel, edge };
    }
    for (let i = regions.length - 1; i >= 0; i--) if (i !== sel && inside(v, regions[i].pts)) return { kind: 'shape', i, edge: -1 };
    return { kind: 'empty' };
  }

  svg.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !open) return;
    e.preventDefault();
    rect = canvas.getBoundingClientRect();
    const h = hitTest(e);
    if (h.kind === 'empty') {
      if (regions.length >= MAX) { sel = -1; setTip(`${MAX} shapes at most: delete one to draw another.`); render(); return; }
      drag = { kind: 'draw', pts: [local(e)] };
    } else {
      if (sel !== h.i) { sel = h.i; confirmDel = false; render(); }
      drag = h.kind === 'pt' ? { kind: 'pt', i: h.i, j: h.j, moved: false }
        : { kind: 'shape', i: h.i, from: toVid(e.clientX, e.clientY), orig: regions[h.i].pts.map(p => p.slice()), moved: false };
    }
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', e => {
    if (!open) return;
    if (!drag) { const h = hitTest(e); svg.style.cursor = h.kind === 'pt' ? 'grab' : h.kind === 'shape' ? 'move' : regions.length >= MAX ? 'default' : 'crosshair'; return; }
    if (drag.kind === 'draw') {
      const m = local(e), last = drag.pts[drag.pts.length - 1];
      if (Math.hypot(m[0] - last[0], m[1] - last[1]) < 3) return;
      drag.pts.push(m);
      preview.setAttribute('points', drag.pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '));
    } else if (drag.kind === 'pt' || drag.kind === 'shape') {
      if (!drag.moved) { snap(); drag.moved = true; svg.style.cursor = drag.kind === 'pt' ? 'grabbing' : 'move'; }
      const v = toVid(e.clientX, e.clientY), g = regions[drag.i];
      if (drag.kind === 'pt') g.pts[drag.j] = [clamp(v[0], 0, 1), clamp(v[1], 0, 1)];
      else {
        // The whole shape moves with the pointer, but never off the picture.
        const xs = drag.orig.map(p => p[0]), ys = drag.orig.map(p => p[1]);
        const dx = clamp(v[0] - drag.from[0], -Math.min(...xs), 1 - Math.max(...xs)), dy = clamp(v[1] - drag.from[1], -Math.min(...ys), 1 - Math.max(...ys));
        g.pts = drag.orig.map(p => [p[0] + dx, p[1] + dy]);
      }
      masksDirty = true; drawSvg();
    }
  });
  function endDrag(e, cancelled) {
    const d = drag; drag = null;
    if (!d) return;
    if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
    if (d.kind === 'draw') {
      let len = 0; for (let i = 1; i < d.pts.length; i++) len += Math.hypot(d.pts[i][0] - d.pts[i - 1][0], d.pts[i][1] - d.pts[i - 1][1]);
      if (cancelled || len < 15) { if (!cancelled) { sel = -1; confirmDel = false; } render(); return; }   // a click: nothing chosen
      let eps = 2.5, P = simplify(d.pts, eps);
      while (P.length > 48) P = simplify(d.pts, eps *= 1.5);
      if (P.length > 2 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 4) P.pop();   // drawn back to the start
      if (P.length < 3 || area(P) < 200) { setTip('Too small to be a shape: draw around an area.'); render(); return; }
      snap();
      const used = new Set(regions.map(g => g.sound));
      const g = clean({ pts: P.map(p => toVid(p[0] + rect.left, p[1] + rect.top)), sound: (SOUNDS.find(s => !used.has(s.k)) || SOUNDS[0]).k });
      regions.push(g); sel = regions.length - 1; lvl[sel] = 0;
      changed(); render();
    } else if (d.moved) { changed(); render(); }
  }
  svg.addEventListener('pointerup', e => endDrag(e, false));
  svg.addEventListener('pointercancel', e => endDrag(e, true));
  // Double-click a point to remove it; double-click the chosen shape's edge to add one there.
  function editPoint(e) {
    if (!open || sel < 0) return;
    const h = hitTest(e), g = regions[sel];
    if (h.kind === 'pt' && h.i === sel) {
      if (g.pts.length <= 3) { setTip('A shape needs at least 3 points.'); return; }
      snap(); g.pts.splice(h.j, 1);
    } else if (h.kind === 'shape' && h.i === sel && h.edge >= 0) {
      const P = g.pts.map(toScr), a = P[h.edge], b = P[(h.edge + 1) % P.length], q = nearestOnSeg(local(e), a, b);
      const v = toVid(q[0] + rect.left, q[1] + rect.top);
      snap(); g.pts.splice(h.edge + 1, 0, [clamp(v[0], 0, 1), clamp(v[1], 0, 1)]);
    } else return;
    changed(); render();
  }
  svg.addEventListener('dblclick', e => { e.preventDefault(); editPoint(e); });
  svg.addEventListener('contextmenu', e => { e.preventDefault(); const h = hitTest(e); if (h.kind === 'pt') editPoint(e); });

  // ---------- the panel ----------
  let tipOverride = '', tipUntil = 0;
  const setTip = t => { tipOverride = t; tipUntil = performance.now() + 4000; const el = panel.querySelector('.tip'); if (el) el.textContent = t; };
  const tipText = () => performance.now() < tipUntil ? tipOverride
    : !regions.length ? 'Drag on the picture to draw a shape around part of the fire.'
      : sel < 0 ? 'Click a shape to change it, or drag on the picture to draw another.'
        : 'Drag the shape, or its points, to move them. Double-click its edge to add a point; double-click a point to remove it.';
  let meters = [];
  function renderPanel() {
    if (!open) return;
    let h = `<div class="head"><b>regions</b><span class="act${undo.length ? '' : ' off'}" data-ract="undo">undo</span><span class="act" data-ract="close">close</span></div>` +
      `<div class="tip">${tipText()}</div>`;
    regions.forEach((g, i) => {
      h += `<div class="ritem${i === sel ? ' on' : ''}" data-i="${i}">${i + 1} ${soundOf(g.sound).name}</div>`;
      if (i !== sel) return;
      h += `<div class="rbody">` +
        `<div class="lab">listens to</div><div class="opts">${SOUNDS.map(s => `<span class="opt${s.k === g.sound ? ' on' : ''}" data-sound="${s.k}">${s.name}</span>`).join('')}</div>` +
        `<div class="note">${soundOf(g.sound).note}</div>`;
      for (const [k, label, min, max, st] of KNOBS) {
        h += `<div class="row" data-k="${k}"><div class="lbl"><span>${label}</span><span class="v">${KNOB[k][6](g[k])}</span></div>` +
          (k === 'above' ? `<div class="meter"><div class="bars"><i class="lo"></i><i class="hi"></i></div><input type="range" min="${min}" max="${max}" step="${st}" value="${g[k]}"></div>` +
            `<div class="note">the bar is the sound now; the white part beyond the dot lights the shape</div>`
            : `<input type="range" min="${min}" max="${max}" step="${st}" value="${g[k]}">`) + `</div>`;
      }
      h += `<div class="note">drag darkest, lightest or soft edge to see the shape held at it</div>` +
        `<div class="lab">lights</div><div class="opts">${AREAS.map(([k, n]) => `<span class="opt${g.area === k ? ' on' : ''}" data-area="${k}">${n}</span>`).join('')}</div>` +
        `<div class="opts del">${confirmDel ? `<span class="opt" data-ract="delyes">delete</span><span class="opt" data-ract="delno">keep</span>` : `<span class="opt" data-ract="del">delete this shape</span>`}</div></div>`;
    });
    h += `<div class="foot"><span class="saved">${saveMsg}</span><br>ctrl+z undo · delete removes the chosen shape · double-click a slider to reset it · r closes</div>`;
    panel.innerHTML = h;
    meters = [...panel.querySelectorAll('.meter')];
  }
  panel.addEventListener('click', e => {
    const t = e.target.closest('[data-ract],[data-i],[data-sound],[data-area]'); if (!t) return;
    const g = regions[sel];
    if (t.dataset.ract === 'close') { close(); return; }
    if (t.dataset.ract === 'undo') doUndo();
    else if (t.dataset.ract === 'del') { confirmDel = true; renderPanel(); }
    else if (t.dataset.ract === 'delno') { confirmDel = false; renderPanel(); }
    else if (t.dataset.ract === 'delyes') removeSel();
    else if (t.dataset.i !== undefined) { const i = +t.dataset.i; sel = sel === i ? -1 : i; confirmDel = false; render(); }
    else if (t.dataset.sound && g && g.sound !== t.dataset.sound) { snap(); g.sound = t.dataset.sound; lvl[sel] = 0; changed(); render(); }
    else if (t.dataset.area && g && g.area !== t.dataset.area) { snap(); g.area = t.dataset.area; changed(); render(); }
  });
  function removeSel() {
    if (sel < 0) return;
    snap(); regions.splice(sel, 1);
    lvl.copyWithin(sel, sel + 1); lvl[MAX - 1] = 0;
    sel = -1; changed(); render();
    setTip('Removed. ctrl+z brings it back.');
  }
  const HOLD = 900;
  const previews = k => k === 'low' || k === 'amount' || k === 'soft';
  panel.addEventListener('pointerdown', e => {
    const row = e.target.closest('.row'); if (!row || sel < 0 || e.target.tagName !== 'INPUT' || !previews(row.dataset.k)) return;
    hold = { i: sel, k: row.dataset.k, until: Infinity };
  });
  const letGo = () => { if (hold && hold.until === Infinity) hold.until = performance.now() + HOLD; };
  window.addEventListener('pointerup', letGo); window.addEventListener('pointercancel', letGo);
  panel.addEventListener('input', e => {
    const row = e.target.closest('.row'), g = regions[sel]; if (!row || !g) return;
    if (previews(row.dataset.k) && !(hold && hold.until === Infinity && hold.k === row.dataset.k))
      hold = { i: sel, k: row.dataset.k, until: performance.now() + HOLD };   // arrow keys
    if (!sliding) { snap(); sliding = true; slideAt = performance.now(); const u = panel.querySelector('[data-ract="undo"]'); if (u) u.classList.remove('off'); }
    const k = row.dataset.k; g[k] = +e.target.value;
    row.querySelector('.v').textContent = KNOB[k][6](g[k]);
    if (k === 'soft') masksDirty = true;
    changed();
  });
  panel.addEventListener('change', () => { sliding = false; });
  panel.addEventListener('dblclick', e => {
    const row = e.target.closest('.row'), g = regions[sel]; if (!row || !g) return;
    const k = row.dataset.k; if (g[k] === KNOB[k][5]) return;
    // The double-click's first click already moved the slider (and saved the value before it for
    // undo): one undo should go back to that value, not to where the click put it.
    if (performance.now() - slideAt > 700) snap();
    g[k] = KNOB[k][5]; changed(); renderPanel();
    if (previews(k)) hold = { i: sel, k, until: performance.now() + HOLD };
  });
  // Sliders take the arrow keys, so the fire's own keys don't fire while one has focus.
  panel.addEventListener('keydown', e => { if (e.target.tagName === 'INPUT' && e.key !== 'Escape' && !((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z')) e.stopPropagation(); });

  // Each frame while open: the meters, and each shape's outline brightening as it lights.
  function frame() {
    if (!open) return;
    regions.forEach((g, i) => { if (polys[i]) polys[i].style.strokeOpacity = (i === sel ? 0.75 : 0.4) + (i === sel ? 0.25 : 0.6) * out[i]; });
    // The bars share the slider's scale (0 … its top, where the dot's centre travels), so the white
    // part starts exactly at the dot.
    const m = meters[0], g = regions[sel];
    if (m && g) {
      const top = KNOB.above[3], fr = x => clamp(x / top, 0, 1) * 100, l = lvl[sel], [lo, hi] = m.firstChild.children;
      lo.style.width = fr(Math.min(l, g.above)).toFixed(1) + '%';
      hi.style.left = fr(g.above).toFixed(1) + '%';
      hi.style.width = Math.max(0, fr(l) - fr(g.above)).toFixed(1) + '%';
    }
  }

  // ---------- opening and keys ----------
  function openPanel() {
    if (open) return;
    open = true; onOpen();
    panel.classList.remove('closing'); panel.classList.add('open'); svg.classList.add('open');
    render();
  }
  function close() {
    if (!open) return;
    if (drag) drag = null;
    open = false; confirmDel = false;
    panel.classList.remove('open'); panel.classList.add('closing'); svg.classList.remove('open');
    svg.innerHTML = ''; polys = [];
    setTimeout(() => panel.classList.remove('closing'), 160);
    onClose();
  }
  // Keys while open; returns true when it used the key.
  function keydown(e) {
    if (!open) return false;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); doUndo(); return true; }
    if (k === 'escape') { if (drag && drag.kind === 'draw') { drag = null; drawSvg(); } else if (sel >= 0) { sel = -1; confirmDel = false; render(); } else close(); return true; }
    if ((k === 'delete' || k === 'backspace') && sel >= 0) { e.preventDefault(); removeSel(); return true; }
    return false;
  }
  new ResizeObserver(() => { if (open) drawSvg(); }).observe(canvas);
  load();
  return { step, bind, frame, open: openPanel, close, isOpen: () => open, keydown, get count() { return regions.length; } };
}
