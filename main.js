import {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  nativeTheme,
  Menu,
  Tray,
  Notification,
  nativeImage,
} from 'electron';
import Store from 'electron-store';
import Database from 'better-sqlite3';
import { Api, TelegramClient } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import electronUpdater from 'electron-updater';
const { autoUpdater } = electronUpdater;
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { normalizeTelegramPhone } from './src/phone.js';
import { getTelegramDocumentFilename, getTelegramDocumentType } from './src/telegram-media.js';
import { formatQueueNotification } from './src/download-summary.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

if (process.platform === 'win32') app.setAppUserModelId('com.electron.tdownloader');

// ---- Persistent settings (API id/hash, folder, preferences) ----
const store = new Store();

// ---- SQLite DB (scan results + download state) ----
const dataDir = path.join(app.getPath('userData'), 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, 'downloads.db'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );

  CREATE TABLE IF NOT EXISTS channels (
    id INTEGER PRIMARY KEY,
    title TEXT,
    username TEXT,
    scanned_at TEXT
  );

  CREATE TABLE IF NOT EXISTS files (
    message_id INTEGER NOT NULL,
    channel_id INTEGER NOT NULL,
    filename TEXT,
    file_size INTEGER,
    file_type TEXT,
    mime_type TEXT,
    message_date TEXT,
    status TEXT DEFAULT 'pending',
    progress INTEGER DEFAULT 0,
    local_path TEXT,
    PRIMARY KEY (channel_id, message_id),
    FOREIGN KEY(channel_id) REFERENCES channels(id)
  );

  CREATE TABLE IF NOT EXISTS downloads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id INTEGER,
    status TEXT,
    started_at TEXT,
    finished_at TEXT,
    error TEXT
  );
