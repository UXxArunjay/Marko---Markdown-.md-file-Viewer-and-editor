const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const {
  refreshDefaultStatus,
  openDefaultAppsSettings
} = require('./windows-assoc.cjs');

// Documents Marko opens / saves through IPC
const BINARY_EXTENSIONS = new Set(['.pdf', '.docx', '.xlsx', '.xlsm', '.xls', '.ods', '.png', '.jpg', '.jpeg',
  '.gif', '.webp', '.bmp', '.avif', '.ico', '.svg']);
const TEXT_EXTENSIONS = new Set(['.md', '.markdown', '.mdown', '.mkd', '.mkdn', '.mdx', '.txt', '.text', '.log', '.csv',
  '.tsv', '.json', '.jsonc', '.xml', '.yaml', '.yml', '.toml', '.ini', '.cfg', '.conf', '.html', '.htm', '.css', '.scss',
  '.less', '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.vue', '.py', '.rb', '.php', '.java', '.kt', '.swift', '.go',
  '.rs', '.c', '.h', '.cpp', '.hpp', '.cs', '.dart', '.lua', '.r', '.sh', '.ps1', '.bat', '.cmd', '.sql', '.srt', '.vtt',
  '.tex', '.rst', '.adoc', '.org', '.properties', '.gradle', '.env']);
// Executables, scripts that Windows runs directly, shortcuts etc. are never written by Marko
const BLOCKED_WRITE_EXTENSIONS = new Set(['.exe', '.dll', '.msi', '.com', '.scr', '.lnk', '.vbs', '.vbe', '.js_', '.jse',
  '.wsf', '.wsh', '.hta', '.cpl', '.reg', '.sys', '.drv', '.pif', '.jar']);
const MAX_FILE_BYTES = 100 * 1024 * 1024; // 100 MB

let mainWindow = null;
let pendingFile = null;

process.on('uncaughtException', (err) => {
  console.error('[Marko] Uncaught exception:', err);
});
process.on('unhandledRejection', (err) => {
  console.error('[Marko] Unhandled rejection:', err);
});

function isAllowedDocument(filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  return TEXT_EXTENSIONS.has(ext) || BINARY_EXTENSIONS.has(ext);
}

function isBinaryDocument(filePath) {
  return BINARY_EXTENSIONS.has(path.extname(filePath || '').toLowerCase());
}

/**
 * Read a document safely and return the payload sent to the renderer.
 */
function loadDocumentFromDisk(targetPath) {
  try {
    if (!targetPath || typeof targetPath !== 'string') {
      return { success: false, error: 'No file path provided' };
    }
    const resolvedPath = path.resolve(targetPath);
    const stat = fs.statSync(resolvedPath);
    if (!stat.isFile()) return { success: false, error: 'Not a file: ' + resolvedPath };
    if (stat.size > MAX_FILE_BYTES) {
      return { success: false, error: 'File is too large to open (over 100 MB).' };
    }
    const base = { success: true, fileName: path.basename(resolvedPath), filePath: resolvedPath, size: stat.size };
    if (isBinaryDocument(resolvedPath)) {
      return { ...base, encoding: 'base64', data: fs.readFileSync(resolvedPath).toString('base64') };
    }
    const buf = fs.readFileSync(resolvedPath);
    if (!TEXT_EXTENSIONS.has(path.extname(resolvedPath).toLowerCase()) && buf.subarray(0, 4096).includes(0)) {
      return { success: false, error: `Marko can't open "${path.basename(resolvedPath)}".` };
    }
    let content = buf.toString('utf-8');
    if (content.charCodeAt(0) === 0xfeff) content = content.slice(1); // strip UTF-8 BOM
    return { ...base, encoding: 'utf8', content };
  } catch (err) {
    return { success: false, error: err.code === 'ENOENT' ? 'File does not exist: ' + targetPath : err.message };
  }
}

