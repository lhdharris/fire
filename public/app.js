// Fire: real fireplace footage, enhanced and played along with the music.
// The video is real; on top of it, calmly: bass and beats send extra flame licks up out of
// the real flames, the treble and beats throw sparks, the firelight glow swells with the level,
// heat shimmers above the fire, and the footage plays a little faster for faster songs.
// Footage: "Burning Logs in a Fireplace" by Volodymyr Kostiev, Pexels (see README).
import { Audio } from './audio.js';
import { PICS, samplePic } from './xmas-shapes.js';
import { createRegions } from './regions.js';

const canvas = document.getElementById('gl');
const hint = document.getElementById('hint');
const fail = msg => { hint.textContent = msg; hint.classList.add('show'); fetch('/log?m=' + encodeURIComponent(msg.slice(0, 400))); throw new Error(msg); };
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'default' });
if (!gl) fail('This browser cannot draw the fire (no WebGL2).');

// ---------- settings ----------
const SENS = [['low', 0.7], ['normal', 1], ['high', 1.4]];
// RELEASE: the version people get, the desktop app (make-app.sh sets it to true in the app's copy):
// just the fire, with christmas (on to start), dull colours and sleep; no tuning, compare, clip or
// spark settings; always the chosen tuning.
const RELEASE = false;
// DESKTOP: inside the desktop app (desktop/preload.js provides it). It hears everything the computer
// plays by itself: on Linux through the app's own server (as run.sh does), on Windows and Mac through
// Chromium's system-audio capture, which the app grants without asking (see desktop/main.js).
const DESKTOP = window.fireDesktop || null;
const LOOPBACK = !!DESKTOP && DESKTOP.platform !== 'linux';
if (RELEASE) document.body.classList.add('release');
// How strongly the fire answers the music (menu: "music"). gentle = the chosen tuning as settled.
const REACT = [['gentle', 1], ['lively', 1.6], ['strong', 2.3]];
const settings = Object.assign({ sens: 'normal', sparks: true, swirl: true, dull: false, xmas: true, video: 'fire', react: 'lively' },
  JSON.parse(localStorage.getItem('fire.settings') || '{}'));
const save = () => localStorage.setItem('fire.settings', JSON.stringify(settings));
const qs = new URLSearchParams(location.search);
// ---------- tuning (the "tune" panel, key T): every amount at play, as a multiplier where
// 1 is the built-in tuning. Remembered. [key, label, group, min, max]
const TUNE_DEF = [
  ['overall', 'overall strength', 'picture', 0, 3],
  // Each zone of the flames, with its part of the sound: how dark it can dip (sound quiet) and
  // how bright it can rise (sound loud).
  ['baseDark', 'base (bass) · darkest', 'picture', 0, 3],
  ['baseLight', 'base (bass) · lightest', 'picture', 0, 3],
  ['bodyDark', 'body (mids) · darkest', 'picture', 0, 3],
  ['bodyLight', 'body (mids) · lightest', 'picture', 0, 3],
  ['tipsDark', 'tips (treble) · darkest', 'picture', 0, 3],
  ['tipsLight', 'tips (treble) · lightest', 'picture', 0, 3],
  ['zoneSpeed', 'zone response speed', 'picture', 0.2, 3],
  ['beatGlow', 'beat glow (base)', 'picture', 0, 3],
  ['spurts', 'flare spots', 'picture', 0, 3],
  ['speed', 'footage speed', 'picture', 0.5, 1.5],
  ['speedMusic', 'music changes speed', 'picture', 0, 3],
  ['sparks', 'amount', 'sparks', 0, 3],
  ['sparkBeat', 'bursts on beats', 'sparks', 0, 3],
  ['sparkTreble', 'more with treble', 'sparks', 0, 3],
  ['sparkSnare', 'sprays on snares', 'sparks', 0, 3],
  ['sparkHat', 'flicks on hi-hats', 'sparks', 0, 3],
  ['sparkTurn', 'treble turns them', 'sparks', 0, 3],
  ['sparkLife', 'lifetime', 'sparks', 0.3, 3],
  ['sparkBright', 'brightness', 'sparks', 0, 3],
  ['sparkSize', 'size', 'sparks', 0.4, 2.5],
  ['sparkSpeed', 'speed', 'motion', 0.2, 3],
  ['swirl', 'swirl of the air', 'motion', 0, 3],
  ['swirlMusic', 'music stirs the air', 'motion', 0, 3],
  ['vortex', 'swirls on beats', 'motion', 0, 3],
  ['updraft', 'updraft', 'motion', 0, 3],
  ['crackle', 'crackle flicks', 'motion', 0, 3],
];
// The chosen tuning (settled on 2026-12-13, sparks and speed raised 2026-12-14): what every visitor starts with, and what "reset" and
// double-click return to. Each value multiplies the built-in amount it names.
const TUNE_BASE = { overall: 0.45, baseDark: 0.5, baseLight: 1.2, bodyDark: 0, bodyLight: 1.15, tipsDark: 0.9,
  tipsLight: 1.35, zoneSpeed: 3, speed: 0.9, speedMusic: 3, sparks: 2, sparkBeat: 2.15, sparkTreble: 1,
  sparkSnare: 1.9, sparkHat: 1, sparkTurn: 1.3, sparkLife: 1, sparkBright: 1.35, sparkSize: 0.6, sparkSpeed: 1.15,
  swirl: 1, swirlMusic: 1.2, vortex: 1, updraft: 3, crackle: 1.1 };
const tuneDefault = k => TUNE_BASE[k] ?? 1;
const T = Object.fromEntries(TUNE_DEF.map(d => [d[0], tuneDefault(d[0])]));
if (!RELEASE) try { Object.assign(T, JSON.parse(localStorage.getItem('fire.tune') || '{}')); } catch (e) {}
const saveTune = () => localStorage.setItem('fire.tune', JSON.stringify(T));
// ?t_<key>=value sets one for this visit (testing), e.g. ?t_baseLight=3
if (!RELEASE) for (const d of TUNE_DEF) if (qs.has('t_' + d[0])) T[d[0]] = +qs.get('t_' + d[0]);
if (qs.has('dull')) settings.dull = true;
if (qs.has('xmas')) settings.xmas = true;
if (RELEASE) settings.xmas = true;   // the public version starts every visit in christmas mode

// ---------- the footage: one looping track, and two more layered in by the music ----------
// With no music it is simply the fire: one copy plays the whole 30 s clip and loops, joined by a
// 3 s crossfade into a second copy starting from the top, so the loop never jumps.
// Music brings in two more copies at other moments of the clip, laid over it. Each extra fades in
// and back out over the whole of its pass (a sin² curve) and restarts, at a random keyframe (seeks
// there are instant), only while invisible; the two are half a pass apart, so together they stay
// steady and no join ever shows. When the music stops they fade away and stop decoding.
const VIDEO_ASPECT = 16 / 9, NVID = 4, XFADE = 3;
// The clips to choose from. key: seconds between keyframes in the file (seeks land there
// instantly); speed: playback speed (the first is already slowed); punch: how strongly the fire
// reacts to the music; sparks: how many sparks it throws; see: how much to
// brighten this clip's picture when judging what is flame (a dark clip needs more). The subtle clip is a quiet, low fire,
// so everything on it is gentler.
const VIDEOS = {
  // fire-loop: frames 20–901 of fire.webm (the most alike end/start pair) plus two AI-interpolated
  // (RIFE v4.6) frames bridging back to the start, so it loops on a straight cut: one copy of the
  // fire on screen, never two layered. seamless: hard cut at the loop, no crossfade, no music layers.
  // pure: the footage exactly as filmed, plus only the music's zone brightening (see the shader).
  // fire-loop60: the same loop with AI-interpolated (RIFE v4.6) in-between frames: 60 fps, already
  // at the speed it is shown (0.7735× the 30 fps loop), so it plays at its own rate (speed 1/0.91
  // cancels the 0.91 below) and every screen refresh gets a new frame of fire. fire-loop.webm (30 fps)
  // is kept as the fallback: ?video=fire30.
  fire:   { file: 'fire-loop60', key: 4, fps: 60,   speed: 1 / 0.91, punch: 0.85, sparks: 0.5,  see: 1, seamless: true, layers: false, pure: true },
  fire30: { file: 'fire-loop', key: 128 / 30,     speed: 0.85, punch: 0.85, sparks: 0.5,  see: 1, seamless: true, layers: false, pure: true },
  subtle: { file: 'subtle', key: 48 * 1001 / 24000, speed: 1,  punch: 0.9,  sparks: 0.7, see: 2.2 },
  // An hour long, so it simply plays (no music layers needed to hide the loop); 720p, so the
  // whole picture is drawn at 720 rows and the sparks are no sharper than the fire.
  long:   { file: 'long',   key: 5,               speed: 1,    punch: 1,    sparks: 0.9, see: 1, walls: 1, layers: false, rows: 720 },
};
const VIDEO_LABELS = { fire: 'roaring', fire30: 'roaring (30 fps)', subtle: 'low and subtle', long: 'long (test)' };
const videoName = () => RELEASE ? 'fire' : VIDEOS[qs.get('video')] ? qs.get('video') : VIDEOS[settings.video] ? settings.video : 'fire';
let PROF = VIDEOS[videoName()], KEY_EVERY = PROF.key, PUNCH = PROF.punch;
const segStart = new Float32Array(NVID), segEnd = new Float32Array(NVID), wts = new Float32Array(NVID);
let mainCur = 0, mainX = 0, mainFadeFrom = -1;    // copies 0 and 1 take turns as the main track
let layers = 0, extrasOn = false;                 // layers: 0 quiet … 1 full music overlay (copies 2, 3)
wts[0] = 1;
function makeVideo() {
  const v = document.createElement('video');
  v.src = 'media/' + PROF.file + '.webm';   // ?video=subtle (or a menu choice) picks the clip
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  // In the page (tiny, behind the canvas): Firefox may slow or suspend decoding of video it
  // thinks nobody can see.
  v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;z-index:-1;pointer-events:none';
  document.body.appendChild(v);
  return v;
}
const vids = Array.from({ length: NVID }, makeVideo);
vids[0].play().catch(() => {});