`);

// Older builds used a global message_id primary key. Telegram message IDs are
// only unique per chat, so a second channel's scan collided with the first.
function migrateFilesPrimaryKey() {
  const pkColumns = db
    .prepare('PRAGMA table_info(files)')
    .all()
    .filter((column) => column.pk > 0)
    .sort((a, b) => a.pk - b.pk)
    .map((column) => column.name);
  if (pkColumns.length === 2) return; // already (channel_id, message_id)

  db.transaction(() => {
    db.exec(`
      CREATE TABLE files_migrated (
        message_id INTEGER NOT NULL,
        channel_id INTEGER NOT NULL,
        filename TEXT,
        file_size INTEGER,
        file_type TEXT,
        mime_type TEXT,
        message_date TEXT,
        status TEXT DEFAULT 'pending',
        progress INTEGER DEFAULT 0,
        local_path TEXT,
        PRIMARY KEY (channel_id, message_id),
        FOREIGN KEY(channel_id) REFERENCES channels(id)
      );
      INSERT INTO files_migrated
        (message_id, channel_id, filename, file_size, file_type, mime_type, message_date, status, progress, local_path)
      SELECT message_id, channel_id, filename, file_size, file_type, mime_type, message_date, status, progress, local_path
      FROM files
      WHERE channel_id IS NOT NULL;
      DROP TABLE files;
      ALTER TABLE files_migrated RENAME TO files;
    `);
  })();
}
migrateFilesPrimaryKey();

const SETTINGS_KEYS = [
  'apiId', 'apiHash', 'phone',
  'downloadFolder', 'concurrency', 'connectionsPerFile', 'retries',
  'fileTypes', 'lastChannel', 'lastChannelId',
];

// ---- Window ----
let mainWindow = null;
let tray = null;
let isQuitting = false;

function createWindow() {
  const theme = NATIVE_THEME[getEffectiveTheme()];
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  const winOpts = {
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: theme.background,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  };
  if (fs.existsSync(iconPath)) winOpts.icon = iconPath;

  mainWindow = new BrowserWindow(winOpts);
  mainWindow.on('close', (event) => {
    if (downloadRunning && !isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow.show());
  // mainWindow.webContents.openDevTools(); // uncomment while developing
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function updateTrayMenu() {
  if (!tray) return;
  const imagePath = path.join(__dirname, 'assets', 'icon.png');
  tray.setToolTip(downloadRunning ? 'TDownloader — downloads running' : 'TDownloader');
  tray.setContextMenu(Menu.buildFromTemplate([
    {
      label: downloadRunning ? `Downloads running (${activeCount} active, ${queuedCount} queued)` : 'TDownloader',
      enabled: false,
    },
    { type: 'separator' },
    { label: 'Open TDownloader', click: showMainWindow },
    { type: 'separator' },
    {
      label: 'Quit',
      enabled: !downloadRunning,
      click: () => app.quit(),
    },
  ]));
  if (fs.existsSync(imagePath)) {
    tray.setImage(nativeImage.createFromPath(imagePath).resize({ width: 16, height: 16 }));
  }
}

function createTray() {
  const imagePath = path.join(__dirname, 'assets', 'icon.png');
  if (!fs.existsSync(imagePath)) return;
  tray = new Tray(nativeImage.createFromPath(imagePath).resize({ width: 16, height: 16 }));
  tray.on('click', showMainWindow);
  tray.on('double-click', showMainWindow);
  updateTrayMenu();
}

app.whenReady().then(() => {
  createWindow();
  createTray();
  configureAutoUpdater();
});

app.on('window-all-closed', () => {
  if (downloadRunning) return;
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  showMainWindow();
});

app.on('before-quit', () => {
  isQuitting = true;
});

// ---- Helpers ----
function ensureChannelId(channel) {
  const row = db
    .prepare('SELECT id FROM channels WHERE username = ?')
    .get(channel.username);
  if (row) return row.id;
  const info = db
    .prepare(
      'INSERT INTO channels (title, username, scanned_at) VALUES (?, ?, ?)'
    )
    .run(channel.title, channel.username, new Date().toISOString());
  return info.lastInsertRowid;
}

function upsertFile(channelId, file) {
  db.prepare(
    `INSERT INTO files (message_id, channel_id, filename, file_size, file_type, mime_type, message_date, status)
     VALUES (@message_id, @channel_id, @filename, @file_size, @file_type, @mime_type, @message_date, 'pending')
     ON CONFLICT(channel_id, message_id) DO UPDATE SET
       filename=excluded.filename,
       file_size=excluded.file_size,
       file_type=excluded.file_type,
       mime_type=excluded.mime_type,
       message_date=excluded.message_date`
  ).run({
    ...file,
    channel_id: channelId,
  });
}

function setSetting(key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (@key, @value) ON CONFLICT(key) DO UPDATE SET value=excluded.value'
  ).run({ key, value: String(value) });
}

function getSetting(key, def) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : def;
}

// ---- Theme (mirrors church-presenter: main process owns nativeTheme) ----
const NATIVE_THEME = {
  dark: { titleBarColor: '#1c1c1e', symbolColor: '#f5f5f7', background: '#161617' },
  light: { titleBarColor: '#f5f5f7', symbolColor: '#1d1d1f', background: '#f5f5f7' },
};

let appThemeMode = store.get('themeMode') || 'dark'; // 'dark' | 'light' | 'system'
nativeTheme.themeSource = appThemeMode;

const getEffectiveTheme = () => (nativeTheme.shouldUseDarkColors ? 'dark' : 'light');

function applyThemeToWindow(win) {
  const theme = NATIVE_THEME[getEffectiveTheme()];
  win.setBackgroundColor(theme.background);
}

function applyTheme() {
  const effective = appThemeMode === 'system' ? getEffectiveTheme() : appThemeMode;
  nativeTheme.themeSource = appThemeMode; // 'system' tracks OS; dark/light force it
  if (mainWindow) {
    applyThemeToWindow(mainWindow);
    mainWindow.webContents.send('theme:changed', {
      themeMode: appThemeMode,
      effectiveTheme: effective,
    });
  }
}

// ---- IPC: theme ----
ipcMain.handle('theme:get', () => ({
  themeMode: appThemeMode,
  effectiveTheme: getEffectiveTheme(),
}));
ipcMain.handle('theme:set', (_event, themeMode) => {
  if (!['dark', 'light', 'system'].includes(themeMode)) themeMode = 'dark';
  appThemeMode = themeMode;
  store.set('themeMode', themeMode);
  applyTheme();
  return { success: true, themeMode: appThemeMode, effectiveTheme: getEffectiveTheme() };
});

// OS theme change (relevant when appThemeMode === 'system')
nativeTheme.on('updated', () => {
  if (appThemeMode === 'system') applyTheme();
});

// ---- IPC: settings ----
ipcMain.handle('settings:get', () => {
  const out = {};
  for (const k of SETTINGS_KEYS) out[k] = store.get(k);
  if (!out.downloadFolder) out.downloadFolder = app.getPath('downloads');
  return out;
});
ipcMain.handle('settings:set', (_, key, value) => {
  store.set(key, value);
  return { ok: true };
});
ipcMain.handle('app:version', () => app.getVersion());

let updateAvailable = false;
let updateDownloaded = false;
let updateCheckRunning = false;

function sendUpdateStatus(status) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('updates:status', status);
}

function configureAutoUpdater() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;

  autoUpdater.on('checking-for-update', () => sendUpdateStatus({ state: 'checking' }));
  autoUpdater.on('update-available', (info) => {
    updateAvailable = true;
    updateDownloaded = false;
    sendUpdateStatus({ state: 'available', version: info.version });
  });
  autoUpdater.on('update-not-available', (info) => {
    updateAvailable = false;
    sendUpdateStatus({ state: 'not-available', version: info.version });
  });
  autoUpdater.on('download-progress', (progress) => {
    sendUpdateStatus({ state: 'downloading', percent: Math.round(progress.percent) });
  });
  autoUpdater.on('update-downloaded', (info) => {
    updateDownloaded = true;
    sendUpdateStatus({ state: 'downloaded', version: info.version });
  });
  autoUpdater.on('error', (error) => {
    sendUpdateStatus({ state: 'error', message: error.message || 'Update check failed.' });
  });
}

ipcMain.handle('updates:check', async () => {
  if (!app.isPackaged) return { state: 'development' };
  if (updateCheckRunning) return { state: 'checking' };
  updateCheckRunning = true;
  try {
    const result = await autoUpdater.checkForUpdates();
    const status = result?.isUpdateAvailable
      ? { state: 'available', version: result.updateInfo.version }
      : { state: 'not-available', version: result?.updateInfo?.version };
    sendUpdateStatus(status);
    return status;
  } catch (error) {
    sendUpdateStatus({ state: 'error', message: error.message || 'Could not check for updates.' });
    throw error;
  } finally {
    updateCheckRunning = false;
  }
});

ipcMain.handle('updates:download', async () => {
  if (!app.isPackaged) throw new Error('Updates are available only in the installed app.');
  if (!updateAvailable) throw new Error('Check for an update before downloading it.');
  await autoUpdater.downloadUpdate();
  return { ok: true };
});

ipcMain.handle('updates:install', () => {
  if (!updateDownloaded) throw new Error('Download an update before installing it.');
  autoUpdater.quitAndInstall();
  return { ok: true };
});

// ---- IPC: database (files / stats) ----
ipcMain.handle('channels:list', () => {
  return db
    .prepare(
      `SELECT c.id, c.title, c.username, c.scanned_at,
              (SELECT COUNT(*) FROM files f WHERE f.channel_id = c.id) AS file_count
       FROM channels c
       ORDER BY c.scanned_at DESC`
    )
    .all();
});
ipcMain.handle('db:getFiles', (_, channelId) => {
  return db
    .prepare('SELECT * FROM files WHERE channel_id = ? ORDER BY filename COLLATE NOCASE')
    .all(channelId);
});
ipcMain.handle('db:clearFiles', (_, channelId) => {
  const id = Number(channelId);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error('Choose a valid channel before clearing its file list');
  if (downloadRunning) throw new Error('Stop the active download queue before clearing the file list');
  const result = db.prepare('DELETE FROM files WHERE channel_id = ?').run(id);
  return { ok: true, deleted: result.changes };
});
ipcMain.handle('db:getStats', (_, channelId) => {
  const rows = db
    .prepare(
      `SELECT status, COUNT(*) AS n, COALESCE(SUM(file_size), 0) AS bytes
       FROM files WHERE channel_id = ? GROUP BY status`
    )
    .all(channelId);
  const stats = { found: 0, pending: 0, downloading: 0, completed: 0, skipped: 0, failed: 0, cancelled: 0, bytesDone: 0 };
  for (const r of rows) {
    stats.found += r.n;
    stats[r.status] = (stats[r.status] || 0) + r.n;
    if (r.status === 'completed') stats.bytesDone += r.bytes;
  }
  return stats;
});
ipcMain.handle('db:setFileStatus', (_, channelId, messageId, status, progress, pathVal, error) => {
  db.prepare(
    'UPDATE files SET status = @status, progress = @progress, local_path = @local_path WHERE channel_id = @channel_id AND message_id = @message_id'
  ).run({
    status,
    progress: progress || 0,
    local_path: pathVal || null,
    channel_id: channelId,
    message_id: messageId,
  });
  return { ok: true };
});

// ---- IPC: file picker ----
ipcMain.handle('dialog:selectFolder', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory', 'createDirectory'],
    title: 'Choose download folder',
  });
  return res.canceled ? null : res.filePaths[0];
});

// ---- Telegram client (gramjs / 'telegram' package) ----
let client = null;
let loginChallenge = null;

function buildClient(apiId, apiHash) {
  const sessionString = store.get('sessionString') || undefined;
  return new TelegramClient(new StringSession(sessionString), Number(apiId), apiHash, {
    connectionRetries: 5,
  });
}

ipcMain.handle('telegram:connect', async (_, { apiId, apiHash, phone }) => {
  store.set('apiId', apiId);
  store.set('apiHash', apiHash);
  if (phone) store.set('phone', phone);

  if (!client) client = buildClient(apiId, apiHash);
  if (!client.connected) await client.connect();

  if (!(await client.checkAuthorization())) {
    // Not logged in yet -> renderer handles phone / code / password
    return { authorized: false, needs: 'phone' };
  }

  const user = await client.getMe();
  store.set('sessionString', client.session.save());
  loginChallenge = null;
  return {
    authorized: true,
    user: { id: user.id, firstName: user.firstName, phone: user.phone },
  };
});

ipcMain.handle('telegram:sendCode', async (_, { phone }) => {
  const phoneNumber = normalizeTelegramPhone(phone);

  const apiId = store.get('apiId');
  const apiHash = store.get('apiHash');
  if (!apiId || !apiHash) throw new Error('Enter your Telegram API ID and API hash first');

  if (!client) client = buildClient(apiId, apiHash);
  if (!client.connected) await client.connect();

  if (await client.checkAuthorization()) {
    const user = await client.getMe();
    store.set('sessionString', client.session.save());
    loginChallenge = null;
    return {
      ok: true,
      authorized: true,
      user: { id: user.id, firstName: user.firstName, phone: user.phone },
    };
  }

  let result;
  try {
    result = await client.sendCode(
      { apiId: Number(apiId), apiHash },
      phoneNumber
    );
  } catch (error) {
    if (error.errorMessage === 'PHONE_NUMBER_INVALID') {
      throw new Error('Telegram rejected this phone number. Check the number and country code, then try again.');
    }
    throw error;
  }
  loginChallenge = {
    phone: phoneNumber,
    phoneCodeHash: result.phoneCodeHash,
  };
  store.set('phone', phoneNumber);
  return { ok: true, needs: 'code', isCodeViaApp: result.isCodeViaApp };
});

ipcMain.handle('telegram:signInCode', async (_, { phone, code }) => {
  if (!client || !loginChallenge) {
    throw new Error('Request a new Telegram login code before signing in');
  }
  const phoneNumber = String(phone || '').trim();
  if (phoneNumber !== loginChallenge.phone) {
    throw new Error('The phone number changed. Request a new login code');
  }
  const phoneCode = String(code || '').trim();
  if (!phoneCode) throw new Error('Enter the Telegram login code');

  try {
    await client.invoke(new Api.auth.SignIn({
      phoneNumber,
      phoneCodeHash: loginChallenge.phoneCodeHash,
      phoneCode,
    }));
    const user = await client.getMe();
    store.set('sessionString', client.session.save());
    loginChallenge = null;
    return { ok: true, user: { id: user.id, firstName: user.firstName } };
  } catch (error) {
    if (error.errorMessage === 'SESSION_PASSWORD_NEEDED') {
      return { ok: false, needs: 'password', error: 'Two-step verification password required' };
    }
    throw error;
  }
});

ipcMain.handle('telegram:signInPassword', async (_, { password }) => {
  if (!client) throw new Error('Request a Telegram login code before signing in');
  const apiId = store.get('apiId');
  const apiHash = store.get('apiHash');
  if (!apiId || !apiHash) throw new Error('Telegram API credentials are missing');

  const user = await client.signInWithPassword(
    { apiId: Number(apiId), apiHash },
    {
      password: async () => String(password || ''),
      onError: () => true,
    }
  );
  store.set('sessionString', client.session.save());
  loginChallenge = null;
  return { ok: true, user: { id: user.id, firstName: user.firstName } };
});

ipcMain.handle('telegram:isAuthorized', async () => {
  if (!client) return { authorized: false };
  if (!client.connected) await client.connect();
  if (!(await client.checkAuthorization())) return { authorized: false };
  const user = await client.getMe();
  store.set('sessionString', client.session.save());
  return { authorized: true, user: { id: user.id, firstName: user.firstName } };
});

ipcMain.handle('telegram:disconnect', async () => {
  if (client) {
    try { await client.disconnect(); } catch (e) {}
    client = null;
  }
  loginChallenge = null;
  return { ok: true };
});

// ---- Download manager state ----
let downloadRunning = false;
let downloadPaused = false;
let downloadStop = false;
let activeCount = 0;
let queuedCount = 0;

async function waitForDownloadGate() {
  while (downloadPaused && !downloadStop) {
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return !downloadStop;
}

function notifyDownloadState(error) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('download:state', {
      running: downloadRunning,
      paused: downloadPaused,
      stopping: downloadRunning && downloadStop,
      active: activeCount,
      queued: queuedCount,
      error,
    });
  }
  updateTrayMenu();
}

ipcMain.handle('telegram:scan', async (_, { channel, fileTypes }) => {
  if (!client) throw new Error('Telegram client not connected');
  const allowedTypes = new Set(['video', 'document', 'photo']);
  const wanted = new Set(
    Array.isArray(fileTypes)
      ? fileTypes.filter((type) => allowedTypes.has(type))
      : ['video', 'document', 'photo']
  );
  if (wanted.size === 0) throw new Error('Select at least one file type in Settings before scanning');
  const entity = await client.getEntity(channel);
  const channelRef = String(channel).trim();
  const channelId = ensureChannelId({ title: entity.title || channelRef, username: channelRef });
  store.set('lastChannel', channelRef);
  store.set('lastChannelId', channelId);

  let count = 0;
  let scanned = 0;
  let mediaCount = 0;
  const mediaKinds = {};

  for await (const message of client.iterMessages(entity)) {
    scanned++;
    const media = message.media;
    if (!media) continue;
    mediaCount++;
    const mediaKind = media.className || media.constructor?.name || 'Unknown media';
    mediaKinds[mediaKind] = (mediaKinds[mediaKind] || 0) + 1;

    let type = null;
    let size = 0;
    let fileName = null;
    let mime = null;

    // gramjs media shape: message.photo / message.document
    if (message.photo) {
      if (!wanted.has('photo')) continue;
      type = 'photo';
      size = Math.max(
        0,
        ...(message.photo.sizes || []).map((photoSize) =>
          Number(photoSize.size) ||
          Math.max(0, ...(photoSize.sizes || []).map(Number))
        )
      );
      fileName = `photo_${message.id}.jpg`;
    } else if (message.document) {
      const doc = message.document;
      const mimeType = doc.mime_type || '';
      fileName = getTelegramDocumentFilename(doc, `file_${message.id}`);
      type = getTelegramDocumentType(doc, fileName);
      if (!wanted.has(type)) continue;
      size = Number(doc.size) || 0;
      mime = mimeType;
    } else {
      continue;
    }

    upsertFile(channelId, {
      message_id: message.id,
      filename: fileName,
      file_size: size,
      file_type: type,
      mime_type: mime,
      message_date: message.date ? new Date(message.date * 1000).toISOString() : '',
    });
    count++;
  }

  return {
    ok: true,
    channelId,
    channel: channelRef,
    title: entity.title || channelRef,
    found: count,
    scanned,
    media: mediaCount,
    mediaKinds,
  };
});

function sanitizeFilename(name) {
  return name.replace(/[<>:"/\\|?*]/g, '_').replace(/\s+$/, '').replace(/^\s+/, '') || 'file';
}

const reservedDownloadPaths = new Set();

function uniquePath(dir, name) {
  let candidate = path.join(dir, name);
  let i = 1;
  const base = path.parse(name).name;
  const ext = path.parse(name).ext;
  while (
    fs.existsSync(candidate) ||
    fs.existsSync(`${candidate}.part`) ||
    reservedDownloadPaths.has(candidate)
  ) {
    candidate = path.join(dir, `${base} (${i})${ext}`);
    i++;
  }
  reservedDownloadPaths.add(candidate);
  return candidate;
}

async function removePartialFile(filePath) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await fs.promises.unlink(filePath);
      return;
    } catch (error) {
      if (error.code === 'ENOENT') return;
      if (!['EBUSY', 'EPERM'].includes(error.code) || attempt === 4) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1)));
    }
  }
}

ipcMain.handle('telegram:download', async (_, { channelId, messageIds, folder }) => {
  if (!client) throw new Error('Telegram client not connected');
  if (downloadRunning) return { ok: false, error: 'A download is already running' };
  if (!Number.isSafeInteger(Number(channelId)) || Number(channelId) < 1) {
    return { ok: false, error: 'Scan a channel before downloading its files' };
  }
  if (!Array.isArray(messageIds) || messageIds.length === 0) {
    return { ok: false, error: 'Select at least one file to download' };
  }

  const rows = db
    .prepare(
      `SELECT files.*, channels.username AS channel_username
       FROM files
       JOIN channels ON channels.id = files.channel_id
       WHERE files.channel_id = ? AND files.message_id IN (${messageIds.map(() => '?').join(',')})`
    )
    .all(Number(channelId), ...messageIds);
  if (rows.length === 0) {
    downloadRunning = false;
    return { ok: false, error: 'No matching files were found in the download queue' };
  }

  const configuredConcurrency = Math.floor(Number(store.get('concurrency')) || 2);
  const concurrency = Math.max(1, Math.min(configuredConcurrency, rows.length));
  const configuredRetries = Math.floor(Number(store.get('retries')) || 3);
  const retries = Math.max(1, configuredRetries);
  const queue = [...rows];
  const downloadFolder = typeof folder === 'string' && folder.trim()
    ? folder
    : app.getPath('downloads');
  fs.mkdirSync(downloadFolder, { recursive: true });

  queuedCount = queue.length;
  downloadRunning = true;
  downloadPaused = false;
  downloadStop = false;
  activeCount = 0;

  notifyDownloadState();
  void runDownloadQueue(queue, downloadFolder, retries, concurrency)
    .catch((error) => {
      console.error('Download queue failed:', error);
      notifyDownloadState(error.message || String(error));
    })
    .finally(() => {
      const wasStopped = downloadStop;
      notifyQueueFinished(rows, wasStopped);
      downloadRunning = false;
      downloadPaused = false;
      downloadStop = false;
      activeCount = 0;
      queuedCount = 0;
      notifyDownloadState();
    });

  return { ok: true, queued: rows.length };
});

async function runDownloadQueue(queue, folder, retries, concurrency) {
  const workers = Array.from({ length: concurrency }, async () => {
    while (queue.length > 0 && !downloadStop) {
      if (!(await waitForDownloadGate()) || downloadStop) break;
      const file = queue.shift();
      if (!file) break;

      queuedCount = queue.length;
      activeCount++;
      notifyDownloadState();
      try {
        await downloadOne(file, folder, retries);
      } catch (error) {
        console.error(`Download failed for ${file.filename}:`, error);
        db.prepare('UPDATE files SET status = ? WHERE channel_id = ? AND message_id = ?')
          .run(downloadStop ? 'cancelled' : 'failed', file.channel_id, file.message_id);
        notifyRenderer(
          file.message_id,
          downloadStop ? 'cancelled' : 'failed',
          0,
          0,
          0,
          error.message || String(error)
        );
      } finally {
        activeCount--;
        notifyDownloadState();
      }
    }
  });

  const results = await Promise.allSettled(workers);
  const failedWorker = results.find((result) => result.status === 'rejected');
  if (failedWorker) throw failedWorker.reason;
}

function notifyQueueFinished(rows, wasStopped) {
  if (rows.length === 0) return;
  if (!Notification.isSupported()) {
    console.warn('Download completion notifications are not supported on this system.');
    return;
  }
  try {
    const channelId = rows[0].channel_id;
    const messageIds = rows.map((row) => row.message_id);
    const counts = db.prepare(
      `SELECT status, COUNT(*) AS count
       FROM files
       WHERE channel_id = ? AND message_id IN (${messageIds.map(() => '?').join(',')})
       GROUP BY status`
    ).all(channelId, ...messageIds);
    const summary = { completed: 0, failed: 0, cancelled: 0, pending: 0 };
    for (const row of counts) {
      if (Object.hasOwn(summary, row.status)) summary[row.status] = row.count;
    }

    const { title, body } = formatQueueNotification(summary, wasStopped);
    const notification = new Notification({
      title,
      body,
      icon: path.join(__dirname, 'assets', 'icon.png'),
    });
    notification.on('click', showMainWindow);
    notification.show();
  } catch (error) {
    console.error('Could not send the download completion notification:', error);
  }
}

ipcMain.handle('telegram:pause', () => {
  if (!downloadRunning || downloadStop) return { ok: false, error: 'No active download to pause' };
  downloadPaused = true;
  notifyDownloadState();
  return { ok: true };
});
ipcMain.handle('telegram:resume', () => {
  if (!downloadRunning || downloadStop) return { ok: false, error: 'No paused download to resume' };
  downloadPaused = false;
  notifyDownloadState();
  return { ok: true };
});
ipcMain.handle('telegram:stop', () => {
  if (!downloadRunning) return { ok: false, error: 'No active download to stop' };
  downloadStop = true;
  downloadPaused = false;
  notifyDownloadState();
  return { ok: true };
});
ipcMain.handle('telegram:status', () => ({
  running: downloadRunning,
  paused: downloadPaused,
  stopping: downloadRunning && downloadStop,
  active: activeCount,
  queued: queuedCount,
}));

async function downloadOne(file, folder, retries) {
  const {
    message_id: messageId,
    channel_id: channelId,
    filename,
    file_size: fileSize,
    channel_username: channel,
  } = file;
  const outPath = uniquePath(folder, sanitizeFilename(filename));
  const partialPath = `${outPath}.part`;

  try {
    let lastError = null;
    let completed = false;

    for (let attempt = 1; attempt <= retries && !downloadStop; attempt++) {
      try {
        if (!(await waitForDownloadGate()) || downloadStop) {
          throw new Error('Download stopped');
        }

        db.prepare('UPDATE files SET status = @status, progress = 0 WHERE channel_id = @channel AND message_id = @id')
          .run({ status: 'downloading', channel: channelId, id: messageId });
        notifyRenderer(messageId, 'downloading', 0);

        const entity = await client.getEntity(channel);
        const messages = await client.getMessages(entity, { ids: messageId });
        const message = messages[0];
        if (!message) throw new Error(`Telegram message ${messageId} was not found`);

        await client.downloadMedia(message, {
          outputFile: partialPath,
          progressCallback: async (received, total) => {
            if (!(await waitForDownloadGate()) || downloadStop) {
              throw new Error('Download stopped');
            }
            const currentBytes = Number(received.toString());
            const totalBytes = Number(total.toString()) || Number(fileSize) || 0;
            const pct = totalBytes
              ? Math.min(100, Math.round((currentBytes / totalBytes) * 100))
              : 0;
            db.prepare(
              `UPDATE files
               SET progress = @p, file_size = CASE WHEN @size > 0 THEN @size ELSE file_size END
               WHERE channel_id = @channel AND message_id = @id`
            ).run({ p: pct, size: totalBytes, channel: channelId, id: messageId });
            notifyRenderer(messageId, 'downloading', pct, currentBytes, totalBytes);
          },
        });

        if (downloadStop) throw new Error('Download stopped');
        await fs.promises.rename(partialPath, outPath);
        completed = true;
        break;
      } catch (error) {
        lastError = error;
        await removePartialFile(partialPath);

        if (downloadStop) break;
        if (attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
        }
      }
    }

    if (downloadStop && !completed) {
      db.prepare('UPDATE files SET status = ?, progress = 0 WHERE channel_id = ? AND message_id = ?')
        .run('cancelled', channelId, messageId);
      notifyRenderer(messageId, 'cancelled', 0);
      return;
    }

    if (!completed) {
      db.prepare('UPDATE files SET status = @status WHERE channel_id = @channel AND message_id = @id')
        .run({ status: 'failed', channel: channelId, id: messageId });
      notifyRenderer(messageId, 'failed', 0, 0, 0, String(lastError || 'Download failed'));
      return;
    }

    db.prepare('UPDATE files SET status = @status, progress = 100, local_path = @p WHERE channel_id = @channel AND message_id = @id')
      .run({ status: 'completed', p: outPath, channel: channelId, id: messageId });
    notifyRenderer(messageId, 'completed', 100, Number(fileSize) || 0, Number(fileSize) || 0);
  } finally {
    reservedDownloadPaths.delete(outPath);
  }
}

function notifyRenderer(messageId, status, progress, current, total, error) {
  if (!mainWindow || !mainWindow.webContents) return;
  mainWindow.webContents.send('download:event', {
    message_id: messageId,
    status,
    progress,
    current,
    total,
    error,
  });
}