// Find markdown file path from process arguments
function findFileInArgs(argv) {
  if (!Array.isArray(argv)) return null;
  for (const arg of argv) {
    if (!arg || typeof arg !== 'string' || arg.startsWith('-')) continue;
    try {
      if (fs.existsSync(arg) && fs.statSync(arg).isFile()) {
        return path.resolve(arg);
      }
    } catch {}
  }
  return null;
}

function toRendererPayload(filePath) {
  const res = loadDocumentFromDisk(filePath);
  return res.success ? res : { error: res.error };
}

function deliverFile(filePath) {
  if (!filePath) return;
  const payload = toRendererPayload(filePath);
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isLoading()) {
    mainWindow.webContents.send('open-file', payload);
  } else {
    // Renderer not ready yet: it pulls this via get-initial-file once loaded
    pendingFile = payload;
  }
}

// Single instance lock to prevent multiple duplicate windows
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  const initialFilePath = findFileInArgs(process.argv.slice(app.isPackaged ? 1 : 2));
  if (initialFilePath) pendingFile = toRendererPayload(initialFilePath);

  // When user double-clicks another .md file while app is already open
  app.on('second-instance', (_event, commandLine) => {
    const newFilePath = findFileInArgs(commandLine.slice(1));
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
    deliverFile(newFilePath);
  });

  // macOS "Open With"
  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    deliverFile(filePath);
  });

  app.whenReady().then(createWindow);
}

function isAppUrl(url) {
  return url.startsWith('file://') || (!app.isPackaged && url.startsWith('http://localhost:5173'));
}

function createWindow() {
  const appIconPath = process.platform === 'win32'
    ? path.join(__dirname, 'icon.ico')
    : path.join(__dirname, 'icon.png');

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 700,
    minHeight: 520,
    title: 'Marko - Markdown Viewer & Editor',
    icon: fs.existsSync(appIconPath) ? appIconPath : undefined,
    backgroundColor: '#0d1117',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      spellcheck: true
    }
  });

  const wc = mainWindow.webContents;

  // Links with target=_blank / window.open -> system browser, never a new Electron window
  wc.setWindowOpenHandler(({ url }) => {
    if (/^(https?:|mailto:)/i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  // Never let a clicked link replace the app itself
  wc.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) {
      event.preventDefault();
      if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url).catch(() => {});
    }
  });

  // Renderer asked to block closing (unsaved changes) -> ask the user
  wc.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'warning',
      buttons: ['Discard changes and close', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      title: 'Unsaved changes',
      message: 'This document has unsaved changes.',
      detail: 'Marko keeps a recovery draft, but unsaved changes may be lost.'
    });
    if (choice === 0) event.preventDefault(); // allow unload
  });

  // Recover automatically if the renderer crashes or hangs
  wc.on('render-process-gone', (_e, details) => {
    console.error('[Marko] Renderer gone:', details && details.reason);
    if (details && details.reason !== 'clean-exit' && mainWindow && !mainWindow.isDestroyed()) {
      setTimeout(() => loadApp(), 500);
    }
  });
  mainWindow.on('unresponsive', () => console.warn('[Marko] Window unresponsive'));

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  loadApp();
}

function loadApp() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const distPath = path.join(__dirname, '../dist/index.html');
  const isDev = !app.isPackaged && (process.env.NODE_ENV === 'development' || process.argv.includes('--dev'));

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173').catch(() => {
      if (fs.existsSync(distPath)) mainWindow.loadFile(distPath);
    });
  } else {
    mainWindow.loadFile(distPath).catch((err) => {
      console.error('[Marko] Failed to load app:', err);
    });
  }
}

// ---------------------------------------------------------------------------
// IPC Handlers
// ---------------------------------------------------------------------------
// Opens only Windows' own "Speech" settings page (to add or download more system voices)
ipcMain.handle('open-speech-settings', async () => {
  if (process.platform !== 'win32') return false;
  try { await shell.openExternal('ms-settings:speech'); return true; } catch { return false; }
});