// Only the main track's copies (0, 1) get blurred levels (mipmaps), for the glow and the "fire below"
// test; the music layers (2, 3) are only ever read sharp, which saves building them every frame.
const hasMips = i => i < 2;
function videoTex(_, i) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, hasMips(i) ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  return t;
}
const texs = vids.map(videoTex);
// Each video's frame is copied to the GPU only when it has actually changed (the footage is 30 fps,
// the screen up to 60). fresh[i]: that video has shown a frame since it was last restarted, so it
// is safe to mix it in (no black or stale frame).
// Frames are copied unflipped (the shaders flip instead). Firefox: in place into the existing texture
// (no reallocation), its fast path. Chromium (the desktop app): a whole new texImage2D each frame,
// because only that takes Chromium's GPU colour conversion; in-place updates convert every frame on
// the CPU, which held the fire to ~30 fps with the page's main thread 90% busy (measured 2026-12-14
// on a Ryzen 5650U: texImage2D gives a steady 60 fps, main thread mostly idle).
const WHOLE_UPLOAD = 'userAgentData' in navigator;
const lastT = vids.map(() => -1), fresh = vids.map((_, i) => i === 0), texW = vids.map(() => 0), texH = vids.map(() => 0);
function upload(i) {
  const v = vids[i];
  if (v.readyState < 2 || v.seeking || v.currentTime === lastT[i] || !v.videoWidth) return;
  lastT[i] = v.currentTime; fresh[i] = true;
  gl.bindTexture(gl.TEXTURE_2D, texs[i]);
  if (WHOLE_UPLOAD || texW[i] !== v.videoWidth || texH[i] !== v.videoHeight) {
    texW[i] = v.videoWidth; texH[i] = v.videoHeight;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
  } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, v);
  if (hasMips(i)) gl.generateMipmap(gl.TEXTURE_2D);
}
function restart(i, at) { fresh[i] = false; lastT[i] = -1; vids[i].currentTime = at; vids[i].play().catch(() => {}); }
// Start extra copy i on a new pass of `len` video-seconds, already `phase` of the way through it.
// Two video layers at most (the main track and one music layer); ?three brings back two music layers.
const TWO_LAYERS = !qs.has('three');
function startPass(i, len, phase) {
  const D = vids[i].duration, opts = [];
  len = Math.min(len, D - 1.5);                    // a short clip gets shorter passes
  for (let k = 0; k + len * (1 - phase) <= D - 0.25; k += KEY_EVERY) opts.push(k);
  const st = opts.length ? opts[Math.floor(Math.random() * opts.length)] : 0;
  segStart[i] = st - phase * len; segEnd[i] = Math.min(D - 0.25, st + (1 - phase) * len);
  restart(i, st);
}
// A clip that loops seamlessly by itself: the other main copy waits paused on its first frame
// (already decoded and uploaded) and takes over on a straight cut the moment this one ends.
// Nothing is ever mixed, so only one copy of the fire is on screen.
let seamArmed = false;
function loopSeamless() {
  const a = vids[mainCur], nb = 1 - mainCur, b = vids[nb], left = a.duration - a.currentTime;
  for (let i = 2; i < NVID; i++) if (!vids[i].paused && !(i === REF && refOn)) vids[i].pause();
  if (left > 2) seamArmed = false;
  else if (!seamArmed) { seamArmed = true; fresh[nb] = false; lastT[nb] = -1; b.pause(); b.currentTime = 0; }
  if (seamArmed && b.paused) upload(nb);
  if (seamArmed && fresh[nb] && (a.ended || left < 0.5 / (PROF.fps || 30))) {
    b.play().catch(() => {}); a.pause(); mainCur = nb; seamArmed = false;
  }
  wts.fill(0); wts[mainCur] = 1;
}
// Switch clips in place: every copy loads the new file and the main track starts from the top.
function setVideo(name) {
  PROF = VIDEOS[name]; KEY_EVERY = PROF.key; PUNCH = PROF.punch;
  mainCur = 0; mainX = 0; mainFadeFrom = -1; layers = 0; extrasOn = false; seamArmed = false;
  vids.forEach((v, i) => { v.pause(); v.src = 'media/' + PROF.file + '.webm'; fresh[i] = false; lastT[i] = -1; wts[i] = 0; });
  wts[0] = 1; vids[0].play().catch(() => {});
  pendingResize = true;
}
// The compare views' "original": its own copy (the last one, REF), always at the clip's own speed
// whatever the footage-speed slider says. While that slider is at 1 it is kept on the same moment as
// the fire (nudged back if it drifts); otherwise the two run apart. Plays only while comparing.
const REF = NVID - 1;
let refOn = false;
function refStep(baseRate) {
  const want = cmpMode() !== 'off', r = vids[REF], m = vids[mainCur];
  if (want && !refOn) {
    refOn = true; r.loop = true; fresh[REF] = false; lastT[REF] = -1;
    r.currentTime = m.currentTime; r.play().catch(() => {});
  } else if (!want && refOn) { refOn = false; r.loop = false; r.pause(); }
  if (!refOn) return;
  if (Math.abs(r.playbackRate - baseRate) > 0.01) r.playbackRate = Math.round(baseRate * 20) / 20;
  const d = Math.abs(r.currentTime - m.currentTime);
  if (Math.abs(musicSpeed - 1) < 0.03 && T.speed === 1 && d > 0.3 && d < m.duration - 1 && !r.seeking) r.currentTime = m.currentTime;
  upload(REF);
}
function loopVideos(rate, music, dt) {
  rate *= PROF.speed;
  const baseRate = rate / T.speed / musicSpeed;   // the original: none of the fire's speed changes
  // Speed changes are kept rare and small: each one can make the decoder hiccup.
  // (Steps of 0.01, only once the wanted rate has moved 0.02: fine enough for the music's gentle
  // ±10%, rare enough not to stutter, as the music's nudge eases over seconds.)
  vids.forEach((v, i) => { if (i !== REF || !refOn) if (Math.abs(v.playbackRate - rate) > 0.02) v.playbackRate = Math.round(rate * 100) / 100; });
  if (!vids.every(v => v.duration)) return;
  refStep(baseRate);
  if (PROF.seamless) { loopSeamless(); return; }
  // The main track: loop the whole clip, crossfading into the other main copy from the top.
  const a = vids[mainCur], nb = 1 - mainCur, b = vids[nb], left = a.duration - 0.1 - a.currentTime;
  if (left < XFADE + 1 && b.paused) { restart(nb, 0); mainFadeFrom = -1; }
  if (!b.paused) upload(nb);
  if (!b.paused && fresh[nb] && (left < XFADE || a.ended)) {
    if (mainFadeFrom < 0) mainFadeFrom = b.currentTime;
    mainX = Math.min(1, Math.max(0, (b.currentTime - mainFadeFrom) / XFADE));
  } else mainX = 0;
  if (mainX >= 1) { a.pause(); mainCur = nb; mainX = 0; mainFadeFrom = -1; }
  // The music layers: in over ~3 s, out over ~8 s.
  if (PROF.layers === false) music = false;
  layers += ((music ? 1 : 0) - layers) * Math.min(1, dt * (music ? 0.6 : 0.25));
  if (layers < 0.003 && !music) layers = 0;
  if (layers > 0 && !extrasOn) { extrasOn = true; if (TWO_LAYERS) startPass(2, 18, 0.35); else { startPass(2, 18, 0.25); startPass(3, 18, 0.75); } }
  if (layers === 0 && extrasOn) { extrasOn = false; vids[2].pause(); vids[3].pause(); }
  let e2 = 0, e3 = 0;
  if (extrasOn && TWO_LAYERS) {
    // Two layers: the main track plus one more, which fades in, plays a stretch from a random
    // place, fades out and comes back elsewhere.
    const v = vids[2], p = (v.currentTime - segStart[2]) / (segEnd[2] - segStart[2]);
    if (p >= 1 || v.ended) startPass(2, 14 + Math.random() * 8, 0);
    else {
      upload(2);
      const sn = Math.sin(Math.PI * Math.min(1, Math.max(0, p)));
      e2 = fresh[2] && !v.seeking ? sn * sn : 0;
    }
  } else if (extrasOn) {
    const ew = [0, 0];
    for (let i = 2; i < 4; i++) {
      const v = vids[i], p = (v.currentTime - segStart[i]) / (segEnd[i] - segStart[i]);
      if (p >= 1 || v.ended) {
        // Next pass: long enough that it peaks half a pass after the other one.
        const o = 5 - i, r = segEnd[o] - vids[o].currentTime;
        startPass(i, Math.min(24, Math.max(12, r + (8 + Math.random() * 2))), 0);
        continue;
      }
      upload(i);
      const sn = Math.sin(Math.PI * Math.min(1, Math.max(0, p)));
      ew[i - 2] = fresh[i] && !v.seeking ? sn * sn : 0;
    }
    const sum = ew[0] + ew[1];
    if (sum > 1e-3) { e2 = ew[0] / sum; e3 = ew[1] / sum; }
  }
  // Weights: the main track always; with music it gives up to 60% to the two layers.
  const share = TWO_LAYERS ? 0.5 * layers * e2 : 0.6 * layers * (e2 + e3 > 0 ? 1 : 0), m = 1 - share;
  if (TWO_LAYERS) e2 = e2 > 0 ? 1 : 0;
  wts[mainCur] = m * (fresh[mainCur] ? 1 - mainX : 0); wts[nb] = m * mainX;
  if (!fresh[mainCur]) wts[nb] = m;
  wts[2] = share * e2; wts[3] = share * e3;
}

