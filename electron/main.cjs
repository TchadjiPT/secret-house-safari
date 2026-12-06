const { app, BrowserWindow, Menu, protocol } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const WWW_DIR = path.join(__dirname, '..', 'www');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
};

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

function createMainWindow() {
  const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 640,
    minHeight: 400,
    title: 'Secret House Safari',
    backgroundColor: '#1b1612',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  Menu.setApplicationMenu(null);

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });

  win.loadURL('app://game/index.html');
}

app.whenReady().then(() => {
  protocol.handle('app', async (request) => {
    try {
      const parsed = new URL(request.url);
      let rel = decodeURIComponent(parsed.pathname);
      if (!rel || rel === '/') {
        rel = '/index.html';
      }
      const safeRel = path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
      const fullPath = path.join(WWW_DIR, safeRel);
      const resolvedWww = path.resolve(WWW_DIR);
      const resolvedTarget = path.resolve(fullPath);

      if (!resolvedTarget.startsWith(resolvedWww + path.sep) && resolvedTarget !== resolvedWww) {
        return new Response('Forbidden', { status: 403 });
      }

      const data = await fs.promises.readFile(resolvedTarget);
      const ext = path.extname(resolvedTarget).toLowerCase();
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'no-cache',
        },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  });

  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
