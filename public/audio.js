// Hears the music and turns it into musical features: overall level, bass/mid/treble, a set of
// log-spaced bands, and beat onsets. Everything is auto-gained so quiet and loud playback both look
// alive. Where the sound comes from:
//  - 'server': the local server (server.js, Linux) streams whatever the computer is playing;
//  - 'desktop': in the desktop app on Windows and Mac, the computer's whole sound (Chromium's
//               system-audio capture, granted by the app itself without a dialog);
//  - 'share':  in a browser, a shared tab or screen with its audio (Chrome / Edge).

export const NBANDS = 48;
const FFT_N = 2048;

export class Audio {
  constructor() {
    this.rate = 48000;
    this.ring = new Float32Array(16384);
    this.write = 0;
    this.connected = false;
    this.everConnected = false;
    this.source = '';        // '', 'server', 'share' or 'mic'
    this.lost = false;       // a browser source was chosen but has ended (e.g. sharing stopped)
    this.lastData = 0;
    this.sensitivity = 1;

    this.bands = new Float32Array(NBANDS);   // 0..~1, smoothed
    this.level = 0; this.bass = 0; this.mid = 0; this.treble = 0;
    this.beat = 0;          // 1 on a beat, decays
    this.beatCount = 0;
    this.lastBeatTime = 0;
    this.silent = true;

    this._peak = 1e-4;
    this._bandPeak = new Float32Array(NBANDS).fill(-60);
    this._bandRaw = new Float32Array(NBANDS);
    this.onsets = new Float32Array(NBANDS);   // per-band sudden rises, decays fast
    this._fluxMean = 0; this._fluxVar = 0;
    this.tempo = 0;          // estimated beats per minute (0 = unknown)
    this._beatTimes = [];
    this._re = new Float32Array(FFT_N); this._im = new Float32Array(FFT_N);
    this._win = new Float32Array(FFT_N);
    for (let i = 0; i < FFT_N; i++) this._win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (FFT_N - 1));
    this._mag = new Float32Array(FFT_N / 2);
    this._carry = null;
    this._setupBands();
    this._loud = 0;
  }

  _setupBands() {
    // Log-spaced from 30 Hz to 14 kHz.
    const lo = Math.log(30), hi = Math.log(14000), binHz = this.rate / FFT_N;
    this._bandEdges = [];
    for (let b = 0; b <= NBANDS; b++) {
      const f = Math.exp(lo + (hi - lo) * b / NBANDS);
      this._bandEdges.push(Math.max(1, Math.round(f / binHz)));
    }
  }

  // Is the local server there? (On a plain web host /health is missing, or is some other page.)
  async hasServer() {
    try { const r = await fetch('/health', { cache: 'no-store' }); return r.ok && (await r.text()).trim() === 'ok'; }
    catch (e) { return false; }
  }
  start() { this.source = 'server'; this._connect(); }

  // Browser sources. Must be called from a click (the browser asks permission).
  async listen(kind) {
    const raw = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    // Only the computer's own sound; never the microphone.
    if (kind !== 'share' && kind !== 'desktop') throw new Error('only the computer\'s sound');
    let stream;
    if (kind === 'desktop') {
      // The app answers with the screen (unused, switched off below) and the system sound.
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      if (!stream.getAudioTracks().length) { stream.getTracks().forEach(t => t.stop()); throw new Error('no audio'); }
      stream.getVideoTracks().forEach(t => { t.enabled = false; });
    } else {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 1 }, audio: { ...raw, suppressLocalAudioPlayback: false },
        systemAudio: 'include', selfBrowserSurface: 'exclude', surfaceSwitching: 'include' });
      if (!stream.getAudioTracks().length) {
        stream.getTracks().forEach(t => t.stop());
        throw new Error('no audio');
      }
      stream.getVideoTracks().forEach(t => { t.enabled = false; });   // only the sound is wanted
    }
    this.stop();
    const ctx = this._ctx || (this._ctx = new AudioContext());
    ctx.resume().catch(() => {});   // may wait for a click (see resume)
    if (ctx.sampleRate !== this.rate) { this.rate = ctx.sampleRate; this._setupBands(); }
    const an = ctx.createAnalyser(); an.fftSize = FFT_N; an.smoothingTimeConstant = 0;
    // High-pass at 40 Hz: removes the steady offset and rumble a microphone can carry (with the
    // browser's own clean-up turned off, which would otherwise muffle the music).
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 40;
    const src = ctx.createMediaStreamSource(stream); src.connect(hp); hp.connect(an);   // not to the speakers
    this._stream = stream; this._src = src; this._an = an; this._tbuf = new Float32Array(FFT_N);
    this.source = kind; this.connected = true; this.everConnected = true; this.lost = false;
    this._floor = 0;         // the room's background noise, learned as it listens (microphone)
    this._env = 0; this._envHist = new Float32Array(40); this._envN = 0; this._envT = 0; this._musicFor = 0; this._age = 0;
    this._nf = new Float32Array(NBANDS).fill(NaN); this._sdb = new Float32Array(NBANDS).fill(NaN); this.excess = 0;
    stream.getAudioTracks()[0].addEventListener('ended', () => { if (this._stream === stream) { this.stop(); this.lost = true; } });
  }
  // Browsers may keep the audio engine paused until the page is clicked.
  get suspended() { return !!this._an && this._ctx.state !== 'running'; }
  resume() { if (this._ctx && this._ctx.state !== 'running') this._ctx.resume().catch(() => {}); }
  stop() {
    if (this._stream) this._stream.getTracks().forEach(t => t.stop());
    if (this._src) this._src.disconnect();
    this._stream = this._src = this._an = null;
    if (this.source !== 'server') { this.connected = false; this.source = ''; }
  }

  async _connect() {
    try {
      const res = await fetch('/audio', { cache: 'no-store' });
      if (!res.ok || !res.body) throw new Error('no stream');
      const r = Number(res.headers.get('X-Sample-Rate'));
      if (r && r !== this.rate) { this.rate = r; this._setupBands(); }
      this.connected = true; this.everConnected = true;
      const reader = res.body.getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        this._push(value);
      }
    } catch (e) { /* fall through to retry */ }
    this.connected = false;
    setTimeout(() => this._connect(), 1500);
  }

  _push(bytes) {
    if (this._carry) {
      const merged = new Uint8Array(this._carry.length + bytes.length);
      merged.set(this._carry); merged.set(bytes, this._carry.length);
      bytes = merged; this._carry = null;
    }
    const n = bytes.length >> 1;
    if (bytes.length & 1) this._carry = bytes.slice(bytes.length - 1);
    const view = new DataView(bytes.buffer, bytes.byteOffset, n * 2);
    const ring = this.ring, len = ring.length;
    let w = this.write;
    for (let i = 0; i < n; i++) { ring[w] = view.getInt16(i * 2, true) / 32768; w = (w + 1) % len; }
    this.write = w;
    this.lastData = performance.now();
  }

  // Call once per frame.
  update(dt, now) {
    if (this._an) {                  // browser source: the latest samples straight from the analyser
      const b = this._tbuf, ring = this.ring, len = ring.length;
      this._an.getFloatTimeDomainData(b);
      for (let i = 0, w = this.write; i < b.length; i++) ring[(w + i) % len] = b[i];
      this.write = (this.write + b.length) % len; this.lastData = now;
    }
    const N = FFT_N, re = this._re, im = this._im, ring = this.ring, len = ring.length;
    let start = (this.write - N + len) % len;
    let sumSq = 0, mean = 0;
    for (let i = 0; i < N; i++) mean += ring[(start + i) % len];
    mean /= N;                                    // any steady offset is not sound
    for (let i = 0; i < N; i++) {
      const s = ring[(start + i) % len] - mean;
      sumSq += s * s;
      re[i] = s * this._win[i]; im[i] = 0;
    }
    fft(re, im);
    const mag = this._mag;
    for (let i = 0; i < N / 2; i++) mag[i] = Math.sqrt(re[i] * re[i] + im[i] * im[i]);

    const rms = Math.sqrt(sumSq / N);
    // Stale stream (server gone / paused) reads as silence.
    const stale = now - this.lastData > 500;
    const raw = stale ? 0 : rms;

    // Loudness auto-gain: track a slowly decaying peak.
    // A microphone hears music much more quietly than a direct feed: scale its loudness to suit,
    // measured above the room's own background.
    const mic = this.source === 'mic', heard = mic ? Math.max(0, raw - (this._floor || 0)) : raw;
    this._peak = Math.max(heard, this._peak * Math.exp(-dt / 6), mic ? 0.003 : 0.02);
    const sens = this.sensitivity;
    // Microphone: how strongly the music stands out above the room drives the level.
    const lvl = mic ? Math.min(1.5, (this.excess || 0) / 0.5 * sens) : Math.min(1.5, (heard / this._peak) * sens);
    if (this.source === 'mic') {
      // A room is never silent, and a microphone may hum. Two cues tell music from that:
      //  - loudness against the room's background, learned as it listens: it drops quickly to any
      //    quieter moment and, while it's quiet, rises (over ~10 s) towards any steady sound, so a constant hum
      //    or fan soon counts as background;
      //  - movement: music swells and falls from moment to moment, noise and hum stay steady.
      this._env = this._env ? this._env + (raw - this._env) * Math.min(1, dt * 10) : raw;
      const e = this._env;
      this._age = (this._age || 0) + dt;
      if (!this._floor) this._floor = e || 0.001;
      // Learns quickly in the first few seconds of listening, then adapts over ~10 s while it's
      // quiet, but barely at all (minutes) while music plays, so it never learns the music itself
      // as the room's background.
      const up = this._age < 3 ? 1.5 : this.silent ? 0.1 : 0.004;
      this._floor += (e - this._floor) * Math.min(1, dt * (e < this._floor ? 3 : up));
      this._floor = Math.max(0.0005, this._floor);
      this._envT += dt;
      if (this._envT > 0.05) {                      // the last 2 s, every 50 ms
        this._envT = 0; this._envHist[this._envN++ % 40] = e;
      }
      let m = 0, v = 0; const h = this._envHist, n = Math.min(40, this._envN);
      if (n < 20) { this.silent = true; this.moving = 0; }   // still listening to the room
      else {
      for (let i = 0; i < n; i++) m += h[i];
      m /= n || 1;
      for (let i = 0; i < n; i++) v += (h[i] - m) ** 2;
      this.moving = m > 0 ? Math.sqrt(v / (n || 1)) / m : 0;
      // The main cue (see the band loop below): the share of frequencies clearly above the room's
      // own noise there. Quiet music barely changes the overall loudness heard by a microphone,
      // but it lifts frequencies where the room is quiet; noise keeps its shape.
      const music = this.excess > 0.12 || e > this._floor * 2.5;
      // Switch to music after 0.3 s of it, back to quiet after 3 s without (so gaps and soft
      // passages in a song don't count).
      this._musicFor = music ? Math.max(0, this._musicFor) + dt : Math.min(0, this._musicFor) - dt;
      if (this._musicFor > 0.3) this.silent = false;
      else if (this._musicFor < -3) this.silent = true;
      }
    } else this.silent = raw < 0.004;
    this.raw = raw;
    this._loud = this.silent ? Math.max(0, this._loud - dt * 0.5) : Math.min(1, this._loud + dt * 2);

    // Bands in decibels, each measured against its own recent peak so every band
    // swings across the full 0..1 range whatever the volume or style of music.
    // Which bands count as bass, and which feed the beat detector. A direct feed has real deep
    // bass: 30–116 Hz. Laptop and phone speakers and microphones carry almost nothing that low, so
    // through a microphone the bass is 40–250 Hz (where the kick and bass line still come through)
    // and beats are found from 40 Hz–1.4 kHz, so a kick or snare registers even without deep bass.
    const edges = this._bandEdges, midN = Math.round(NBANDS * 0.62);
    const bLo = mic ? 2 : 0, bHi = mic ? 17 : Math.round(NBANDS * 0.22), fHi = mic ? midN : bHi;
    // Snare and claps: sudden rises across ~300 Hz–5 kHz (the body and the crack); hi-hats and
    // cymbals: across ~6–14 kHz, with little below.
    const sLo = 18, sHi = 40, hLo = 41;
    let bass = 0, mid = 0, treble = 0, flux = 0, above = 0, sFlux = 0, hFlux = 0;
    for (let b = 0; b < NBANDS; b++) {
      let s = 0, c = 0;
      for (let k = edges[b]; k < Math.max(edges[b] + 1, edges[b + 1]); k++) { s += mag[k]; c++; }
      let db = stale ? -120 : 20 * Math.log10(s / c + 1e-7);
      if (mic && !stale) {
        // The room's noise in this band, learned like the overall background (fast down; up over
        // ~10 s while quiet, minutes while music plays), on a lightly smoothed level.
        const sd = this._sdb[b] = this._sdb[b] === this._sdb[b] ? this._sdb[b] + (db - this._sdb[b]) * Math.min(1, dt * 8) : db;
        const nf = this._nf[b];
        if (nf !== nf) this._nf[b] = sd;
        else this._nf[b] = nf + (sd - nf) * Math.min(1, dt * (sd < nf ? 3 : this._age < 3 ? 1.5 : this.silent ? 0.1 : 0.004));
        if (sd > this._nf[b] + 6) above++;
        // Take the room's noise out of this band (by power, with 1 dB to spare), so only what
        // the music adds moves the fire.
        const p = Math.pow(10, db / 10) - Math.pow(10, (this._nf[b] + 1) / 10);
        db = p > 1e-12 ? 10 * Math.log10(p) : -120;
      }
      // Peak falls 4 dB/s; a band is lit by how close it is to its own recent peak.
      this._bandPeak[b] = Math.max(db, this._bandPeak[b] - dt * 4, -70);
      let v = 1 - (this._bandPeak[b] - db) / 22;
      v = Math.max(0, Math.min(1, v));
      v = Math.pow(v, 2.2 / sens) * this._loud; // contrast: quiet stays dark, hits light up
      const prevRaw = this._bandRaw[b];
      this._bandRaw[b] = v;
      if (b >= bLo && b < fHi) flux += Math.max(0, v - prevRaw);
      if (b >= sLo && b < sHi) sFlux += Math.max(0, v - prevRaw);
      else if (b >= hLo) hFlux += Math.max(0, v - prevRaw);
      this.onsets[b] = Math.max(this.onsets[b] * Math.exp(-dt * 8), (v - prevRaw) * 3);
      const prev = this.bands[b];
      this.bands[b] = v > prev ? prev + (v - prev) * Math.min(1, dt * 40) : prev + (v - prev) * Math.min(1, dt * 7);
      if (b < bHi) { if (b >= bLo) bass += this.bands[b]; }
      else if (b < midN) mid += this.bands[b];
      else treble += this.bands[b];
    }
    bass /= bHi - bLo; mid /= midN - bHi; treble /= NBANDS - midN;
    if (mic) this.excess += (above / NBANDS - this.excess) * Math.min(1, dt * 4);
    this.bass = bass; this.mid = mid; this.treble = treble;
    this.level += ((lvl * this._loud) - this.level) * Math.min(1, dt * 8);

    // Snare and hi-hat hits: 0 most frames, the hit's strength (0.4–1) on a hit.
    const sN = sFlux / (sHi - sLo), hN = hFlux / (NBANDS - hLo);
    this.hat = this._onset('h', hN, dt, now, 70);
    // A snare has body: its middle rises at least as much as its top. A hi-hat's doesn't.
    const sn = this._onset('s', sN, dt, now, 120);
    this.snare = sn && sN > hN * 1.1 ? sn : 0;

    // Beat: a jump in bass energy (low and mid, through a microphone) well above its recent
    // typical jumps.
    flux /= fHi - bLo;
    const fm = this._fluxMean, a = Math.min(1, dt * 1.2);
    const over = flux - fm;
    this._fluxMean += (flux - fm) * a;
    this._fluxVar += (over * over - this._fluxVar) * a;
    const sd = Math.sqrt(this._fluxVar);
    this.beat = Math.max(0, this.beat - dt * 3.5);
    if (!this.silent && flux > fm + 1.4 * sd + 0.015 && now - this.lastBeatTime > 240) {
      this.beat = Math.min(1, 0.45 + over / (4 * sd + 0.02));
      this.lastBeatTime = now;
      this.beatCount++;
      this._updateTempo(now);
      return true;
    }
    return false;
  }
}

