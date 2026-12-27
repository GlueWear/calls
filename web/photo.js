// A PHOTO YOU GIVE SOMEONE goes in your own S3 storage, the one your ship has for
// Tlon. Tlon keeps only its address. The key to the storage is read from the ship
// when a photo is sent, and not kept.

import { ship } from './ship.js';

const SIDE = 640; // as large as it's ever shown
const enc = new TextEncoder();
const hex = (bytes) => [...new Uint8Array(bytes)].map((n) => n.toString(16).padStart(2, '0')).join('');
const hash = async (text) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
async function mac(key, text) {
  const k = await crypto.subtle.importKey('raw', typeof key === 'string' ? enc.encode(key) : key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(text));
}
const strict = (text) => encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

async function settings() {
  const [one, two] = await Promise.all(['/credentials', '/configuration'].map((p) => ship.scry('storage', p).catch(() => null)));
  const key = one?.['storage-update']?.credentials;
  const conf = two?.['storage-update']?.configuration;
  return key?.endpoint && key.accessKeyId && key.secretAccessKey && conf?.currentBucket ? { key, conf } : null;
}
// whether there's anywhere to put one
export const canKeep = async () => !!(await settings());

// where to send a file, good for ten minutes. The signature is all that leaves of the key
export async function signed({ key, conf }, name, open, now = new Date()) {
  const at = new URL(/^https?:\/\//.test(key.endpoint) ? key.endpoint : `https://${key.endpoint}`);
  const path = `${at.pathname.replace(/\/+$/, '')}/${[conf.currentBucket, ...name.split('/')].map(strict).join('/')}`;
  const time = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const scope = [time.slice(0, 8), conf.region || 'us-east-1', 's3', 'aws4_request'];
  const query = Object.entries({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Content-Sha256': 'UNSIGNED-PAYLOAD', 'X-Amz-Credential': [key.accessKeyId, ...scope].join('/'),
    'X-Amz-Date': time, 'X-Amz-Expires': '600', 'X-Amz-SignedHeaders': 'host', ...(open ? { 'x-amz-acl': 'public-read' } : {}),
  }).map(([k, v]) => `${k}=${strict(v)}`).join('&');
  const asked = ['PUT', path, query, `host:${at.host}`, '', 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  let by = `AWS4${key.secretAccessKey}`;
  for (const part of scope) by = await mac(by, part);
  const sig = hex(await mac(by, ['AWS4-HMAC-SHA256', time, scope.join('/'), await hash(asked)].join('\n')));
  return { host: at.hostname, plain: `${at.origin}${path}`, url: `${at.origin}${path}?${query}&X-Amz-Signature=${sig}` };
}

// Smaller, and without what a phone writes in a photo, such as where it was taken
async function shrink(file) {
  const picture = await createImageBitmap(file).catch(() => { throw new Error('Calls can’t open that picture. Try a JPG or a PNG.'); });
  const by = Math.min(1, SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * by));
  canvas.height = Math.max(1, Math.round(picture.height * by));
  canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const type = /png|webp|gif/.test(file.type) ? 'image/png' : 'image/jpeg'; // these can be see-through
  return new Promise((done, fail) => { canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('Calls can’t open that picture.'))), type, 0.85); });
}

const shows = (src) => new Promise((done) => {
  const img = new Image();
  const late = setTimeout(() => done(false), 20000);
  img.onload = () => { clearTimeout(late); done(true); };
  img.onerror = () => { clearTimeout(late); done(false); };
  img.src = src;
});

// -> its address on the web
export async function keep(file) {
  const blob = await shrink(file);
  const has = await settings();
  const no = () => new Error('The photo couldn’t be uploaded.');
  if (!has || !crypto.subtle) throw no();
  const name = `${ship.name.slice(1)}/${new Date().toISOString().slice(0, 10)}-${hex(crypto.getRandomValues(new Uint8Array(12)))}.${blob.type === 'image/png' ? 'png' : 'jpg'}`;
  const send = async (open) => {
    const to = await signed(has, name, open);
    const headers = { 'content-type': blob.type };
    // Digital Ocean's wants these said twice, as Tlon does
    if (to.host.endsWith('.digitaloceanspaces.com')) Object.assign(headers, { 'cache-control': 'public, max-age=3600' }, open && { 'x-amz-acl': 'public-read' });
    return { to, res: await fetch(to.url, { method: 'PUT', body: blob, headers, credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(60000) }) };
  };
  let sent;
  try {
    sent = await send(true);
    if (sent.res.status === 400) sent = await send(false); // some won't have it said who may see one file
  } catch { throw no(); }
  if (!sent.res.ok) throw no();
  const at = has.conf.publicUrlBase ? new URL(name, has.conf.publicUrlBase).href : sent.to.plain;
  if (!(await shows(at))) throw new Error('Your storage took the photo but won’t show it. Its files have to be public.');
  return at;
}
