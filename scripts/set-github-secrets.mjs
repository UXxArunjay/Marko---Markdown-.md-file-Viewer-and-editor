// Run this yourself: node scripts/set-github-secrets.mjs
// Uploads the Android signing values to this repo's GitHub Actions secrets. Nothing secret is printed.
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO = 'UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor';
const root = path.resolve(import.meta.dirname, '..');
const android = path.join(root, 'android');
const props = Object.fromEntries(fs.readFileSync(path.join(android, 'keystore.properties'), 'utf8')
  .split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
const keystore = path.join(android, 'keystore', 'marko-release.jks');

const secrets = {
  ANDROID_KEYSTORE_BASE64: fs.readFileSync(keystore).toString('base64'),
  ANDROID_KEYSTORE_PASSWORD: props.storePassword,
  ANDROID_KEY_ALIAS: props.keyAlias,
  ANDROID_KEY_PASSWORD: props.keyPassword
};
for (const [name, value] of Object.entries(secrets)) if (!value) throw new Error(`${name} is empty`);

const tmp = path.join(os.tmpdir(), 'marko-secrets');
execSync(`npm install --prefix "${tmp}" libsodium-wrappers@0.7.15`, { stdio: 'ignore' });
const sodium = createRequire(path.join(tmp, 'index.js'))('libsodium-wrappers');
await sodium.ready;

const token = execSync('git credential fill', { input: 'protocol=https\nhost=github.com\n\n' })
  .toString().match(/^password=(.*)$/m)?.[1];
if (!token) throw new Error('No GitHub login found in Git Credential Manager.');

const api = async (url, options = {}) => {
  const res = await fetch(`https://api.github.com/repos/${REPO}/actions/secrets${url}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'marko' }
  });
  if (!res.ok) throw new Error(`GitHub returned ${res.status} for ${url}`);
  return res.status === 204 || res.status === 201 ? null : res.json();
};

const { key, key_id } = await api('/public-key');
const publicKey = sodium.from_base64(key, sodium.base64_variants.ORIGINAL);
for (const [name, value] of Object.entries(secrets)) {
  const sealed = sodium.crypto_box_seal(sodium.from_string(value), publicKey);
  await api(`/${name}`, {
    method: 'PUT',
    body: JSON.stringify({ encrypted_value: sodium.to_base64(sealed, sodium.base64_variants.ORIGINAL), key_id })
  });
  console.log('set', name);
}
console.log('Done.');