// ---------- shaders ----------
const VS = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uA, uB, uC, uD;
uniform vec2 uScale; uniform vec4 uW;
uniform float uSurge; uniform float uSrcX[5], uSrcA[5];
const float BASE = 0.22;   // height of the fire's heart in the footage: flames always grow from here
// How much the flames above x are stretched upward: soft bumps around the active flame sources.
float lift(float x) {
  float k = 0.0;
  for (int i = 0; i < 5; i++) { float d = (x - uSrcX[i]) / 0.07; k += uSrcA[i] * exp(-d * d); }
  return k;
}
// uSee: how bright this clip's flames are compared to the main clip's (a dark clip's flames
// still count as flames).
uniform float uWalls, uSee, uMusic, uPunch, uLow, uMid, uHigh, uKick, uBass, uDip, uTime, uExposure, uFlare, uGlow, uShimmer, uSleep, uMaster, uDull, uGrain, uQuietDim, uPure, uRaw, uSplit, uRef; uniform vec3 uDipZ; uniform vec3 uZone; uniform vec4 uSp[2]; uniform float uBeatGlow;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v / 0.9375; }
// The copies: a weighted mix, with a copy's flames lifted towards full strength as it is mixed
// in (the lighter one partly wins), so overlapping flames stay clearly visible but still a
// little see-through, like real flame.
vec3 blend4(vec3 a, vec3 b, vec3 c, vec3 d) {
  vec3 avg = a * uW.x + b * uW.y + c * uW.z + d * uW.w;
  vec4 k = min(vec4(1.0), uW * 1.6);
  return max(avg, max(max(a * k.x, b * k.y), max(c * k.z, d * k.w)));
}
// Copies that are mixed out are not read at all (the textures are stored upside down: flip here).
vec3 vid(vec2 v) {
  v.y = 1.0 - v.y;
  vec3 a = vec3(0.0), b = a, c = a, d = a;
  if (uW.x > 0.0) a = texture(uA, v).rgb;
  if (uW.y > 0.0) b = texture(uB, v).rgb;
  if (uW.z > 0.0) c = texture(uC, v).rgb;
  if (uW.w > 0.0) d = texture(uD, v).rgb;
  return blend4(a, b, c, d);
}
// Blurred reads (glow, fire below) come from the main track alone: plenty for a soft estimate.
vec3 vidL(vec2 v, float lod) {
  v.y = 1.0 - v.y;
  vec3 c = vec3(0.0);
  if (uW.x > 0.0) c += textureLod(uA, v, lod).rgb * uW.x;
  if (uW.y > 0.0) c += textureLod(uB, v, lod).rgb * uW.y;
  return c / max(1e-4, uW.x + uW.y);
}
float lum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
// The base of the fire in the footage (logs and the low flames, traced on the clip): a soft oval
// that narrows as it rises, as the flames do. The bass lights only inside it, so the bricks either
// side never take on its contrast. 1 inside, fading to 0 over its soft edge.
float baseArea(vec2 v) {
  vec2 d = (v - vec2(0.5, 0.17)) / vec2(0.25, 0.27);
  return 1.0 - smoothstep(0.7, 1.0, length(d));
}
// The drawn regions (key R, see regions.js): each a soft shape in one channel of two masks, lit by
// its own sound. uRF*: how much each brightens (or, below 0, darkens) the flames inside it; uRA*:
// everything inside it, bricks too.
uniform sampler2D uM0, uM1; uniform vec4 uRF0, uRF1, uRA0, uRA1; uniform float uRegions;
float regionLight(vec2 v, float flm) {
  if (uRegions < 0.5) return 1.0;
  vec4 a = texture(uM0, v), b = texture(uM1, v);
  return max(0.0, 1.0 + flm * (dot(a, uRF0) + dot(b, uRF1)) + dot(a, uRA0) + dot(b, uRA1));
}
vec3 flameRamp(float t) {
  vec3 c = vec3(0.8, 0.15, 0.02) * smoothstep(0.0, 0.3, t);
  c = mix(c, vec3(1.0, 0.45, 0.08), smoothstep(0.25, 0.55, t));
  c = mix(c, vec3(1.0, 0.75, 0.35), smoothstep(0.55, 0.85, t));
  return mix(c, vec3(1.0, 0.92, 0.75), smoothstep(0.85, 1.0, t));
}
void main() {
  vec2 v = (vUv - 0.5) * uScale + 0.5;                          // cover the screen, keep proportions
  // Side by side (key B): each half shows the whole picture (outside it: black); the left half
  // is the footage exactly as filmed.
  if (v.x < 0.0 || v.x > 1.0 || v.y < 0.0 || v.y > 1.0) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  // Overlap (compare): left of the divider the footage as filmed, right of it the fire as shown.
  if (uRaw > 0.5 || vUv.x < uSplit) { o = vec4(uRef > 0.5 ? texture(uD, vec2(v.x, 1.0 - v.y)).rgb : vid(v), 1.0); return; }
  // How much real fire is just below this point (blurred, so it is smooth).
  float below = 0.0;
  for (int i = 1; i <= 4; i++) below = max(below, lum(vidL(v - vec2(0.0, 0.03 * float(i)), 3.0)));
  float fireBelow = smoothstep(0.35, 0.8, below * uSee);
  // Heat shimmer above the flames.
  vec2 hz = (vec2(noise(v * vec2(60.0, 34.0) + vec2(0.0, -uTime * 4.0)), noise(v * vec2(60.0, 34.0) + vec2(9.0, -uTime * 4.0))) - 0.5)
            * 0.006 * uShimmer * fireBelow;
  vec3 c = vid(v + hz);
  // The footage's own colours are kept exactly: everything below only makes each pixel brighter
  // or darker (scaling all three channels together), never changes its colour.
  float l = lum(c), flame = smoothstep(0.4, 0.75, l);
  vec3 c0 = c;
  // Pure (the roaring clip): the footage exactly as filmed, and the music only lights zones of
  // the flames: the base with the bass, the body with the mids, the tips with the treble. While
  // music plays each zone runs from ~20% darker than the footage (its part of the sound quiet) up
  // to its peak (loud), so the whole range of the sound shows without anything getting over-bright;
  // with no music it is the footage. No glow, flares, thump, contrast, dip, shimmer or dimming
  // (fewer sparks: the clip's sparks setting). All three channels scale together (colours
  // never shift) and nothing is pushed past full, so no flame turns white: the brightening shows in
  // the parts with room to brighten (the orange flames, glowing logs and embers).
  if (uPure > 0.5) {
    float h = v.y - BASE, flm = smoothstep(0.12, 0.4, l * uSee);
    float wl = 1.0 - smoothstep(0.05, 0.2, h);
    float wm = smoothstep(0.05, 0.2, h) * (1.0 - smoothstep(0.3, 0.45, h));
    float wh = smoothstep(0.3, 0.45, h);
    vec3 dk = uDipZ * uMusic;                        // how far each quiet zone dips (times the punch)
    float zl = uLow * uZone.x - dk.x * (1.0 - uLow) + uKick * uBeatGlow, zm = uMid * uZone.y - dk.y * (1.0 - uMid), zh = uHigh * uZone.z - dk.z * (1.0 - uHigh);
    c = c0 * (1.0 + flm * (wl * zl * baseArea(v) + wm * zm + wh * zh) * uPunch);
    // Flare spots: now and then one or two places in the flames glow brighter for a moment
    // (uSp[i]: x, y, strength, width), a soft oval a little taller than wide; the flames' own
    // colours, only brighter (and capped below, so nothing turns white).
    for (int i = 0; i < 2; i++) {
      vec4 sp = uSp[i];
      if (sp.z <= 0.0) continue;
      vec2 d = vec2((v.x - sp.x) / sp.w, (v.y - sp.y) / (sp.w * 2.0));
      c *= 1.0 + flm * exp(-dot(d, d)) * sp.z * 0.7;
    }
    c *= regionLight(v, flm);
    float m = max(c.r, max(c.g, c.b)), m0 = max(c0.r, max(c0.g, c0.b));
    if (m > 1.0) c /= m;
    o = vec4(c * uMaster, 1.0);
    return;
  }
  c *= uExposure;
  c *= regionLight(v, smoothstep(0.3, 0.7, lum(c) * uSee));
  // Firelight glow, swelling with the music: brightens each pixel by the light around it.
  vec3 glow = vidL(v, 6.0);
  c *= 1.0 + min(1.0, lum(glow) * uSee) * uGlow * 0.8;
  // Music: at one or two spots along the fire (a different place each beat) the real flames flare
  // brighter for a moment. Nothing moves or warps: only the flames' own light changes.
  float lk = min(1.0, lift(v.x) + uSurge * 0.2);
  float fl = smoothstep(0.3, 0.7, lum(c) * uSee) * smoothstep(BASE - 0.1, BASE + 0.1, v.y);
  c *= 1.0 + lk * fl * 0.33 * uPunch;
  c *= 1.0 + 0.25 * lk * uPunch * fireBelow;      // a soft bloom around the flaring flames
  // The song's spectrum by height: the base of the fire answers the lows (bass line), the body
  // of the flames the mids (vocals, melody, chords), the tips the highs (cymbals, air). Only the
  // flames' own light changes, so it reads as the fire itself playing the music.
  {
    float h = v.y - BASE, flm = smoothstep(0.3, 0.7, lum(c) * uSee);
    float wl = 1.0 - smoothstep(0.05, 0.2, h);
    float wm = smoothstep(0.05, 0.2, h) * (1.0 - smoothstep(0.3, 0.45, h));
    float wh = smoothstep(0.3, 0.45, h);
    c *= 1.0 + flm * (wl * uLow * uZone.x + wm * uMid * uZone.y + wh * uHigh * uZone.z) * uPunch;
    c *= 1.0 + uKick * (0.28 * flm + 0.08) * uPunch;        // the kick drum: the whole fire thumps
  }
  // Walls (clips with walls > 0): the firelight on the fireplace swells with the music and the kick.
  c *= 1.0 + (1.0 - flame) * uWalls * (uGlow * 1.1 + uKick * 0.35) * uPunch;
  // Bass: the darks deepen and the brights brighten, up to 12% each at full bass (times the punch).
  float bl = lum(c) * uSee;
  c *= mix(1.0 - 0.12 * uPunch * uBass, 1.0 + 0.12 * uPunch * uBass, smoothstep(0.12, 0.55, bl));
  // Between the beats (music playing, bass gone quiet) the whole fire dips darker: the darks
  // most (up to 14%), the flames a little (8%), times the punch. Each hit lifts it straight back.
  c *= 1.0 - min(0.6, uDip * uPunch * mix(0.14, 0.08, smoothstep(0.12, 0.55, bl)));
  // The back wall and bricks light up with the base of the fire (the bass line), as if lit by it:
  // most where the firelight already falls, less in the far dark corners; flames excluded.
  c *= 1.0 + (1.0 - flame) * uLow * 0.35 * uPunch * (0.35 + 0.65 * min(1.0, lum(glow) * uSee * 2.5));
  // Past full brightness, scale the whole colour down softly rather than letting a channel clip
  // (clipping shifts the colour: orange brick turns yellow, flames go flat white).
  // The white-hot cores don't take the music's brightening (it would spread them into a wide
  // white blaze): they stay a touch below the footage's own brightness, while the orange and
  // yellow flames around them, and the walls, carry the reaction.
  float gain = lum(c) / max(lum(c0), 1e-3);
  c = c0 * mix(gain, min(gain, 1.0), smoothstep(0.55, 0.85, l));
  // Only what the music pushed past the footage's own brightness is eased; the footage itself is
  // never touched.
  float mx = max(c.r, max(c.g, c.b)), T = max(0.9, max(c0.r, max(c0.g, c0.b)));
  if (mx > T) c *= (T + (1.0 - T + 1e-4) * (1.0 - exp(-(mx - T) / 0.1))) / mx;
  // Sleep (last 5 minutes): the colour drains steadily away and the flames dull (highlights
  // softened), while the master fade takes it all down to black.
  float drain = smoothstep(0.0, 0.9, uSleep);
  c = mix(c, vec3(lum(c)), drain);
  c = c / (1.0 + uSleep * 2.0 * c);
  // Dull colours (only with ?dull), fade, grain (±half a step, invisible dither against banding).
  float lc = lum(c);
  c = mix(c, vec3(lc), uDull * 0.2) * (1.0 - uDull * 0.06);
  c *= (1.0 - uQuietDim) * uMaster;   // with no music the picture rests 25% darker
  c += (hash(gl_FragCoord.xy + uGrain) - 0.5) / 255.0;
  o = vec4(c, 1.0);
}`;
const SPARK_VS = `#version 300 es
in vec2 aPos; in vec4 aCol; in float aSize; uniform vec2 uScale; uniform float uPx; uniform vec4 uW; uniform sampler2D uA, uB;
out vec4 vCol; out float vMagic; out float vPic;
void main() {
  vec2 s = (aPos - 0.5) / uScale;                             // video coords → screen
  gl_Position = vec4(s * 2.0, 0.0, 1.0);
  // Size code: christmas sparkles are negative, +10 means behind the flames; picture sparks are
  // 20 + how far they have turned from ember into sparkle (0..19), plus their size (always < 1).
  float sz = abs(aSize), behind = 0.0; vPic = -1.0;
  if (sz > 15.0) { vPic = (floor(sz) - 20.0) / 19.0; sz = fract(sz); }
  else { behind = sz > 5.0 ? 1.0 : 0.0; sz -= behind * 10.0; }
  vMagic = aSize < 0.0 ? 1.0 : 0.0;
  vCol = aCol;
  if (vMagic > 0.5) {
    // Layering: how bright the real flames are here. Sparkles behind the fire vanish into bright
    // flame and are smaller and dimmer (further away); those in front are only softened a little.
    vec2 tp = vec2(aPos.x, 1.0 - aPos.y);
    vec3 f = (textureLod(uA, tp, 2.0).rgb * uW.x + textureLod(uB, tp, 2.0).rgb * uW.y) / max(1e-4, uW.x + uW.y);
    float fire = smoothstep(0.35, 0.85, dot(f, vec3(0.3, 0.59, 0.11)));
    vCol.a *= behind > 0.5 ? (1.0 - fire) * 0.75 : 1.0 - 0.35 * fire;
    sz *= behind > 0.5 ? 0.75 : 1.0;
  }
  gl_PointSize = max(1.0, sz * uPx / uScale.y);
}`;
const SPARK_FS = `#version 300 es
precision mediump float; in vec4 vCol; in float vMagic; in float vPic; out vec4 o; uniform float uMaster, uDull, uSleep;
void main() {
  vec2 q = (gl_PointCoord - 0.5) * 2.0;
  float d2 = dot(q, q);
  vec3 c = vCol.rgb;
  float a, cover = 0.0;
  if (vMagic > 0.5) {
    // Christmas sparkle: a small solid coloured core (so it stays red/green/white over the fire),
    // a wide soft glow in its own colour, and a faint star glint.
    // Picture sparkles have a little less glow, so the shape stays readable.
    float pic = vPic >= 0.0 ? 1.0 : 0.0;
    float core = exp(-d2 * mix(40.0, 28.0, pic));
    float halo = exp(-d2 * 5.0) * mix(0.55, 0.3, pic);
    float glint = (exp(-abs(q.x) * 22.0) * exp(-abs(q.y) * 4.0) + exp(-abs(q.y) * 22.0) * exp(-abs(q.x) * 4.0)) * mix(0.35, 0.25, pic);
    a = core + halo + glint;
    cover = core * 0.6;
    c = mix(c, vec3(1.0), core * 0.25);           // a hot pale centre
    if (pic > 0.5) { a = mix(exp(-d2 * 4.0), a, vPic); cover *= vPic; }   // starts as a plain ember
  } else {
    a = exp(-d2 * 4.0);
  }
  float k = vCol.a * uMaster;
  // Sleep: the colour drains and the glow dulls along with the fire.
  float drain = smoothstep(0.0, 0.9, uSleep);
  c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))), drain) * (1.0 - 0.6 * uSleep);
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(c, vec3(l), uDull * 0.2) * (1.0 - uDull * 0.06);
  o = vec4(c * min(a, 1.5) * k, min(cover * k, 1.0));   // premultiplied: the core covers, the glow adds light
}`;
function program(vs, fs, attrs) {
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) fail('Shader: ' + gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
  attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) fail('Shader: ' + gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
  return { p, u };
}
const main = program(VS, FS, ['aPos']), sparkP = program(SPARK_VS, SPARK_FS, ['aPos', 'aCol', 'aSize']);
const quadVao = gl.createVertexArray(); gl.bindVertexArray(quadVao);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

// ---------- sparks (in video coordinates: x 0..1, y 0 bottom .. 1 top) ----------
const S = 360, SSTRIDE = 7;
const sx = new Float32Array(S), sy = new Float32Array(S), svx = new Float32Array(S), svy = new Float32Array(S);
const slife = new Float32Array(S).fill(1), smax = new Float32Array(S).fill(1), sseed = new Float32Array(S);
const smagic = new Int8Array(S);    // 0 = ember spark; 1..3 = christmas sparkle (red, green, snow)
const MAGIC = [null, [1.0, 0.06, 0.1], [0.08, 1.0, 0.3], [1.0, 1.0, 1.0]];   // the visualizer's palette
const SH_MAX = 360;                 // room for a christmas spark picture (see below)
const sverts = new Float32Array((S + SH_MAX) * SSTRIDE);
const sparkVao = gl.createVertexArray(); gl.bindVertexArray(sparkVao);
const sparkBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuf);
gl.bufferData(gl.ARRAY_BUFFER, sverts.byteLength, gl.DYNAMIC_DRAW);   // allocated once, refilled each frame
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 28, 0);
gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 8);
gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
gl.bindVertexArray(null);
let sparkNext = 0, nSparks = 0;
// Where the flames are right now: a tiny copy of the main track's frame (64×36), refreshed a few
// times a second. Sparks start in the flames (mostly near their tops), so they come out of the fire
// itself whatever the clip.
const FM_W = 64, FM_H = 36, fmCanvas = document.createElement('canvas');
fmCanvas.width = FM_W; fmCanvas.height = FM_H;
const fmCtx = fmCanvas.getContext('2d', { willReadFrequently: true });
const fmCdf = new Float32Array(FM_W * FM_H), fmTip = new Float32Array(FM_W * FM_H);
let fmTotal = 0, fmTipTotal = 0, fmAt = -1e9;
function updateFlameMap(now) {
  const v = vids[mainCur];
  if (now - fmAt < 250 || v.readyState < 2) return;
  fmAt = now;
  try { fmCtx.drawImage(v, 0, 0, FM_W, FM_H); } catch (e) { return; }
  const d = fmCtx.getImageData(0, 0, FM_W, FM_H).data, w = new Float32Array(FM_W * FM_H);
  for (let k = 0; k < FM_W * FM_H; k++) {
    const l = (0.3 * d[k * 4] + 0.59 * d[k * 4 + 1] + 0.11 * d[k * 4 + 2]) / 255 * PROF.see;
    const t = Math.min(1, Math.max(0, (l - 0.45) / 0.4));
    w[k] = t * t * (3 - 2 * t);
  }
  let a = 0, b = 0;
  for (let k = 0; k < FM_W * FM_H; k++) {
    const above = k >= FM_W ? w[k - FM_W] : 0;
    a += w[k]; fmCdf[k] = a;
    b += w[k] * (1 - 0.7 * above); fmTip[k] = b;   // the flames' upper edges: flame here, less above
  }
  fmTotal = a; fmTipTotal = b;
}
// A random point in the flames (tips: near their tops), in video coordinates; null if none seen.
function flamePoint(tips) {
  const cdf = tips ? fmTip : fmCdf, tot = tips ? fmTipTotal : fmTotal;
  if (tot < 2) return null;
  const r = Math.random() * tot;
  let lo = 0, hi = cdf.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (cdf[m] < r) lo = m + 1; else hi = m; }
  return [(lo % FM_W + Math.random()) / FM_W, 1 - (Math.floor(lo / FM_W) + Math.random()) / FM_H];
}
function spark(power, magic = 0, x, y) {
  if (x === undefined || y === undefined) {
    const p = flamePoint(Math.random() < 0.7);
    if (p) { if (x === undefined) x = p[0]; if (y === undefined) y = p[1]; }
    if (x === undefined) x = 0.4 + Math.random() * 0.32;           // no flames seen yet: where the first clip's are
    if (y === undefined) y = 0.15 + Math.random() * 0.28;
  }
  const i = sparkNext; sparkNext = (sparkNext + 1) % S;
  sx[i] = x; sy[i] = y; smagic[i] = magic;
  svx[i] = (Math.random() - 0.5) * 0.06; svy[i] = (0.18 + Math.random() * 0.22) * power * (magic ? 0.75 : 1);
  slife[i] = 0; smax[i] = (magic ? 2.5 + Math.random() * 2.5 : 1.6 + Math.random() * 2.2) * T.sparkLife; sseed[i] = Math.random() * 100;
}
const magicKind = () => 1 + Math.floor(Math.random() * 3);

// ---------- spark flow ("swirl"): the air above a fire, roughly ----------
// Worked out in proportioned units (x times the aspect, so circles stay round). Three parts:
// an updraft over the fire; rising, churning eddies (the curl of a few drifting waves, so the
// flow never piles up or empties anywhere); and a handful of short-lived vortices that roll up
// off the flames, more of them, and stronger, on the beats. Sparks have a little weight, so they
// lag the air, get flung out of the tight swirls and flicker about like real embers.
const A = VIDEO_ASPECT;
const WAVES = Array.from({ length: 7 }, (_, i) => {
  const ang = Math.random() * Math.PI * 2, k = 5 + i * 3.2 + Math.random() * 2;   // big slow eddies → small quick ones
  return { kx: Math.cos(ang) * k, ky: Math.sin(ang) * k, w: (Math.random() - 0.5) * (1 + i * 0.5), ph: Math.random() * 6.3, a: 0.2 / k / (1 + i * 0.15) };
});
const NV = 10, vX = new Float32Array(NV), vY = new Float32Array(NV), vG = new Float32Array(NV), vR = new Float32Array(NV),
  vLife = new Float32Array(NV).fill(1), vMax = new Float32Array(NV).fill(1), vRise = new Float32Array(NV);
let vNext = 0, vTimer = 0, churn = 1;
function vortex(x, y, strength) {          // x, y in video coordinates
  const i = vNext; vNext = (vNext + 1) % NV;
  vX[i] = x * A; vY[i] = y; vG[i] = (Math.random() < 0.5 ? -1 : 1) * (0.08 + Math.random() * 0.1) * strength;
  vR[i] = 0.025 + Math.random() * 0.035; vLife[i] = 0; vMax[i] = 1.5 + Math.random() * 2.5; vRise[i] = 0.08 + Math.random() * 0.1;
}
function flowStep(dt) {
  vTimer -= dt;
  if (vTimer < 0) { vTimer = 0.35 + Math.random() * 0.6; vortex(0.4 + Math.random() * 0.32, 0.25 + Math.random() * 0.25, T.swirl); }
  for (let i = 0; i < NV; i++) {
    if (vLife[i] >= vMax[i]) continue;
    vLife[i] += dt; vY[i] += vRise[i] * dt; vR[i] += 0.012 * dt;     // they rise and spread as they go
    vX[i] += Math.sin(time * 0.7 + i * 2.1) * 0.03 * dt;
  }
}
const flow = [0, 0];
function flowAt(x, y) {                    // the air's velocity at a point, in video coordinates per second
  const X = x * A, Yr = y - time * 0.06;  // the eddy pattern itself drifts upward with the plume
  let uX = 0, uY = 0;
  for (const w of WAVES) {
    const c = w.a * Math.cos(w.kx * X + w.ky * Yr + w.w * time + w.ph);
    uX += c * w.ky; uY -= c * w.kx;                                     // curl: no sources or sinks
  }
  uX *= churn; uY *= churn;
  for (let i = 0; i < NV; i++) {
    if (vLife[i] >= vMax[i]) continue;
    const dX = X - vX[i], dY = y - vY[i], r2 = dX * dX + dY * dY + 1e-6, rc2 = vR[i] * vR[i];
    const g = vG[i] * Math.sin(Math.PI * vLife[i] / vMax[i]);            // swells, then dies away
    const f = g / (6.2832 * r2) * (1 - Math.exp(-r2 / rc2));             // a soft-cored (Lamb–Oseen) swirl
    uX -= dY * f; uY += dX * f;
  }
  const over = Math.exp(-Math.pow((x - 0.56) / 0.22, 2));               // updraft: strongest over the fire
  uY += (0.05 + 0.13 * over) * Math.exp(-Math.max(0, y - 0.3) * 1.5) * T.updraft;
  flow[0] = uX / A; flow[1] = uY;
  return flow;
}

// ---------- christmas spark pictures ----------
// In christmas mode, now and then (never sooner than 30 s after the last one), a batch of extra
// sparks rises out of the fire looking just like the others, but lingers, whirling about on the
// air for a while. Then over about 3 s they spiral together, turning into christmas sparkles as
// they go, into a picture standing at the left or right of the fireplace: a snowman, a present,
// a tree or a reindeer (drawn in xmas-shapes.js), as a loose mass of sparkles scattered
// through a little depth, turned to a random angle (always upright) and slowly turning, in
// perspective so it reads as solid. It twinkles for a moment, then floats up and off the screen.
const PIC_H = 0.5, PIC_N = 290, SWIRL_T = 5, FORM_T = 3, HOLD_T = 2.5, RISE_AT = SWIRL_T + FORM_T + HOLD_T;
const pfx = new Float32Array(SH_MAX), pfy = new Float32Array(SH_MAX), pvx = new Float32Array(SH_MAX), pvy = new Float32Array(SH_MAX),
  ptx = new Float32Array(SH_MAX), pty = new Float32Array(SH_MAX), ptz = new Float32Array(SH_MAX),
  pcol = new Float32Array(SH_MAX * 3), pborn = new Float32Array(SH_MAX), pseed = new Float32Array(SH_MAX);
const shp = { on: false, t: 0, n: 0, cx: 0, base: 0, top: 0, yaw0: 0, ph: 0, spin: 1 };
let lastPic = '', xmasClock = 0, nextPic = qs.has('pic') ? 2 : 30 + Math.random() * 40;
function startPic(name) {
  const others = PICS.filter(p => p.name !== lastPic);           // never the same one twice running
  const pic = PICS.find(p => p.name === name) || others[Math.floor(Math.random() * others.length)];
  lastPic = pic.name;
  const H = PIC_H * pic.size * (0.88 + Math.random() * 0.24), flip = Math.random() < 0.5 ? -1 : 1;
  const pts = samplePic(pic, Math.round(PIC_N * pic.size));
  pts.forEach((pt, n) => {
    ptx[n] = flip * pt.x * H; pty[n] = pt.y * H; ptz[n] = (Math.random() - 0.5) * 0.16 * H;   // a little depth
    pcol.set(pt.col, n * 3);
    pborn[n] = Math.random() * 2.5; pseed[n] = Math.random() * 100;
    pfx[n] = 0.45 + Math.random() * 0.28; pfy[n] = 0.18 + Math.random() * 0.15;          // out of the fire
    pvx[n] = (Math.random() - 0.5) * 0.12; pvy[n] = 0.15 + Math.random() * 0.25;
  });
  const left = Math.random() < 0.5;
  // Anywhere in the open space beside the flames, at any height that keeps it inside the fireplace.
  const cx = left ? 0.22 + Math.random() * 0.11 : 0.77 + Math.random() * 0.09, base = 0.22 + Math.random() * 0.12;
  Object.assign(shp, { on: true, t: 0, n: pts.length, cx, base: base + H / 2, top: H / 2,
    yaw0: (Math.random() - 0.5) * 1.0, ph: Math.random() * 6.3, spin: Math.random() < 0.5 ? -1 : 1 });
}
function picStep(dt) {                     // writes the picture's sparks after the ordinary ones
  if (!settings.xmas || !settings.sparks) { shp.on = false; return; }
  xmasClock += dt;
  if (!shp.on) {
    if (xmasClock > nextPic && !sleepy.on) startPic(qs.get('pic'));
    if (!shp.on) return;
  }
  const t = shp.t += dt;
  const yaw = shp.yaw0 + 0.35 * Math.sin(t * 0.35 + shp.ph), cs = Math.cos(yaw), sn = Math.sin(yaw);
  const rt = Math.max(0, t - RISE_AT), cy = shp.base + 0.03 * rt + 0.035 * rt * rt;
  // The picture never sits still: it bobs and sways gently the whole time.
  const cx = shp.cx + 0.012 * Math.sin(rt * 1.3) * Math.min(1, rt) + 0.005 * Math.sin(t * 0.7 + shp.ph);
  const bob = 0.007 * Math.sin(t * 0.9 + shp.ph * 2), W = shp.top * 0.06;   // W: how far each sparkle wanders
  if (cy - shp.top > 1.25) { shp.on = false; nextPic = xmasClock + 30 + Math.random() * 60; return; }
  for (let i = 0; i < shp.n; i++) {
    const age = t - pborn[i]; if (age < 0) continue;
    const e = smooth01(0, 1, (t - SWIRL_T - (pseed[i] % 1) * 0.8) / (FORM_T - 0.8));   // 0 free … 1 in place
    if (e < 1) {                                   // still loose: carried on the air like the other sparks
      // Lingering: less lift than the air gives, and a soft pull back into the space above the
      // fire, so they hang there whirling instead of leaving the screen.
      const u = flowAt(pfx[i], pfy[i]), drag = Math.min(1, dt * 2.2);
      const ux = u[0] + (0.56 - pfx[i]) * 0.25, uy = u[1] * 0.6 + (0.52 - pfy[i]) * 0.5;
      pvx[i] += (ux - pvx[i]) * drag; pvy[i] += (uy - pvy[i]) * drag;
      pfx[i] += pvx[i] * dt; pfy[i] += pvy[i] * dt;
    }
    // Its place in the picture: turned about the upright axis, then in perspective.
    // Each sparkle keeps drifting in its own slow loop around its spot, so the picture is always alive.
    const sd = pseed[i], ws = 0.7 + (sd * 13 % 1) * 0.9;
    const lx = ptx[i] + W * Math.sin(t * ws + sd), ly = pty[i] + W * Math.cos(t * ws * 0.83 + sd * 1.7), lz = ptz[i] + W * Math.sin(t * ws * 1.21 + sd * 2.3);
    const X = lx * cs - lz * sn, Z = lx * sn + lz * cs, pers = 0.9 / (0.9 + Z);
    let gx = cx + X * pers / A, gy = cy + bob + ly * pers;
    if (rt > 0) { gx += Math.sin(time * 2.3 + pseed[i]) * 0.003 * rt / A; gy += Math.cos(time * 1.9 + pseed[i]) * 0.002 * rt; }
    // Spiral in: the leftover distance shrinks while it turns, so they swirl into shape.
    const dX = (pfx[i] - gx) * A, dY = pfy[i] - gy, ang = e * (1 - e) * 5 * shp.spin, k = 1 - e;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const x = gx + (dX * ca - dY * sa) * k / A, y = gy + (dX * sa + dY * ca) * k;
    const o = nSparks++ * SSTRIDE, c = i * 3, tw = 0.65 + 0.35 * Math.sin(t * 6 + pseed[i] * 3);
    // Until it forms it is an ordinary ember (hot orange, flickering, a touch smaller); as it
    // gathers it becomes a twinkling christmas sparkle of the picture's colour.
    const hot = 0.75 + 0.2 * Math.sin(pseed[i] * 5), flick = 0.6 + 0.4 * Math.sin(age * 23 + pseed[i]);
    // (Christmas: every spark is red, green or white, so even loose ones wear the picture's colour.)
    const er = pcol[c], eg = pcol[c + 1], eb = pcol[c + 2];
    const depth = Math.min(1.15, Math.max(0.55, 1 - Z * 6));          // the far side is dimmer
    sverts[o] = x; sverts[o + 1] = y;
    sverts[o + 2] = er + (pcol[c] - er) * e; sverts[o + 3] = eg + (pcol[c + 1] - eg) * e; sverts[o + 4] = eb + (pcol[c + 2] - eb) * e;
    sverts[o + 5] = Math.min(1, age * 3) * ((1 - e) * flick * 1.3 + e * tw * depth);
    const size = (0.011 + 0.007 * ((pseed[i] * 7) % 1)) * (1 - e) + (0.03 + 0.016 * ((pseed[i] * 3) % 1)) * pers * e;
    sverts[o + 6] = -(20 + Math.round(e * 19) + Math.min(0.99, size));   // see the size code in SPARK_VS
  }
}

// ---------- sizing ----------
let renderScale = 1, scale = [1, 1];
function resize() {
  // Never more rows than the clip itself has (in view), so everything drawn on top of it is
  // exactly as sharp as the fire, no sharper.
  const cw = canvas.clientWidth || window.innerWidth, ch = canvas.clientHeight || window.innerHeight;
  const rows = Math.min(ch * (window.devicePixelRatio || 1), PROF.rows || 1080) * renderScale;
  const k = rows / ch;
  canvas.width = Math.round(cw * k);
  canvas.height = Math.round(ch * k);
  const sa = canvas.width / canvas.height;
  scale = sa > VIDEO_ASPECT ? [1, VIDEO_ASPECT / sa] : [sa / VIDEO_ASPECT, 1];
}
window.addEventListener('resize', () => { pendingResize = true; });
resize();

// ---------- audio ----------
const audio = new Audio();
audio.sensitivity = (SENS.find(s => s[0] === settings.sens) || SENS[1])[1];
// The drawn regions (regions.js): in every version; the editor (key R) only in the dev version.
const RG = createRegions({ gl, canvas, audio, aspect: VIDEO_ASPECT,
  panel: document.getElementById('regions'), svg: document.getElementById('rsvg'),
  onOpen: () => { closeTune(); closeMenu(); document.body.classList.add('tuning'); resize(); },
  onClose: () => { document.body.classList.remove('tuning'); pendingResize = true; } });
// Where the music comes from: the local server if it's there (run.sh on Linux hears everything the
// computer plays); otherwise (the web version) the visitor lets the fire listen to the computer's own
// sound by sharing a tab or the screen with its audio. Never the microphone.
let serverMode = null;              // null until known
let declined = false, flash = '', flashUntil = 0;
const say = (msg, ms = 7000) => { flash = msg; flashUntil = performance.now() + ms; };
audio.hasServer().then(async ok => {
  if (DESKTOP) { serverMode = true; if (!LOOPBACK) audio.start(); return; }   // LOOPBACK: see hearComputer
  serverMode = ok && !qs.has('web') && !RELEASE;
  if (serverMode) { audio.start(); return; }
  if (localStorage.getItem('fire.source') === 'mic') localStorage.removeItem('fire.source');   // older versions
});
// Desktop app on Windows and Mac: start hearing the computer. The app calls this as the window opens
// (and again every few seconds while it isn't hearing anything), as if clicked, since Chromium only
// starts a capture from a click. On a Mac the first time asks permission.
let hearing = false, hearErr = '';
async function hearComputer() {
  if (hearing || audio.connected) return;
  hearing = true;
  try { await audio.listen('desktop'); hearErr = ''; diag('desktop: hearing'); }
  catch (e) { hearErr = e.name || 'error'; diag('desktop: failed ' + e.name + ': ' + e.message); }
  hearing = false;
}
if (LOOPBACK) window.fireHear = hearComputer;
// ?fps: report each attempt to listen to the local test server's log (/log), for diagnosis.
const diag = m => { if (qs.has('fps')) fetch('/log?m=' + encodeURIComponent('LISTEN ' + m)).catch(() => {}); };
async function chooseSource(kind) {
  diag('asking for ' + kind + ' (canShare=' + canShare + ')');
  try {
    await audio.listen(kind);
    const t = audio._stream && audio._stream.getAudioTracks()[0];
    diag('ok: audio track "' + (t ? t.label : 'none') + '" ' + JSON.stringify(t && t.getSettings ? t.getSettings() : {}));
    localStorage.setItem('fire.source', kind);
    say('Listening.', 3000);
  } catch (e) {
    diag('failed: ' + e.name + ': ' + e.message);
    say(e.message === 'no audio' ? 'No sound was shared. Choose again and tick “share audio”.'
      : e.name === 'NotAllowedError' ? 'The fire wasn\'t allowed to listen.' : 'Couldn\'t listen: ' + e.message);
  }
}
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => audio.resume());
const demo = qs.has('demo');
if (demo) { audio.connected = true; audio.source = 'demo'; }
let demoT = 0;
function feedDemo(dt, now) {        // ?demo: a synthetic 120 bpm track, for testing
  const R = audio.rate, n = Math.round(dt * R), buf = new Int16Array(n);
  for (let i = 0; i < n; i++, demoT++) {
    const s = demoT / R, bt = s % 0.5, bar = Math.floor(s / 2) % 4;
    const kick = Math.sin(2 * Math.PI * (50 + 80 * Math.exp(-bt * 30)) * bt) * Math.exp(-bt * 8);
    const f = [220, 196, 175, 196][bar];
    const chord = 0.15 * (Math.sin(2 * Math.PI * f * s) + Math.sin(2 * Math.PI * f * 1.26 * s) + Math.sin(2 * Math.PI * f * 1.5 * s));
    const hat = (Math.random() - 0.5) * 0.25 * Math.exp(-((s * 4) % 1) * 25);
    buf[i] = Math.max(-32767, Math.min(32767, (kick * 0.6 + chord * 0.5 + hat) * 16000));
  }
  audio._push(new Uint8Array(buf.buffer)); audio.lastData = now;
}

// ---------- sleep timer ----------
// The button steps off → 5m → 15m → 30m → 60m → 90m. The last 5 minutes wind down: the flames
// recede from the top, the footage slows, sparks and music licks stop, the fire sinks to a red
// glow, and it all reaches black as the time runs out; then drawing stops. "wake" brings it back.
const SLEEP_STEPS = [0, 5, 15, 30, 60, 90], WIND_DOWN = 5 * 60000;
const sleepy = { step: 0, endAt: 0, on: false, dark: false, master: 1, flame: 1, p: 0 };
const smooth01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function sleepTick(now) {
  if (!sleepy.endAt || now < sleepy.endAt - WIND_DOWN) { sleepy.on = false; sleepy.master = sleepy.flame = 1; sleepy.p = 0; return; }
  const p = (now - (sleepy.endAt - WIND_DOWN)) / WIND_DOWN;   // 0 → 1 over the final 5 minutes
  sleepy.on = true;
  sleepy.p = Math.min(1, p);
  sleepy.flame = 1 - smooth01(0, 0.85, p);      // music effects and footage speed wind down
  sleepy.master = 1 - smooth01(0.35, 1, p);     // a long, slow fade to black
  if (p > 1.01 && !sleepy.dark) {
    sleepy.dark = true;
    for (const v of vids) v.pause();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    renderControls(); syncWakeLock();     // the timer has finished: let the computer sleep
  }
}
function pressSleep() {
  if (sleepy.on || sleepy.dark) {
    sleepy.step = 0; sleepy.endAt = 0;
    if (sleepy.dark) { sleepy.dark = false; vids[mainCur].play().catch(() => {}); if (extrasOn) { vids[2].play().catch(() => {}); vids[3].play().catch(() => {}); } syncWakeLock(); }
    lastFrame = performance.now(); last = lastFrame;
  } else {
    sleepy.step = (sleepy.step + 1) % SLEEP_STEPS.length;
    sleepy.endAt = sleepy.step ? performance.now() + SLEEP_STEPS[sleepy.step] * 60000 : 0;
  }
  renderControls();
}
function sleepLabel() {
  if (sleepy.dark) return 'wake';
  if (!sleepy.endAt) return 'sleep';
  const left = Math.max(0, Math.ceil((sleepy.endAt - performance.now()) / 60000));
  return (sleepy.on ? 'wake · ' : 'sleep ') + left + 'm';
}
// ?sleepat=S: the sleep timer ends S seconds from now (for testing).
if (qs.has('sleepat')) { sleepy.step = 1; sleepy.endAt = performance.now() + (+qs.get('sleepat') || 0) * 1000; }

// ---------- music → picture (all smoothed, calm) ----------
let last = performance.now(), started = last, time = 0;
// The opening (the released app, or ?intro): "For Lottie" fades in on black, holds, fades out,
// then the fire fades in. The "hold for the menu" hint waits until the fire is showing.
{
  const intro = document.getElementById('intro');
  if (RELEASE || qs.has('intro')) {
    const at = (ms, f) => setTimeout(f, ms);
    at(400, () => intro.classList.add('show'));                          // in over 1.6 s
    at(4400, () => intro.classList.add('out'));                          // held 2.4 s, out over 1.3 s
    at(6000, () => intro.classList.add('reveal'));                       // the fire, over 2.2 s
    at(8300, () => { intro.remove(); started = performance.now(); });
  } else intro.remove();
}
const srcX = new Float32Array(5).map(() => 0.38 + Math.random() * 0.34), srcY = new Float32Array(5).fill(0.36), srcA = new Float32Array(5);
// How strongly the fire reacts to the music, overall: every light, dark, quantity and motion
// reaction is scaled by this (1 = the original tuning).
// PUNCH (set from the chosen clip, above): 1.22 on the main clip.
let lowFx = 0, midFx = 0, highFx = 0, kickFx = 0;
// Flare spots: at most two at once, set off by strong beats now and then (see step).
const spurts = [{ a: 0 }, { a: 0 }], spU = new Float32Array(8);
let spurtWait = 2;
let calmFx = 1, bassFx = 0, dipFx = 0, musicOn = 0;
let nSnare = 0, nHat = 0;
// LIGHT: how strongly the music changes brightness (light, glow, flares, contrast, dip), on top of
// PUNCH; sparks use PUNCH alone. QUIET_DIM: with no music the picture rests this much darker than
// the footage (eased in over ~4 s of quiet, straight back when music starts).
const LIGHT = 0.5, QUIET_DIM = 0.25;
// The music nudges the footage's speed, ×0.9 (slow, soft songs) … ×1.1 (fast, loud ones), half on
// the tempo and half on how loud and busy it is; ×1 with no music. Eased over a few seconds.
let musicSpeed = 1;
let surge = 0, pulse = 0, flare = 0, glowAmt = 0.1, exposure = 1, tempoFactor = 1, trickle = 0;
function step(now) {
  const dt = Math.max(0, Math.min(1 / 30, (now - last) / 1000)); last = now;   // (a first frame can be stamped before last)
  PUNCH = PROF.punch * T.overall;
  if (demo) feedDemo(dt, now);
  const beat = audio.update(dt, now);
  updateFlameMap(now);
  const quiet = audio.silent;
  const tTarget = !quiet && audio.tempo && now - audio.lastBeatTime < 4000 ? Math.min(1.2, Math.max(0.85, audio.tempo / 110)) : 1;
  tempoFactor += (tTarget - tempoFactor) * Math.min(1, dt * 0.3);
  time = (time + dt * tempoFactor) % 1000;
  const bass = quiet ? 0 : audio.bass, level = quiet ? 0 : audio.level;
  // Flame licks: bass keeps some going, each beat sends a surge that dies away.
  const fTarget = bass * 1.3 * sleepy.flame;
  flare += (fTarget - flare) * Math.min(1, dt * (fTarget > flare ? 4 : 1.5));
  if (beat && !quiet && sleepy.flame > 0.4) { flare = Math.max(flare, 0.8 + audio.beat * 0.6); pulse = Math.max(pulse, 0.8 + audio.beat * 0.4); }
  flare *= Math.exp(-dt * 0.9);
  // Flame sources along the fire: each beat sends one or two of them up at fresh spots.
  for (let i = 0; i < 5; i++) srcA[i] *= Math.exp(-dt * 2.2);
  if (beat && !quiet && sleepy.flame > 0.4) {
    const n = 1 + (Math.random() < 0.5 + audio.beat * 0.3 ? 1 : 0);
    for (let j = 0; j < n; j++) {
      let i = 0; for (let m = 1; m < 5; m++) if (srcA[m] < srcA[i]) i = m;   // reuse the quietest one
      const fp = flamePoint(false); srcX[i] = fp ? fp[0] : 0.38 + Math.random() * 0.34; srcY[i] = fp ? fp[1] : 0.36; srcA[i] = (0.7 + audio.beat * 0.5) * sleepy.flame;
    }
  }
  pulse *= Math.exp(-dt * 2.6);
  surge += ((pulse * 0.5 + bass * 0.5) * sleepy.flame - surge) * Math.min(1, dt * 10);                              // each beat: a warm brightening that fades fast
  // Calm: settles over ~4 s of quiet, wakes within ~1 s when music starts.
  calmFx += ((quiet ? 1 : 0) - calmFx) * Math.min(1, dt * (quiet ? 0.25 : 1.2));
  glowAmt += (((level * 0.3 + pulse * 0.2) * PUNCH * LIGHT) * sleepy.flame - glowAmt) * Math.min(1, dt * 4);
  // Bass contrast, with wide dynamic range: light bass barely moves it, heavy bass drives it hard
  // (up to 1.3× the nominal 18.4%, so ~24%). Snaps in on each hit, eases off a little slower.
  const bT = Math.min(1.3, Math.pow(bass, 1.7) * 1.4) * sleepy.flame;
  bassFx += (bT - bassFx) * Math.min(1, dt * (bT > bassFx ? 20 : 6));
  // The dip between beats: only while music plays (fades in over ~0.5 s, out over ~2 s when it stops).
  musicOn += ((quiet ? 0 : 1) - musicOn) * Math.min(1, dt * (quiet ? 0.5 : 2));
  dipFx = musicOn * sleepy.flame * Math.max(0, 1 - bassFx / 0.8);
  // Treble: each sudden jump (hi-hats, cymbals, plucks) turns the sparks, more for bigger jumps,
  // and shifts the swirling air, so busy, changeable treble keeps them darting about.
  // Hi-hats and cymbals: each hit turns the sparks (bigger hits, bigger turns).
  const jolt = !quiet && sleepy.flame > 0.3 ? audio.hat : 0;
  if (audio.snare) nSnare++; if (audio.hat) nHat++;
  // The parts of the song, each held a moment and with a wide range (soft barely shows, loud
  // shows strongly): lows, mids and highs light the fire's base, body and tips.
  const live = (quiet ? 0 : 1) * sleepy.flame, ex = x => Math.min(1.2, Math.pow(x, 1.6) * 1.35);
  const follow = (cur, to) => cur + (to - cur) * Math.min(1, dt * T.zoneSpeed * (to > cur ? 15 : 5));
  lowFx = follow(lowFx, ex(audio.bass) * live);
  // Vocals and highs: a slow, gentle swell (rises over ~half a second, settles over ~1 s), so the
  // flames breathe with the singing instead of blazing at every syllable.
  const glide = (cur, to) => cur + (to - cur) * Math.min(1, dt * T.zoneSpeed * (to > cur ? 2.2 : 1.1));
  midFx = glide(midFx, ex(audio.mid) * live); highFx = glide(highFx, ex(audio.treble) * live);
  if (beat && !quiet) kickFx = Math.max(kickFx, (0.6 + audio.beat * 0.4) * sleepy.flame);
  kickFx *= Math.exp(-dt * 6);
  // The drawn regions, each with its own sound (as strong as the "music" setting: lively = as drawn).
  RG.step(dt, beat, quiet, sleepy.flame * (REACT.find(r => r[0] === settings.react) || REACT[1])[1] / 1.6);
  // Flare spots: now and then (every ~2-5 s while music plays, likelier on stronger beats) one,
  // sometimes two, places in the flames glow brighter: up in ~0.2 s, back down over ~0.6-0.9 s.
  spurtWait -= dt;
  if (beat && !quiet && sleepy.flame > 0.5 && T.spurts > 0 && spurtWait <= 0 && Math.random() < 0.35 + audio.beat * 0.5) {
    const n = Math.random() < 0.3 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const sp = spurts.find(q => q.a <= 0) || spurts[k];
      const fp = flamePoint(false) || [0.45 + Math.random() * 0.22, 0.35];   // a place in the flames
      Object.assign(sp, { x: fp[0], y: fp[1], w: 0.04 + Math.random() * 0.03, t: 0,
        dur: 0.8 + Math.random() * 0.3, peak: (0.55 + audio.beat * 0.45) * (0.8 + Math.random() * 0.4), a: 1 });
    }
    spurtWait = 2 + Math.random() * 3;
  }
  // ?spurtnow (testing): one flare spot held at its peak, at ?spurtnow=x (default 0.55).
  if (qs.has('spurtnow')) Object.assign(spurts[0], { x: +qs.get('spurtnow') || 0.55, y: +qs.get('spurty') || 0.45, w: 0.035, t: 0.2, dur: 1e9, peak: 1, a: 1 });
  const reactK = (REACT.find(r => r[0] === settings.react) || REACT[1])[1];
  spurts.forEach((sp, i) => {
    let a = 0;
    if (sp.a > 0) {
      sp.t += dt;
      if (sp.t >= sp.dur) sp.a = 0;
      else a = sp.peak * (sp.t < 0.2 ? Math.sin(sp.t / 0.2 * Math.PI / 2) : 0.5 + 0.5 * Math.cos((sp.t - 0.2) / (sp.dur - 0.2) * Math.PI));
    }
    const amp = Math.min(1, a * T.spurts * Math.sqrt(reactK) * 0.8) * sleepy.flame;
    spU.set([sp.x || 0, (sp.y || 0) + Math.min(sp.t || 0, 2) * 0.02, PROF.pure ? amp : 0, sp.w || 0.05], i * 4);   // drifting up a little, as heat does
  });
  exposure += ((1 + (level * 0.12 + pulse * 0.08 * sleepy.flame) * PUNCH * LIGHT) - exposure) * Math.min(1, dt * 6);
  // Sparks: a few on beats, a trickle with the treble.
  if (settings.sparks && sleepy.flame > 0.3) {
    // In christmas mode every spark is a red, green or white sparkle.
    const mix = settings.xmas ? 1 : 0, amt = PROF.sparks * T.sparks;
    if (beat && !quiet) { const n = Math.round((5 + audio.beat * 12) * PUNCH * amt * T.sparkBeat); for (let k = 0; k < n; k++) { const j = Math.floor(Math.random() * 5); spark(1 + audio.beat * 0.3, Math.random() < mix ? magicKind() : 0); } }
    trickle += dt * (10 * (1 - 0.7 * calmFx) + audio.treble * 12 * PUNCH * T.sparkTreble) * sleepy.flame * amt;   // ~20 alive at rest
    while (trickle > 1) { trickle -= 1; spark(0.85, Math.random() < mix ? magicKind() : 0); }
  }
  const swirl = settings.swirl;
  if (settings.sparks && sleepy.flame > 0.3 && !quiet) {
    // Snare and claps: a fast spray of sparks from one spot in the flames, which flares there.
    if (audio.snare) {
      const fp = flamePoint(false) || [0.42 + Math.random() * 0.28, 0.3], x = fp[0], n = Math.round((8 + audio.snare * 14) * PUNCH * PROF.sparks * T.sparks * T.sparkSnare);
      for (let k = 0; k < n; k++) spark(1.5 + audio.snare * 0.6, settings.xmas ? magicKind() : 0, x + (Math.random() - 0.5) * 0.05, fp[1] + (Math.random() - 0.5) * 0.06);
      let i = 0; for (let m = 1; m < 5; m++) if (srcA[m] < srcA[i]) i = m;
      srcX[i] = x; srcY[i] = fp[1]; srcA[i] = Math.max(srcA[i], 0.6 * audio.snare * sleepy.flame);
    }
    // Hi-hats: a small flick of sparks off the flame tips.
    if (audio.hat) for (let k = 0, n = Math.round((2 + audio.hat * 4) * PUNCH * PROF.sparks * T.sparks * T.sparkHat); k < n; k++)
      { const fp = flamePoint(true); spark(0.7, settings.xmas ? magicKind() : 0, fp ? fp[0] : 0.45 + Math.random() * 0.26, fp ? fp[1] : 0.5 + Math.random() * 0.15); }
  }
  if (jolt) {
    for (const w of WAVES) w.ph += (Math.random() - 0.5) * 2 * jolt;
    for (let i = 0; i < S; i++) if (slife[i] < smax[i]) {
      const th = (Math.random() - 0.5) * 2.1 * PUNCH * T.sparkTurn * jolt, c = Math.cos(th), sn = Math.sin(th), k = 1 + 0.3 * PUNCH * T.sparkTurn * jolt;
      const vx = svx[i], vy = svy[i]; svx[i] = (vx * c - vy * sn) * k; svy[i] = (vx * sn + vy * c) * k;
    }
    for (let i = 0; i < shp.n; i++) {          // the christmas picture's loose sparks too
      const th = (Math.random() - 0.5) * 2.1 * PUNCH * T.sparkTurn * jolt, c = Math.cos(th), sn = Math.sin(th);
      const vx = pvx[i], vy = pvy[i]; pvx[i] = vx * c - vy * sn; pvy[i] = vx * sn + vy * c;
    }
  }
  if (swirl || shp.on) flowStep(dt);
  if (swirl) {
    churn += ((1 + (level * 0.9 + pulse * 0.5) * PUNCH * T.swirlMusic) * T.swirl - churn) * Math.min(1, dt * 3);   // the music stirs the air
    if (beat && !quiet && sleepy.flame > 0.4)                                   // each beat rolls up a pair of swirls
      for (let j = 0; j < 5; j++) if (srcA[j] > 0.5) { vortex(srcX[j] - 0.03, srcY[j] + Math.random() * 0.08, (1.2 + audio.beat) * T.vortex); vortex(srcX[j] + 0.03, srcY[j] + Math.random() * 0.08, (1.2 + audio.beat) * T.vortex); }
  }
  nSparks = 0;
  for (let i = 0; i < S; i++) {
    if (slife[i] >= smax[i]) continue;
    slife[i] += dt;
    const t = slife[i] / smax[i];
    if (swirl) {
      // Drag towards the moving air (embers are light; christmas sparkles a bit heavier and
      // calmer), plus a random flick now and then, like a crackle.
      const u = flowAt(sx[i], sy[i]), drag = Math.min(1, dt * (smagic[i] ? 1.2 : 2.4 + 1.2 * ((sseed[i] * 3) % 1)));
      svx[i] += (u[0] - svx[i]) * drag; svy[i] += (u[1] - svy[i]) * drag;
      if (Math.random() < dt * 1.5 * T.crackle) { svx[i] += (Math.random() - 0.5) * 0.12; svy[i] += (Math.random() - 0.3) * 0.1; }
    } else {
      svx[i] += Math.sin(time * 2.6 + sseed[i] + sy[i] * 11) * 0.12 * dt;
      svx[i] *= Math.exp(-dt * 0.9); svy[i] *= Math.exp(-dt * 0.45);
    }
    sx[i] += svx[i] * dt * T.sparkSpeed; sy[i] += svy[i] * dt * T.sparkSpeed;
    const hot = 1 - t, o = nSparks++ * SSTRIDE, b = Math.min(1, t * 10) * (1 - t) * (0.6 + 0.4 * Math.sin(slife[i] * 23 + sseed[i]));
    sverts[o] = sx[i]; sverts[o + 1] = sy[i];
    if (smagic[i]) {
      const m = MAGIC[smagic[i]], tw = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(slife[i] * 7 + sseed[i] * 3), 3);   // twinkle
      sverts[o + 2] = m[0]; sverts[o + 3] = m[1]; sverts[o + 4] = m[2];
      sverts[o + 5] = Math.min(1, Math.min(1, t * 5) * (1 - t) * 2.2) * (0.5 + 0.5 * tw) * T.sparkBright;
      sverts[o + 6] = -(Math.min(0.99, (0.045 + 0.02 * ((sseed[i] * 7) % 1)) * T.sparkSize) + (sseed[i] % 1 < 0.66 ? 10 : 0));   // +10 marks 'behind the flames'   // bigger point: room for the glow        // negative size marks a sparkle
    } else {
      sverts[o + 2] = 1; sverts[o + 3] = 0.3 + 0.55 * hot * hot; sverts[o + 4] = 0.06 + 0.35 * hot * hot * hot;
      sverts[o + 5] = b * 2.6 * T.sparkBright; sverts[o + 6] = Math.min(0.99, (0.01 + 0.008 * ((sseed[i] * 7) % 1)) * T.sparkSize);
    }
  }
  picStep(dt);
  const tempoN = audio.tempo && now - audio.lastBeatTime < 4000 ? Math.min(1, Math.max(0, (audio.tempo - 80) / 80)) : 0.5;
  const drive = quiet ? 0.5 : 0.5 * tempoN + 0.5 * Math.min(1, level);
  const sTarget = Math.min(1.1, Math.max(0.9, 1 + (drive - 0.5) * 0.2 * T.speedMusic * sleepy.flame));
  musicSpeed += (sTarget - musicSpeed) * Math.min(1, dt * 0.4);
  // The footage's speed: footage-speed slider × the music's nudge; the sleep wind-down slows it.
  loopVideos(0.91 * T.speed * musicSpeed * (0.6 + 0.4 * sleepy.flame), !quiet && sleepy.flame > 0.4, dt);
}

// Side by side (key B, or the tune panel): left the footage as filmed, right the fire as shown,
// each the whole picture fitted into its half.
const halfScale = () => { const sa = canvas.width / 2 / canvas.height; return sa > VIDEO_ASPECT ? [sa / VIDEO_ASPECT, 1] : [1, VIDEO_ASPECT / sa]; };
function draw() {
  upload(mainCur);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const mode = cmpMode(), cmp = mode === 'side', sc = cmp ? halfScale() : scale, W2 = Math.floor(canvas.width / 2);
  if (cmp) {
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.viewport(0, 0, W2, canvas.height);
    drawFire(sc, true);
    gl.viewport(W2, 0, canvas.width - W2, canvas.height);
  } else gl.viewport(0, 0, canvas.width, canvas.height);
  drawFire(sc, false);
  if (cmp) {               // keep the sparks inside the right-hand picture
    const ph = Math.round(canvas.height / sc[1]), pw = Math.round((canvas.width - W2) / sc[0]);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(W2 + Math.round((canvas.width - W2 - pw) / 2), Math.round((canvas.height - ph) / 2), pw, ph);
  }
  if (mode === 'overlap') {  // sparks only on the "with music" side of the divider
    const x0 = Math.round(settings.split * canvas.width);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, 0, canvas.width - x0, canvas.height);
  }
  drawSparks(sc);
  gl.disable(gl.SCISSOR_TEST);
  layoutCompare(mode, sc);
}
// ---------- compare (key B cycles: off → side by side → overlap) ----------
// Titles over the two versions; in overlap a divider to drag across the one picture.
const CMP_MODES = ['off', 'side', 'overlap'], CMP_LABEL = { off: 'off', side: 'side by side', overlap: 'overlap' };
function cmpMode() {
  if (RG.isOpen()) return 'off';     // the regions are drawn on the one whole picture
  if (settings.compare === true) settings.compare = 'side';
  return CMP_MODES.includes(settings.compare) ? settings.compare : 'off';
}
if (typeof settings.split !== 'number') settings.split = 0.5;
function cycleCompare() { settings.compare = CMP_MODES[(CMP_MODES.indexOf(cmpMode()) + 1) % 3]; save(); renderTune(); }
const cmpEl = document.getElementById('cmp'), wipeEl = document.getElementById('wipe');
const cmpL = cmpEl.querySelector('.l'), cmpR = cmpEl.querySelector('.r');
let cmpSig = '';
function layoutCompare(mode, sc) {
  const r = canvas.getBoundingClientRect(), sig = `${mode}|${r.left}|${r.width}|${r.height}|${settings.split}`;
  if (sig === cmpSig) return; cmpSig = sig;
  cmpEl.className = mode;
  if (mode === 'side') {
    const ph = r.height / sc[1], top = r.top + (r.height - ph) / 2;
    cmpL.style.cssText = `left:${r.left + r.width / 4}px;top:${top}px;transform:translate(-50%,-100%)`;
    cmpR.style.cssText = `left:${r.left + r.width * 3 / 4}px;top:${top}px;transform:translate(-50%,-100%)`;
  } else if (mode === 'overlap') {
    const x = r.left + settings.split * r.width;
    cmpL.style.cssText = `left:${x}px;top:${r.top}px;transform:translateX(calc(-100% - var(--pad) * 0.6))`;
    cmpR.style.cssText = `left:${x}px;top:${r.top}px;transform:translateX(calc(var(--pad) * 0.6))`;
    wipeEl.style.cssText = `left:${x}px;top:${r.top}px;height:${r.height}px`;
  }
}
wipeEl.addEventListener('pointerdown', e => {
  e.preventDefault(); e.stopPropagation(); wipeEl.setPointerCapture(e.pointerId); wipeEl.classList.add('drag');
  const move = ev => { const r = canvas.getBoundingClientRect(); settings.split = Math.min(0.98, Math.max(0.02, (ev.clientX - r.left) / r.width)); };
  const up = () => { wipeEl.classList.remove('drag'); wipeEl.removeEventListener('pointermove', move); wipeEl.removeEventListener('pointerup', up); save(); };
  wipeEl.addEventListener('pointermove', move); wipeEl.addEventListener('pointerup', up);
});
function drawFire(sc, raw) {
  gl.disable(gl.BLEND);
  gl.useProgram(main.p);
  const u = main.u;
  for (let i = 0; i < NVID; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, texs[i]); }
  gl.uniform1i(u.uA, 0); gl.uniform1i(u.uB, 1); gl.uniform1i(u.uC, 2); gl.uniform1i(u.uD, 3); gl.uniform4fv(u.uW, wts);
  RG.bind(u);
  gl.uniform2fv(u.uScale, sc); gl.uniform1f(u.uRaw, raw ? 1 : 0);
  gl.uniform3f(u.uZone, 0.6 * T.baseLight, 0.24 * T.bodyLight, 0.3 * T.tipsLight);
  gl.uniform3f(u.uDipZ, 0.25 * T.baseDark, 0.25 * T.bodyDark, 0.25 * T.tipsDark);
  gl.uniform1f(u.uSplit, cmpMode() === 'overlap' && !raw ? settings.split : -1); gl.uniform1f(u.uRef, refOn && fresh[REF] ? 1 : 0);
  gl.uniform1f(u.uTime, time); gl.uniform1f(u.uExposure, exposure); gl.uniform1f(u.uBass, bassFx); gl.uniform1f(u.uPunch, PROF.pure ? PUNCH * (REACT.find(r => r[0] === settings.react) || REACT[1])[1] : PUNCH * LIGHT); gl.uniform4fv(u['uSp[0]'], spU); gl.uniform1f(u.uBeatGlow, 0.35 * T.beatGlow); gl.uniform1f(u.uQuietDim, QUIET_DIM * calmFx); gl.uniform1f(u.uPure, PROF.pure ? 1 : 0); gl.uniform1f(u.uSee, PROF.see); gl.uniform1f(u.uWalls, PROF.walls || 0); gl.uniform1f(u.uMusic, musicOn); gl.uniform1f(u.uLow, lowFx); gl.uniform1f(u.uMid, midFx); gl.uniform1f(u.uHigh, highFx); gl.uniform1f(u.uKick, kickFx); gl.uniform1f(u.uDip, dipFx);
  gl.uniform1f(u.uFlare, flare); gl.uniform1f(u.uSurge, Math.min(1.4, surge)); gl.uniform1fv(u['uSrcX[0]'], srcX); gl.uniform1fv(u['uSrcA[0]'], srcA); gl.uniform1f(u.uGlow, glowAmt); gl.uniform1f(u.uShimmer, PROF.pure ? 0 : 0.6 * (1 - 0.6 * calmFx));
  gl.uniform1f(u.uSleep, sleepy.p); gl.uniform1f(u.uMaster, sleepy.master);
  gl.uniform1f(u.uDull, settings.dull ? 1 : 0); gl.uniform1f(u.uGrain, (time * 37) % 100);
  gl.bindVertexArray(quadVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
function drawSparks(sc) {
  if (nSparks) {
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(sparkP.p);
    gl.uniform2fv(sparkP.u.uScale, sc); gl.uniform1f(sparkP.u.uPx, canvas.height);
    gl.uniform1f(sparkP.u.uMaster, sleepy.master); gl.uniform1i(sparkP.u.uA, 0); gl.uniform1i(sparkP.u.uB, 1); gl.uniform4fv(sparkP.u.uW, wts); gl.uniform1f(sparkP.u.uSleep, sleepy.p); gl.uniform1f(sparkP.u.uDull, settings.dull ? 1 : 0);
    gl.bindVertexArray(sparkVao); gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sverts, 0, nSparks * SSTRIDE);
    gl.drawArrays(gl.POINTS, 0, nSparks);
    gl.disable(gl.BLEND);
  }
}

// ---------- frame loop: ≤60 fps, resolution drops automatically if frames run slow ----------
let lastFrame = 0, frameAvg = 16.7, slowFor = 0, fastFor = 0, glLost = false;
let pendingResize = false;
const showFps = qs.has('fps'); let fpsN = 0, fpsDrops = 0, fpsAt = 0, vidN = 0;
// ?fps also counts the new frames of fire actually shown each second (video frames presented).
if (showFps && 'requestVideoFrameCallback' in HTMLVideoElement.prototype)
  vids.slice(0, 2).forEach((v, i) => { const cb = () => { if (i === mainCur) vidN++; v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb); });
function frame(now) {
  requestAnimationFrame(frame);
  // ≤60 fps: on a 60 Hz screen every frame is drawn (frames arrive ~16.7 ms apart, give or take a
  // few); on faster screens every other one.
  if (glLost || now - lastFrame < 12) return;
  const ft = Math.min(100, now - lastFrame); lastFrame = now;
  sleepTick(now);
  if (sleepy.dark) { last = now; return; }      // asleep: draw nothing, let the GPU rest
  if (pendingResize) { pendingResize = false; resize(); }
  step(now);
  draw();
  RG.frame();
  updateHint(now);
  frameAvg += (ft - frameAvg) * 0.05;
  if (showFps) {           // ?fps: frame rate, dropped frames and render resolution, in the hint line
    fpsN++; if (ft > 25) fpsDrops++;
    if (now - fpsAt > 1000) fetch('/log?m=' + encodeURIComponent(`DIAG src=${audio.source} raw=${(audio.raw || 0).toFixed(4)} floor=${(audio._floor || 0).toFixed(4)} mov=${(audio.moving || 0).toFixed(2)} ex=${(audio.excess || 0).toFixed(2)} ${audio.silent ? 'QUIET' : 'MUSIC'} lvl=${audio.level.toFixed(2)} bass=${audio.bass.toFixed(2)} tre=${audio.treble.toFixed(2)} flame=${fmTotal.toFixed(0)}/${fmTipTotal.toFixed(0)} beats=${audio.beatCount} snares=${nSnare} hats=${nHat} low=${lowFx.toFixed(2)} mid=${midFx.toFixed(2)} high=${highFx.toFixed(2)} calm=${calmFx.toFixed(2)} susp=${audio.suspended} fire=${Math.round(vidN * 1000 / (now - fpsAt))}fps draw=${Math.round(fpsN * 1000 / (now - fpsAt))}fps rate=${vids[mainCur].playbackRate} file=${PROF.file} ms=${musicSpeed.toFixed(3)} tempo=${Math.round(audio.tempo)} t=${vids[mainCur].currentTime.toFixed(2)} ref=${refOn ? vids[REF].playbackRate + '@' + vids[REF].currentTime.toFixed(2) + (fresh[REF] ? '' : ' (no frame yet)') : 'off'}`)).catch(() => {});
    if (now - fpsAt > 1000) { hint.textContent = `${Math.round(fpsN * 1000 / (now - fpsAt))} fps · fire ${Math.round(vidN * 1000 / (now - fpsAt))} fps · ${fpsDrops} dropped · ${canvas.height} rows · ${wts.filter(w => w > 0).length} videos · sound ${(audio.raw || 0).toFixed(4)}${audio.source === 'mic' ? ' / room ' + audio._floor.toFixed(4) : ''} · ${audio.silent ? 'quiet' : 'music'}`; hint.classList.add('show'); fpsN = fpsDrops = vidN = 0; fpsAt = now; }
  }
  if (frameAvg > 22) { slowFor += ft; fastFor = 0; } else if (frameAvg < 17.5) { fastFor += ft; slowFor = 0; } else { slowFor = fastFor = 0; }
  if (slowFor > 2000 && renderScale > 0.5) { renderScale = Math.max(0.5, renderScale * 0.85); slowFor = 0; pendingResize = true; }
  else if (fastFor > 45000 && renderScale < 1) { renderScale = Math.min(1, renderScale / 0.85); fastFor = 0; pendingResize = true; }   // step back up rarely, so it doesn't see-saw
}
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault(); glLost = true;
  hint.textContent = 'The graphics chip reset. Restarting the fire…'; hint.classList.add('show');
  setTimeout(() => location.reload(), 2000);
});

if (qs.has('warm')) {      // keep headless screenshots waiting until the snapshot exists, and report errors
  const f = document.createElement('iframe'); f.style.display = 'none'; f.src = '/hold?ms=' + (+qs.get('hold') || 9000);
  document.body.appendChild(f);
  addEventListener('error', e => fetch('/log?m=' + encodeURIComponent(e.message)));
}
// Debug: ?warm=S simulates S seconds of music at video time ?at=T (default 5) and snapshots it.
if (qs.has('warm')) {
  const v = vids[0]; v.pause();
  const go = () => {
    const frames = Math.round((+qs.get('warm') || 4) * 60), t0 = performance.now();
    last = t0;
    for (let f = 1; f <= frames; f++) { const t = t0 + f * 1000 / 60; sleepTick(t); step(t); }
    v.pause(); draw();
    const img = new Image(); img.src = canvas.toDataURL();
    img.style.cssText = `position:fixed;left:0;top:0;width:${canvas.clientWidth}px;height:100%;z-index:5`;
    document.body.appendChild(img);
  };
  v.addEventListener('seeked', go, { once: true });
  const seek = () => { v.currentTime = +qs.get('at') || 5; };
  if (v.readyState >= 1) seek(); else v.addEventListener('loadedmetadata', seek, { once: true });
} else requestAnimationFrame(frame);

// ---------- hint line ----------
let hintText = '', silentSince = 0;
function updateHint(now) {
  if (showFps) return;
  let text = '';
  if (now - started < 6000) text = 'Hold anywhere for the menu.';
  if (flash && now < flashUntil) text = flash;
  else if (LOOPBACK && !audio.connected && now - started > 4000)
    text = DESKTOP.platform === 'darwin'
      ? 'The fire can\'t hear this Mac yet. In System Settings → Privacy & Security, allow fire under Screen & System Audio Recording, then reopen it.'
      : 'The fire can\'t hear this computer\'s sound yet.';
  else if (DESKTOP && serverMode && !audio.connected && now - started > 4000)
    text = 'The fire can\'t hear this computer\'s sound. It needs PulseAudio or PipeWire (parec).';
  else if (serverMode && !audio.connected && now - started > 2500) text = 'No audio. Start the fire with run.sh.';
  else if (serverMode === false && !audio.source && !declined && now - started > 1500)
    text = !canShare ? 'To let the fire hear your music, open this page in Chrome or Edge.'
      : audio.lost ? 'Stopped hearing your music. Click to choose again.' : 'Click to let the fire hear your music.';
  else if (audio.suspended) text = 'Click anywhere to start listening.';
  else if (audio.connected) {
    if (!audio.silent) silentSince = 0;
    else if (!silentSince) silentSince = now;
    if (silentSince && now - silentSince > 16000 && now - silentSince < 41000 && now - started > 6000)
      text = 'Waiting for music.';
  }
  if (text !== hintText) {
    hintText = text;
    if (text) { hint.textContent = text; hint.classList.add('show'); }
    else hint.classList.remove('show');
  }
}

// ---------- menu, keys, full screen ----------
const menu = document.getElementById('menu');
const isFull = () => !!document.fullscreenElement;
function toggleFullscreen() {
  if (isFull()) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
}
function renderMenu() {
  const set = (act, v) => { menu.querySelector(`[data-act="${act}"] .val`).textContent = v; };
  menu.querySelector('[data-act="fullscreen"]').textContent = isFull() ? 'leave full screen' : 'full screen';
  set('sens', settings.sens);
  set('react', settings.react);
  menu.querySelector('[data-act="listen"]').classList.toggle('hide', serverMode !== false);
  set('compare', CMP_LABEL[cmpMode()]);
  set('listen', audio.source === 'share' ? 'this computer' : 'nothing');
  set('sparks', settings.sparks ? 'on' : 'off');
  set('swirl', settings.swirl ? 'swirling' : 'calm');
  set('video', VIDEO_LABELS[videoName()]);
}
function openMenu() {
  renderMenu();
  menu.classList.remove('closing'); menu.classList.add('open');
  document.body.classList.remove('idle');
}
function closeMenu() {
  if (!menu.classList.contains('open')) return;
  menu.classList.remove('open'); menu.classList.add('closing');
  setTimeout(() => menu.classList.remove('closing'), 160);
}
const menuOpen = () => menu.classList.contains('open');
menu.addEventListener('click', e => {
  const item = e.target.closest('.item');
  if (!item) { closeMenu(); return; }
  const act = item.dataset.act;
  if (act === 'fullscreen') { toggleFullscreen(); closeMenu(); }
  else if (act === 'sens') {
    const i = (SENS.findIndex(s => s[0] === settings.sens) + 1) % SENS.length;
    settings.sens = SENS[i][0]; audio.sensitivity = SENS[i][1]; save();
  }
  else if (act === 'react') {
    settings.react = REACT[(REACT.findIndex(r => r[0] === settings.react) + 1) % REACT.length][0]; save();
  }
  else if (act === 'sparks') { settings.sparks = !settings.sparks; save(); }
  else if (act === 'swirl') { settings.swirl = !settings.swirl; save(); }
  else if (act === 'video') {
    const names = Object.keys(VIDEOS);
    settings.video = names[(names.indexOf(videoName()) + 1) % names.length]; save();
    if (qs.has('video')) { qs.delete('video'); history.replaceState(null, '', '?' + qs); }
    setVideo(settings.video);
  }
  else if (act === 'listen') { closeMenu(); openListen(); }
  else if (act === 'tune') { closeMenu(); openTune(); }
  else if (act === 'regions') { closeMenu(); RG.open(); }
  else if (act === 'compare') cycleCompare();
  else if (act === 'close') closeMenu();
  renderMenu();
});
// The "let the fire hear your music" choice. Sharing a tab or screen with its sound works in
// Chromium browsers (Chrome, Edge…); elsewhere the menu says so instead.
const listenMenu = document.getElementById('listen');
const canShare = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) && 'userAgentData' in navigator;
listenMenu.querySelector('[data-src="share"]').classList.toggle('hide', !canShare);
listenMenu.querySelector('[data-src="nochrome"]').classList.toggle('hide', canShare);
function openListen() {
  listenMenu.classList.remove('closing'); listenMenu.classList.add('open');
  document.body.classList.remove('idle');
}
function closeListen() {
  if (!listenMenu.classList.contains('open')) return;
  listenMenu.classList.remove('open'); listenMenu.classList.add('closing');
  setTimeout(() => listenMenu.classList.remove('closing'), 160);
}
listenMenu.addEventListener('click', e => {
  const item = e.target.closest('.item');
  closeListen();
  if (!item) return;
  const src = item.dataset.src;
  if (src === 'nochrome') return;
  if (src === 'none') { declined = true; audio.stop(); localStorage.removeItem('fire.source'); }
  else chooseSource(src);
});
// A click on the fire, while it can't hear anything yet, offers the choices.
canvas.addEventListener('click', () => { if (LOOPBACK && !audio.connected) hearComputer(); });
canvas.addEventListener('click', () => { if (serverMode === false && !audio.source && !menuOpen()) openListen(); });
document.addEventListener('fullscreenchange', () => { renderMenu(); syncWakeLock(); });

// While full screen (and not put to sleep by the timer), keep the computer awake.
let wakeLock = null, wakeBusy = false;
async function syncWakeLock() {
  if (wakeBusy || !('wakeLock' in navigator)) return;
  const want = isFull() && document.visibilityState === 'visible' && !sleepy.dark;
  wakeBusy = true;
  try {
    if (want && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      const me = wakeLock; me.addEventListener('release', () => { if (wakeLock === me) wakeLock = null; });
    } else if (!want && wakeLock) { const w = wakeLock; wakeLock = null; await w.release(); }
  } catch (e) { fetch('/log?m=' + encodeURIComponent('wake lock: ' + e.message)); }
  wakeBusy = false;
  if (want !== (isFull() && document.visibilityState === 'visible' && !sleepy.dark)) syncWakeLock();   // changed meanwhile
}
document.addEventListener('visibilitychange', syncWakeLock);

// Hold (or right-click) opens the menu; double-click toggles full screen.
let holdTimer = 0, holdX = 0, holdY = 0;
canvas.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  holdX = e.clientX; holdY = e.clientY;
  clearTimeout(holdTimer); holdTimer = setTimeout(openMenu, 500);
});
canvas.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - holdX, e.clientY - holdY) > 12) clearTimeout(holdTimer); });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) canvas.addEventListener(ev, () => clearTimeout(holdTimer));
canvas.addEventListener('contextmenu', e => { e.preventDefault(); openMenu(); });
canvas.addEventListener('dblclick', toggleFullscreen);

// On-screen buttons (shown while the mouse moves): dull colors, sleep.
const controls = document.getElementById('controls');
function renderControls() {
  controls.querySelector('[data-t="dull"]').classList.toggle('on', !!settings.dull);
  controls.querySelector('[data-t="xmas"]').classList.toggle('on', !!settings.xmas);
  const sb = controls.querySelector('[data-t="sleep"]'), lbl = sleepLabel();
  if (sb.textContent !== lbl) sb.textContent = lbl;
  sb.classList.toggle('on', !!sleepy.endAt);
}
controls.addEventListener('click', e => {
  const b = e.target.closest('[data-t]'); if (!b) return;
  if (b.dataset.t === 'sleep') pressSleep();
  else toggleSetting(b.dataset.t);
});
function toggleSetting(k) {
  settings[k] = !settings[k]; save(); renderControls();
}
renderControls();
setInterval(renderControls, 1000);

window.addEventListener('keydown', e => {
  if (RG.keydown(e)) return;        // the region editor's own keys (undo, delete, escape) while it is open
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'f' || e.key === 'F') toggleFullscreen();
  else if (e.key === 'd' || e.key === 'D') toggleSetting('dull');
  else if (e.key === 'c' || e.key === 'C') toggleSetting('xmas');
  else if (e.key === 's' || e.key === 'S') pressSleep();
  else if (e.key === 'm' || e.key === 'M') menuOpen() ? closeMenu() : openMenu();
  else if (!RELEASE && (e.key === 't' || e.key === 'T')) tuneEl.classList.contains('open') ? closeTune() : openTune();
  else if (!RELEASE && (e.key === 'b' || e.key === 'B')) cycleCompare();
  else if (!RELEASE && (e.key === 'r' || e.key === 'R')) RG.isOpen() ? RG.close() : RG.open();
  else if (e.key === 'Escape') { closeMenu(); closeListen(); closeTune(); }
});

// ---------- the tune panel (key T, or "tune" in the menu) ----------
// Every amount at play, each a multiplier on the built-in tuning (1 = as built). Changes apply at
// once and are remembered; "reset" puts them all back to 1. "side by side" shows the footage as
// filmed on the left and the fire as shown on the right.
const tuneEl = document.getElementById('tune');
function renderTune() {
  let html = `<div class="head"><b>tune</b><span class="act" data-tact="regions">regions</span><span class="act" data-tact="reset">reset</span><span class="act" data-tact="close">close</span></div>` +
    `<div class="cmpline"><span class="act${cmpMode() !== 'off' ? ' on' : ''}" data-tact="compare">compare · ${CMP_LABEL[cmpMode()]}</span></div>`;
  let group = '';
  for (const [k, label, g, min, max] of TUNE_DEF) {
    if (g !== group) { group = g; html += `<div class="group">${g}</div>`; }
    html += `<div class="row${T[k] !== tuneDefault(k) ? ' changed' : ''}" data-k="${k}"><div class="lbl"><span>${label}</span><span class="v">×${T[k].toFixed(2)}</span></div>` +
      `<input type="range" min="${min}" max="${max}" step="0.05" value="${T[k]}"></div>`;
  }
  html += `<div class="foot">white: changed from the chosen tuning · double-click a slider to put it back · t closes</div>`;
  tuneEl.innerHTML = html;
}
function openTune() { RG.close(); renderTune(); tuneEl.classList.remove('closing'); tuneEl.classList.add('open'); document.body.classList.add('tuning'); resize(); }
function closeTune() {
  if (!tuneEl.classList.contains('open')) return;
  tuneEl.classList.remove('open'); tuneEl.classList.add('closing'); document.body.classList.remove('tuning'); pendingResize = true;
  setTimeout(() => tuneEl.classList.remove('closing'), 160);
}
tuneEl.addEventListener('input', e => {
  const row = e.target.closest('.row'); if (!row) return;
  const k = row.dataset.k; T[k] = +e.target.value; saveTune();
  row.querySelector('.v').textContent = '×' + T[k].toFixed(2); row.classList.toggle('changed', T[k] !== tuneDefault(k));
});
tuneEl.addEventListener('dblclick', e => {
  const row = e.target.closest('.row'); if (!row) return;
  T[row.dataset.k] = tuneDefault(row.dataset.k); saveTune(); renderTune();
});
tuneEl.addEventListener('click', e => {
  const a = e.target.closest('[data-tact]'); if (!a) return;
  if (a.dataset.tact === 'compare') cycleCompare();
  else if (a.dataset.tact === 'regions') RG.open();
  else if (a.dataset.tact === 'reset') { for (const d of TUNE_DEF) T[d[0]] = tuneDefault(d[0]); saveTune(); renderTune(); }
  else closeTune();
});
// Sliders take the arrow keys, so the fire's own keys don't fire while one has focus.
tuneEl.addEventListener('keydown', e => { if (e.target.tagName === 'INPUT' && e.key !== 'Escape') e.stopPropagation(); });
if (RELEASE) settings.compare = 'off';
else if (qs.has('compare')) settings.compare = CMP_MODES.includes(qs.get('compare')) ? qs.get('compare') : 'side';
if (qs.has('split')) settings.split = +qs.get('split');
if (qs.has('tune') && !RELEASE) openTune();
if (qs.has('regions') && !RELEASE) RG.open();   // ?regions: open the region editor at once

// Hide the cursor (and the buttons) when the mouse rests.
let idleTimer = 0;
document.body.classList.add('idle');
window.addEventListener('mousemove', () => {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { if (!menuOpen() && !listenMenu.classList.contains('open')) document.body.classList.add('idle'); }, 2500);
});