// Windows "Graphics settings" preference for Marko only (0 = Windows decides, 1 = power saving/integrated, 2 = high performance/dedicated)
const GPU_KEY = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences';
function readGpuPref() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(0);
    require('child_process').execFile('reg', ['query', GPU_KEY, '/v', process.execPath], { windowsHide: true }, (err, out) => {
      const m = !err && /GpuPreference=(\d)/.exec(out || '');
      resolve(m ? Number(m[1]) : 0);
    });
  });
}
ipcMain.handle('get-gpu-preference', () => readGpuPref());
ipcMain.handle('set-gpu-preference', (_e, value) => {
  if (process.platform !== 'win32') return false;
  const v = [0, 1, 2].includes(Number(value)) ? Number(value) : 0;
  const cp = require('child_process');
  const args = v === 0
    ? ['delete', GPU_KEY, '/v', process.execPath, '/f']
    : ['add', GPU_KEY, '/v', process.execPath, '/t', 'REG_SZ', '/d', `GpuPreference=${v};`, '/f'];
  return new Promise((resolve) => cp.execFile('reg', args, { windowsHide: true }, (err) => {
    if (err && v !== 0) return resolve(false);
    resolve(true);
    setTimeout(() => { app.relaunch(); app.exit(0); }, 400);
  }));
});
ipcMain.handle('get-initial-file', () => {
  const file = pendingFile;
  pendingFile = null;
  return file;
});

ipcMain.handle('read-file', async (_event, targetPath) => {
  return loadDocumentFromDisk(targetPath);
});

ipcMain.handle('save-file', async (_event, payload) => {
  const { filePath, content, encoding } = payload || {};
  try {
    if (!filePath || typeof filePath !== 'string') return { success: false, error: 'No file path provided' };
    if (typeof content !== 'string') return { success: false, error: 'Invalid content' };
    const resolvedPath = path.resolve(filePath);
    const ext = path.extname(resolvedPath).toLowerCase();
    if (BLOCKED_WRITE_EXTENSIONS.has(ext) || !isAllowedDocument(resolvedPath)) {
      return { success: false, error: 'Marko does not save this type of file.' };
    }
    // Never write text over a binary document (e.g. Markdown into a .docx)
    if (isBinaryDocument(resolvedPath) && encoding !== 'base64') {
      return { success: false, error: 'This file must be saved in its own format.' };
    }
    const data = encoding === 'base64' ? Buffer.from(content, 'base64') : content;
    // Atomic write: write a temp file then rename, so a crash never leaves a half-written document
    const tmpPath = `${resolvedPath}.marko-tmp-${process.pid}`;
    fs.writeFileSync(tmpPath, data);
    try {
      fs.renameSync(tmpPath, resolvedPath);
    } catch (renameErr) {
      // e.g. file locked by another program on Windows: fall back to direct write
      try { fs.unlinkSync(tmpPath); } catch {}
      fs.writeFileSync(resolvedPath, data);
    }
    return { success: true };
  } catch (err) {
    console.error('Failed to save file:', err);
    return { success: false, error: err.message };
  }
});

// Default App Handlers (read-only registry check; no registry writes at runtime)
ipcMain.handle('check-default-app', async () => {
  try {
    const isDefault = process.platform === 'win32' ? Boolean(await refreshDefaultStatus()) : false;
    return { isDefault, isWindows: process.platform === 'win32' };
  } catch (err) {
    console.error('[Marko] Error checking default app:', err);
    return { isDefault: false, isWindows: process.platform === 'win32' };
  }
});

ipcMain.handle('set-default-app', async () => {
  try {
    const success = await openDefaultAppsSettings();
    return { success };
  } catch (err) {
    console.error('[Marko] Error opening default apps:', err);
    return { success: false, error: err.message };
  }
});

// macOS dock activation
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// Quit when all windows are closed, except on macOS
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