// A hit in one part of the spectrum: its rise well above that part's recent typical rises.
Audio.prototype._onset = function (key, flux, dt, now, minGap) {
  const od = this._od || (this._od = {}), st = od[key] || (od[key] = { m: 0, v: 0, last: 0 });
  const over = flux - st.m, a = Math.min(1, dt * 1.2);
  st.m += over * a; st.v += (over * over - st.v) * a;
  const sd = Math.sqrt(st.v);
  if (!this.silent && flux > st.m + 1.5 * sd + 0.012 && now - st.last > minGap) {
    st.last = now;
    return Math.min(1, 0.4 + over / (4 * sd + 0.02));
  }
  return 0;
};

// Tempo from the gaps between recent beats: every pair within the last 8 s votes for a beat
// interval in 65–175 BPM, and the strongest (smoothed) interval wins. Missed or extra beats
// only add scattered votes, so the estimate stays steady.
Audio.prototype._updateTempo = function (now) {
  const times = this._beatTimes;
  times.push(now);
  while (times.length && now - times[0] > 8000) times.shift();
  if (times.length < 5) return;
  const lo = 60000 / 175, hi = 60000 / 65, BIN = 10, nb = Math.ceil((hi - lo) / BIN) + 1;
  const hist = new Float32Array(nb);
  for (let a = 0; a < times.length; a++) for (let b = a + 1; b < times.length; b++) {
    // A gap may span several beats: it votes for itself and its halves, thirds and quarters,
    // with shorter splits weighing less, so the real beat rate wins over half-time.
    const gap = times[b] - times[a];
    for (let n = 1; n <= 4; n++) {
      const iv = gap / n;
      if (iv < lo || iv > hi) continue;
      const pos = (iv - lo) / BIN;
      // Each vote is spread ±~20 ms, so gaps jittered by frame timing still add up.
      for (let k = Math.max(0, Math.floor(pos) - 6); k <= Math.min(nb - 1, Math.floor(pos) + 6); k++)
        hist[k] += Math.exp(-((k - pos) ** 2) / 8) / n;
    }
  }
  let best = 0;
  for (let k = 1; k < nb; k++) if (hist[k] > hist[best]) best = k;
  const bpm = 60000 / (lo + best * BIN);
  this.tempo = this.tempo ? this.tempo + (bpm - this.tempo) * 0.3 : bpm;
};

// In-place iterative radix-2 FFT.
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = -2 * Math.PI / size;
    for (let i = 0; i < n; i += size) {
      for (let k = 0; k < half; k++) {
        const a = step * k, wr = Math.cos(a), wi = Math.sin(a);
        const xr = re[i + k + half], xi = im[i + k + half];
        const tr = xr * wr - xi * wi, ti = xr * wi + xi * wr;
        re[i + k + half] = re[i + k] - tr; im[i + k + half] = im[i + k] - ti;
        re[i + k] += tr; im[i + k] += ti;
      }
    }
  }
}
