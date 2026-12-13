// Christmas pictures for the spark sculptures. The tree, snowman and reindeer drawings are
// copied from the music visualizer (../music-visualizer/public/shapes.js); the present is
// drawn the same way. Each is drawn in colour on a 600×600 canvas once; every picture then
// scatters fresh sparkle positions over it (evenly spread, a little extra on the outline so the
// silhouette reads), each taking the drawing's colour there. Near-black parts (coal eyes, buttons)
// are left out, since sparks can only add light.

const S = 600;
const RED = '#ff2234', DEEP_RED = '#b0101c', GREEN = '#19e061', DEEP_GREEN = '#0c9a40',
  SNOW = '#eef6ff', DIM_SNOW = '#b8c8de';

function cut(ctx, fn) {
  ctx.save(); ctx.globalCompositeOperation = 'destination-out'; fn(); ctx.restore();
}
function circle(ctx, x, y, r, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
function ellipse(ctx, x, y, rx, ry, rot, col) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); ctx.fill();
}
function poly(ctx, pts, col) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath(); ctx.fill();
}
function stroke(ctx, pts, w, col) {
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.stroke();
}
function star(ctx, x, y, r, col) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r;
    pts.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  poly(ctx, pts, col);
}

function drawTree(ctx) {
  // Three tiers of branches with drooping edges.
  const tier = (top, bot, half, col) => {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(300, top);
    ctx.lineTo(300 + half, bot);
    ctx.quadraticCurveTo(300 + half * 0.5, bot - 22, 300, bot - 6);
    ctx.quadraticCurveTo(300 - half * 0.5, bot - 22, 300 - half, bot);
    ctx.closePath(); ctx.fill();
  };
  ctx.fillStyle = DEEP_RED; ctx.fillRect(276, 470, 48, 78); // trunk
  tier(250, 490, 185, GREEN);
  tier(150, 360, 140, GREEN);
  tier(70, 240, 95, GREEN);
  // Garlands of snow.
  for (const [y0, y1, x0, x1] of [[150, 205, 245, 360], [255, 330, 205, 410], [355, 445, 170, 455]]) {
    ctx.strokeStyle = SNOW; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2, y1 + 20, x1, y1); ctx.stroke();
  }
  const orn = [[262, 175], [335, 215], [240, 290], [300, 318], [372, 282], [205, 405],
    [275, 430], [350, 395], [415, 440], [315, 125], [180, 460], [395, 345]];
  orn.forEach(([x, y], i) => circle(ctx, x, y, 14, i % 3 === 2 ? SNOW : RED));
  star(ctx, 300, 58, 40, SNOW);
}

