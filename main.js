const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const si = require('systeminformation');

let mainWindow;
let registerWindow;

function getUserFile() {
  return path.join(app.getPath('userData'), 'user.json');
}

function getCurrentUser() {
  try {
    const file = getUserFile();
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch {
    return null;
  }
}

function saveUser(user) {
  try {
    fs.writeFileSync(getUserFile(), JSON.stringify(user, null, 2), 'utf-8');
  } catch (err) {
    console.error('Не удалось сохранить пользователя:', err);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1000,
    minHeight: 650,
    backgroundColor: '#0f1115',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    title: 'Konektika'
  });

  mainWindow.loadFile('index.html');

  mainWindow.webContents.once('did-finish-load', () => {
    const user = getCurrentUser();
    if (user) mainWindow.webContents.send('user-loaded', user);
  });
}

function createRegisterWindow() {
  if (registerWindow && !registerWindow.isDestroyed()) {
    registerWindow.focus();
    return;
  }

  registerWindow = new BrowserWindow({
    width: 420,
    height: 560,
    resizable: false,
    modal: true,
    parent: mainWindow,
    backgroundColor: '#1e1f22',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    title: 'Регистрация'
  });

  registerWindow.loadFile('register.html');
  registerWindow.setMenuBarVisibility(false);

  registerWindow.on('closed', () => {
    registerWindow = null;
    const user = getCurrentUser();
    if (user && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('user-loaded', user);
    }
  });
}

app.whenReady().then(() => {
  createWindow();

  mainWindow.webContents.once('did-finish-load', () => {
    if (!getCurrentUser()) createRegisterWindow();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ===== Сеть =====

function detectConnectionType(ifaceName = '', iface = '') {
  const s = `${ifaceName} ${iface}`.toLowerCase();
  if (s.includes('wi-fi') || s.includes('wifi') || s.includes('wireless') || s.includes('wlan')) return 'Wi-Fi';
  if (s.includes('vpn') || s.includes('tap') || s.includes('tun') || s.includes('radmin')) return 'VPN';
  if (s.includes('ethernet') || s.includes('eth') || s.includes('en')) return 'Ethernet';
  return 'Другое';
}

ipcMain.handle('get-network-info', async () => {
  try {
    const ifaces = await si.networkInterfaces();
    const active = ifaces.find(i => !i.internal && i.ip4) || null;
    const gw = await si.networkGatewayDefault();

    if (!active) return { ok: false, error: 'Активный интерфейс не найден' };

    const type = detectConnectionType(active.ifaceName, active.iface);

    return {
      ok: true,
      data: {
        iface: active.iface,
        name: active.ifaceName,
        type,
        operstate: active.operstate || 'unknown',
        speed: active.speed || 0,
        ip: active.ip4,
        mask: active.ip4subnet,
        gateway: active.gateway || gw || '—',
        dns: (active.dnsServers || []).join(', ') || '—'
      }
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('get-network-speed', async () => {
  try {
    const ifaces = await si.networkInterfaces();
    const active = ifaces.find(i => !i.internal && i.ip4);
    const def = active ? active.iface : undefined;

    const stats = await si.networkStats(def);
    const s = stats[0] || {};

    return {
      ok: true,
      rx_sec: s.rx_sec || 0,
      tx_sec: s.tx_sec || 0
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('apply-settings', async (event, settings) => {
  console.log('Apply settings:', settings);
  return { ok: true, message: 'Настройки сохранены (заглушка)' };
});

// ===== Тест скорости =====

const DURATION_SEC = 10;
const DOWNLOAD_URL = 'https://speed.cloudflare.com/__down?bytes=8000000';
const UPLOAD_URL = 'https://speed.cloudflare.com/__up';

ipcMain.handle('speed-test-download', async (event) => {
  const start = Date.now();
  let received = 0;
  let lastSent = 0;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), DURATION_SEC * 1000 + 2000);

    const res = await fetch(DOWNLOAD_URL, { signal: controller.signal });
    if (!res.ok || !res.body) {
      clearTimeout(timeout);
      return { ok: false, error: `HTTP ${res.status}` };
    }

    const reader = res.body.getReader();

    while (true) {
      if (Date.now() - start >= DURATION_SEC * 1000) break;

      const { done, value } = await reader.read();
      if (done) break;

      received += value.length;

      const now = Date.now();
      if (now - lastSent > 200) {
        lastSent = now;
        const elapsed = (now - start) / 1000;
        const mbps = (received * 8) / 1_000_000 / elapsed;
        event.sender.send('speed-test-progress', { direction: 'down', mbps, bytes: received });
      }
    }

    clearTimeout(timeout);
    try { await reader.cancel(); } catch {}

    const elapsed = (Date.now() - start) / 1000;
    const mbps = (received * 8) / 1_000_000 / Math.max(elapsed, 0.1);

    return { ok: true, mbps, bytes: received, seconds: elapsed };
  } catch (err) {
    if (err.name === 'AbortError') {
      const elapsed = (Date.now() - start) / 1000;
      const mbps = (received * 8) / 1_000_000 / Math.max(elapsed, 0.1);
      return { ok: true, mbps, bytes: received, seconds: elapsed };
    }
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('speed-test-upload', async (event) => {
  const start = Date.now();
  const chunkSize = 256 * 1024;
  let sent = 0;
  let lastSent = 0;

  try {
    while (Date.now() - start < DURATION_SEC * 1000) {
      const payload = new Uint8Array(chunkSize);
      const res = await fetch(UPLOAD_URL, {
        method: 'POST',
        body: payload
      });

      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };

      sent += payload.length;

      const now = Date.now();
      if (now - lastSent > 200) {
        lastSent = now;
        const elapsed = (now - start) / 1000;
        const mbps = (sent * 8) / 1_000_000 / elapsed;
        event.sender.send('speed-test-progress', { direction: 'up', mbps, bytes: sent });
      }
    }

    const elapsed = (Date.now() - start) / 1000;
    const mbps = (sent * 8) / 1_000_000 / Math.max(elapsed, 0.1);

    return { ok: true, mbps, bytes: sent, seconds: elapsed };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// ===== Регистрация =====

ipcMain.handle('open-register', () => createRegisterWindow());

ipcMain.handle('register-user', async (event, data) => {
  const { username, email, password, passwordConfirm } = data;

  if (!username || !email || !password) return { ok: false, error: 'Заполните все поля' };
  if (password !== passwordConfirm) return { ok: false, error: 'Пароли не совпадают' };
  if (password.length < 6) return { ok: false, error: 'Пароль должен быть не менее 6 символов' };

  const user = { username, email };
  saveUser(user);

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('user-loaded', user);
  }
  if (registerWindow && !registerWindow.isDestroyed()) registerWindow.close();
  return { ok: true };
});

ipcMain.handle('get-current-user', () => getCurrentUser());