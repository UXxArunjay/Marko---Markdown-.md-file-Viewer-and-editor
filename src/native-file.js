/**
 * Bridge to Marko's native "MarkoFile" plugin on Android (MarkoFilePlugin.java)
 * and iPhone/iPad (MarkoFilePlugin.swift). Blob downloads and window.print() do
 * nothing inside the app WebViews, so the system "Save to" and print sheets are used.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

const MarkoFile = registerPlugin('MarkoFile');

/** True inside the Android or iOS app */
export function isNativeMobile() {
  try {
    return Capacitor.isNativePlatform() && ['android', 'ios'].includes(Capacitor.getPlatform());
  } catch {
    return false;
  }
}

// Older name kept for existing imports
export const isAndroidNative = isNativeMobile;

/**
 * @returns {Promise<{success?: boolean, cancelled?: boolean, fileName?: string, error?: string}>}
 */
export async function nativeSaveFile(fileName, content, mimeType = 'text/markdown', base64 = null) {
  try {
    const res = await MarkoFile.saveFile(base64 ? { fileName, base64, mimeType } : { fileName, content, mimeType });
    return res || { cancelled: true };
  } catch (err) {
    return { success: false, error: (err && err.message) || String(err) };
  }
}

export async function nativePrint(jobName = 'Marko Document') {
  try {
    await MarkoFile.printPage({ jobName });
    return true;
  } catch (err) {
    console.warn('[Marko] Native print failed:', err);
    return false;
  }
}