function drawSnowman(ctx) {
  circle(ctx, 300, 448, 118, SNOW);
  circle(ctx, 300, 288, 86, SNOW);
  circle(ctx, 300, 160, 64, SNOW);
  // Stick arms.
  stroke(ctx, [222, 268, 150, 220, 92, 168], 9, DEEP_GREEN);
  stroke(ctx, [150, 220, 128, 176], 7, DEEP_GREEN);
  stroke(ctx, [378, 268, 452, 222, 510, 170], 9, DEEP_GREEN);
  stroke(ctx, [452, 222, 478, 182], 7, DEEP_GREEN);
  // Scarf.
  ctx.save(); ctx.translate(300, 222); ctx.rotate(0.04);
  ctx.fillStyle = RED; ctx.beginPath(); ctx.ellipse(0, 0, 72, 17, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  poly(ctx, [318, 225, 352, 225, 362, 318, 330, 322], RED);
  // Hat.
  ctx.fillStyle = GREEN; ctx.fillRect(222, 98, 156, 16);
  ctx.fillRect(250, 18, 100, 84);
  ctx.fillStyle = RED; ctx.fillRect(250, 78, 100, 16);
  // Carrot nose.
  poly(ctx, [298, 156, 362, 172, 298, 178], RED);
  // Coal eyes, mouth and buttons: drawn as near-black specks (not holes) so they stay
  // visible even when smoke drifts across them.
  const COAL = '#060606';
  circle(ctx, 274, 140, 12, COAL); circle(ctx, 326, 140, 12, COAL);
  for (let i = 0; i < 5; i++) {
    const a = 0.35 + i * 0.6;
    circle(ctx, 300 + Math.cos(a) * 34, 174 + Math.sin(a) * 16 + 6, 6.5, COAL);
  }
  for (const y of [268, 308, 348]) circle(ctx, 300, y, 13, COAL);
}

function drawReindeer(ctx) {
  // Side view facing left: snow-white body, neck, head, legs and antlers; only the nose is red.
  const body = SNOW;
  // Legs (behind body).
  stroke(ctx, [238, 360, 228, 458, 232, 548], 24, body);
  stroke(ctx, [278, 365, 292, 455, 286, 548], 22, body);
  stroke(ctx, [418, 355, 450, 438, 432, 548], 26, body);
  stroke(ctx, [452, 350, 488, 432, 476, 548], 24, body);
  for (const x of [232, 286, 432, 476]) ellipse(ctx, x - 4, 552, 17, 9, 0, DIM_SNOW);   // hooves
  ellipse(ctx, 345, 318, 150, 68, -0.05, body);          // body
  ellipse(ctx, 300, 330, 60, 52, 0, body);               // chest
  ellipse(ctx, 478, 268, 22, 12, -0.7, body);            // tail
  stroke(ctx, [242, 300, 204, 232, 180, 180], 74, body); // neck
  ellipse(ctx, 160, 168, 54, 38, -0.35, body);           // head
  ellipse(ctx, 110, 196, 38, 24, -0.25, body);           // muzzle
  ellipse(ctx, 196, 132, 26, 10, -0.9, body);            // ear
  // Antlers.
  const A = DIM_SNOW;
  stroke(ctx, [182, 138, 198, 98, 222, 62, 236, 22], 11, A);
  stroke(ctx, [198, 98, 168, 74, 152, 40], 9, A);
  stroke(ctx, [222, 62, 262, 48, 286, 24], 9, A);
  stroke(ctx, [211, 80, 246, 84], 8, A);
  stroke(ctx, [160, 140, 146, 100, 118, 72, 110, 32], 10, A);
  stroke(ctx, [146, 100, 110, 96, 86, 74], 8, A);
  stroke(ctx, [118, 72, 136, 44], 7, A);
  circle(ctx, 74, 192, 18, RED);                         // nose
  circle(ctx, 150, 156, 8, '#060606');                    // eye (coal)
}


function drawPresent(ctx) {
  ctx.fillStyle = GREEN; ctx.fillRect(140, 250, 320, 290);           // box
  ctx.fillStyle = DEEP_GREEN; ctx.fillRect(120, 205, 360, 60);       // lid
  ctx.fillStyle = RED; ctx.fillRect(276, 205, 48, 335); ctx.fillRect(140, 370, 320, 44);   // ribbon
  ellipse(ctx, 236, 168, 70, 36, 0.45, RED); ellipse(ctx, 364, 168, 70, 36, -0.45, RED);  // bow
  circle(ctx, 300, 196, 24, SNOW);
}

export const PICS = [
  { name: 'tree', draw: drawTree, size: 1 },
  { name: 'snowman', draw: drawSnowman, size: 1 },
  { name: 'reindeer', draw: drawReindeer, size: 0.95 },
  { name: 'present', draw: drawPresent, size: 0.72 },
];

const drawn = {};
function drawing(pic) {
  if (drawn[pic.name]) return drawn[pic.name];
  const c = document.createElement('canvas'); c.width = c.height = S;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  pic.draw(ctx);
  const img = ctx.getImageData(0, 0, S, S).data, fill = [], edge = [];
  const lit = i => img[i + 3] > 127 && img[i] * 0.3 + img[i + 1] * 0.59 + img[i + 2] * 0.11 > 20;
  let minX = S, maxX = 0, minY = S, maxY = 0;
  for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) {
    const i = (y * S + x) * 4;
    if (img[i + 3] > 127) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    if (!lit(i)) continue;
    fill.push(y * S + x);
    if (!lit(i - 4) || !lit(i + 4) || !lit(i - S * 4) || !lit(i + S * 4)) edge.push(y * S + x);
  }
  return (drawn[pic.name] = { img, fill, edge, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, h: maxY - minY });
}

// `count` sparkle positions over a picture: x, y in units of its height (centred, y up), and colour.
// Best-candidate sampling keeps them evenly spread: a loose mass, no clumps and no grid.
export function samplePic(pic, count) {
  const d = drawing(pic), pts = [], minD2 = [];
  const pick = src => { const p = src[(Math.random() * src.length) | 0]; return [(p % S + Math.random() - 0.5 - d.cx) / d.h, (d.cy - ((p / S) | 0) - Math.random() + 0.5) / d.h, p]; };
  for (let n = 0; n < count; n++) {
    const src = Math.random() < 0.3 && d.edge.length ? d.edge : d.fill;
    let best = null, bestD = -1;
    for (let k = 0; k < 10; k++) {
      const c = pick(src); let m = 1e9;
      for (const q of pts) { const dx = q.x - c[0], dy = q.y - c[1], dd = dx * dx + dy * dy; if (dd < m) m = dd; }
      if (m > bestD) { bestD = m; best = c; }
    }
    const i = best[2] * 4;
    pts.push({ x: best[0], y: best[1], col: [d.img[i] / 255, d.img[i + 1] / 255, d.img[i + 2] / 255] });
  }
  return pts;
}
