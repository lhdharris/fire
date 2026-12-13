// fire, the desktop app: a black window with the fire, hearing everything the computer plays.
// The page (web/, a release copy of public/) is served by the app's own copy of server.js on a free
// local port; on Linux that server also captures the sound (parec), as run.sh does. On Windows and
// Mac the page asks Chromium for a screen capture with the system sound, and the handler below grants
// it straight away with no picker: only the sound is used, the picture is switched off at once.
// The microphone is never used.
const { app, BrowserWindow, Menu, session, desktopCapturer } = require('electron');
const path = require('path');

// For testing: FIRE_DEBUG=1 runs beside the installed copy (run-app.sh sets it); FIRE_DEBUG=log also
// logs what the fire hears, once a second (the page's ?fps diagnostics), to the terminal.
const DEBUG = !!process.env.FIRE_DEBUG;
if (DEBUG) app.setPath('userData', path.join(app.getPath('temp'), 'fire-debug'));
if (!DEBUG && !app.requestSingleInstanceLock()) app.quit();
else {
  const fire = require('./server.js');
  const LOOPBACK = process.platform !== 'linux';
  let win = null;

  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

  app.whenReady().then(async () => {
    // No menu bar. A Mac keeps its standard app menu (quit, hide) in the top bar, as every Mac app does.
    Menu.setApplicationMenu(process.platform === 'darwin'
      ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'windowMenu' }]) : null);

    const ses = session.defaultSession;
    ses.setDisplayMediaRequestHandler(async (_req, callback) => {
      try {
        const [screen] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
        callback(screen ? { video: screen, audio: 'loopback' } : null);
      } catch (e) { callback(null); }
    }, { useSystemPicker: false });
    // Only what the fire needs: the system sound, full screen and keeping the screen awake.
    const allowed = new Set(['display-capture', 'fullscreen', 'screen-wake-lock']);
    ses.setPermissionRequestHandler((_wc, perm, cb) => cb(allowed.has(perm)));
    ses.setPermissionCheckHandler((_wc, perm) => allowed.has(perm));

    const port = await fire.ready;
    win = new BrowserWindow({
      width: 1280, height: 720, minWidth: 320, minHeight: 200, show: false,
      title: 'fire', backgroundColor: '#000000', autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true,
        backgroundThrottling: false },
    });
    const home = `http://127.0.0.1:${port}/`;
    const start = process.env.FIRE_DEBUG === 'log' ? home + '?fps' : home;
    win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(home)) e.preventDefault(); });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.once('ready-to-show', () => win.show());
    win.on('page-title-updated', e => e.preventDefault());

    let hearTimer = null;
    win.webContents.on('did-finish-load', () => {
      const js = code => win.webContents.executeJavaScript(code, true).catch(() => {});   // true: as if clicked
      js('document.documentElement.requestFullscreen().catch(() => {})');   // opens full screen; Esc leaves
      if (LOOPBACK) {
        clearInterval(hearTimer);
        const hear = () => js('window.fireHear && window.fireHear()');
        setTimeout(hear, 400);
        hearTimer = setInterval(hear, 5000);   // returns at once while it's hearing
      }
    });
    win.on('closed', () => { clearInterval(hearTimer); win = null; });
    // For testing: FIRE_SHOT=<file.png> saves a picture of the window after FIRE_SHOT_MS (8 s), then quits.
    if (process.env.FIRE_SHOT) setTimeout(async () => {
      require('fs').writeFileSync(process.env.FIRE_SHOT, (await win.webContents.capturePage()).toPNG());
      app.quit();
    }, +process.env.FIRE_SHOT_MS || 8000);
    win.loadURL(start);
  });

  app.on('window-all-closed', () => { fire.stop(); app.quit(); });
}
