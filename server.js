// Music visualizer server: serves the page and streams whatever the computer is playing.
// Audio comes from the default output's monitor (parec), so any player works: Spotify,
// YouTube, local files. When the default output changes (e.g. HDMI to the TV) the
// capture follows it. No dependencies beyond Node and PulseAudio/PipeWire tools.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');

const PORT = Number(process.env.PORT || 8766);
const RATE = 48000;
// Inside the desktop app (desktop/main.js loads this file): serve the app's own copy of the page on
// a free port, never quit when idle, and capture sound only on Linux (on Windows and Mac the app
// hears the computer through Chromium's own system-audio capture instead).
const IN_APP = require.main !== module;
const PUBLIC = IN_APP ? path.join(__dirname, 'web') : path.join(__dirname, 'public');
const IDLE_EXIT_MS = 15 * 60 * 1000; // quit when nobody has watched for 15 min

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.webm': 'video/webm', '.mp4': 'video/mp4' };

const clients = new Set();
let rec = null;
let currentSink = null;
let sinkTimer = null;
let idleTimer = null;

function log(...a) { console.log(new Date().toISOString().slice(11, 19), ...a); }

function getDefaultSink() {
  return new Promise(resolve => {
    execFile('pactl', ['get-default-sink'], { timeout: 2000 }, (err, out) =>
      resolve(err ? null : out.trim()));
  });
}

function startCapture() {
  if (rec) return;
  const args = ['--device=@DEFAULT_MONITOR@', '--format=s16le', `--rate=${RATE}`,
    '--channels=1', '--raw', '--latency-msec=20'];
  rec = spawn('parec', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const me = rec;
  log('capture started on', currentSink || 'default output');
  rec.stdout.on('data', chunk => { for (const res of clients) res.write(chunk); });
  rec.stderr.on('data', d => log('parec:', d.toString().trim()));
  rec.on('exit', code => {
    if (rec === me) rec = null;
    // Restart if it died on its own while someone is still watching.
    if (clients.size && code !== null) setTimeout(startCapture, 1000);
  });
  if (!sinkTimer) sinkTimer = setInterval(checkSink, 2000);
}

function stopCapture() {
  if (sinkTimer) { clearInterval(sinkTimer); sinkTimer = null; }
  if (rec) { const r = rec; rec = null; r.kill(); log('capture stopped'); }
}

async function checkSink() {
  const sink = await getDefaultSink();
  if (sink && currentSink && sink !== currentSink) {
    log('default output changed to', sink);
    currentSink = sink;
    stopCapture();
    if (clients.size) startCapture();
  } else if (sink) currentSink = sink;
}

function armIdleExit() {
  clearTimeout(idleTimer);
  if (IN_APP) return;
  if (!clients.size) idleTimer = setTimeout(() => { log('idle, exiting'); process.exit(0); }, IDLE_EXIT_MS);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (!clients.size) armIdleExit();   // any request (e.g. the web version's page) counts as someone watching

  if (url.pathname === '/health') { res.end('ok'); return; }
  // Debug helpers for headless screenshots: /hold delays (keeps the page "loading"), /log records a message.
  if (url.pathname === '/hold') { setTimeout(() => res.end(''), Math.min(20000, +url.searchParams.get('ms') || 0)); return; }
  if (url.pathname === '/log') { log('page:', (url.searchParams.get('m') || '').slice(0, 500)); res.end(''); return; }

  if (url.pathname === '/audio') {
    if (process.platform !== 'linux') { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store',
      'X-Sample-Rate': String(RATE) });
    res.flushHeaders();
    clients.add(res);
    clearTimeout(idleTimer);
    getDefaultSink().then(s => { currentSink = currentSink || s; startCapture(); });
    req.on('close', () => {
      clients.delete(res);
      if (!clients.size) { stopCapture(); armIdleExit(); }
    });
    return;
  }

  let file = path.normalize(path.join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); res.end(); return; }
  // Video: serve byte ranges so the browser can seek and loop without re-downloading.
  if (/\.(webm|mp4)$/.test(file)) {
    fs.stat(file, (err, st) => {
      if (err) { res.writeHead(404); res.end('not found'); return; }
      const type = TYPES[path.extname(file)], m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
      if (!m) { res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes' }); fs.createReadStream(file).pipe(res); return; }
      const start = m[1] ? +m[1] : Math.max(0, st.size - +m[2]), end = m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
      if (start >= st.size || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); res.end(); return; }
      res.writeHead(206, { 'Content-Type': type, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${start}-${end}/${st.size}` });
      fs.createReadStream(file, { start, end }).pipe(res);
    });
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

if (IN_APP) {
  // The app asks for the address once the server is up; it stops the capture as it quits.
  module.exports = {
    ready: new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port))),
    stop: stopCapture,
  };
} else {
  server.listen(PORT, '127.0.0.1', () => { log(`listening on http://localhost:${PORT}`); armIdleExit(); });
  process.on('SIGTERM', () => { stopCapture(); process.exit(0); });
  process.on('SIGINT', () => { stopCapture(); process.exit(0); });
}
