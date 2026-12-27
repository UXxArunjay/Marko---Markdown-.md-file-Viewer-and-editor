/**
 * Windows default-app helpers.
 *
 * File associations (.md / .markdown, "Open with", Default Apps entry) are written ONCE
 * by the installer (build/installer.nsh + electron-builder fileAssociations).
 *
 * The app itself no longer writes to the registry, launches PowerShell with inline
 * C# (Add-Type / DllImport), rundll32 or cmd.exe at runtime. Those behaviours are
 * classic malware heuristics and were the main reason antivirus / SmartScreen
 * flagged Marko as dangerous.
 */
const { execFile } = require('child_process');
const path = require('path');
const { shell } = require('electron');

const REG_EXE = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');

let cachedIsDefault = null;
let cacheTime = 0;

function regQuery(key, valueArgs) {
  return new Promise((resolve) => {
    execFile(REG_EXE, ['query', key, ...valueArgs], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
      resolve(err ? '' : String(stdout || ''));
    });
  });
}

/**
 * Read-only check whether Marko is the default handler for .md files.
 * Returns a cached synchronous answer and refreshes it in the background.
 */
function isDefaultMarkdownViewer() {
  if (process.platform !== 'win32') return false;
  refreshDefaultStatus();
  return Boolean(cachedIsDefault);
}

async function refreshDefaultStatus() {
  if (cachedIsDefault !== null && Date.now() - cacheTime < 2000) return cachedIsDefault;
  cacheTime = Date.now();
  const userChoice = await regQuery(
    'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.md\\UserChoice',
    ['/v', 'ProgId']
  );
  let isDefault = /ProgId\s+REG_SZ\s+\S*marko/i.test(userChoice);
  if (!isDefault && !/ProgId\s+REG_SZ/i.test(userChoice)) {
    const classDefault = await regQuery('HKCU\\Software\\Classes\\.md', ['/ve']);
    isDefault = /REG_SZ\s+\S*marko/i.test(classDefault);
  }
  cachedIsDefault = isDefault;
  return isDefault;
}

/**
 * Opens the Windows "Default apps" settings page for Marko so the user can
 * choose it themselves (Windows does not allow apps to set this silently).
 */
async function openDefaultAppsSettings() {
  if (process.platform !== 'win32') return false;
  try {
    await shell.openExternal('ms-settings:defaultapps?registeredAppUser=Marko');
    return true;
  } catch {
    try {
      await shell.openExternal('ms-settings:defaultapps');
      return true;
    } catch {
      return false;
    }
  }
}

module.exports = {
  isDefaultMarkdownViewer,
  refreshDefaultStatus,
  openDefaultAppsSettings
};
