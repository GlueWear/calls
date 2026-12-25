// Microphones, cameras and speakers: which to use, and getting at them.

import { blurred } from './blur.js';

const KEY = 'calls.devices';
export const chosen = { mic: '', camera: '', speaker: '', noise: true, blur: false };
try { Object.assign(chosen, JSON.parse(localStorage.getItem(KEY))); } catch {}

export function choose(kind, id) {
  chosen[kind] = id;
  try { localStorage.setItem(KEY, JSON.stringify(chosen)); } catch {}
}

const KINDS = { audioinput: 'mic', videoinput: 'camera', audiooutput: 'speaker' };

// { mic, camera, speaker }: each a list of { id, name }. Browsers hide the
// names until we've been let use one.
export async function devices() {
  const found = { mic: [], camera: [], speaker: [] };
  for (const d of await navigator.mediaDevices?.enumerateDevices?.() ?? []) {
    const kind = KINDS[d.kind];
    if (!kind || !d.deviceId || d.deviceId === 'default' || d.deviceId === 'communications') continue;
    found[kind].push({ id: d.deviceId, name: d.label || `${{ mic: 'Microphone', camera: 'Camera', speaker: 'Speaker' }[kind]} ${found[kind].length + 1}` });
  }
  return found;
}

const WHAT = { audio: 'microphone', video: 'camera' };

function explain(e, kind) {
  const what = WHAT[kind];
  if (['NotAllowedError', 'SecurityError'].includes(e.name)) return new Error(`Your browser is blocking the ${what}. Allow it for this site, then try again.`);
  if (e.name === 'NotFoundError') return new Error(`No ${what} found. Connect one, then try again.`);
  if (e.name === 'NotReadableError') return new Error(`Another app is using the ${what}. Close it, then try again.`);
  return new Error(`Couldn’t use the ${what}.`);
}

async function open(kind, id, more) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Calls need a secure address. Open your ship over https, or on localhost.');
  }
  const ask = (exact) => navigator.mediaDevices.getUserMedia({ [kind]: { ...more, ...(exact ? { deviceId: { exact } } : {}) } });
  try {
    return await ask(id);
  } catch (e) {
    // the one they chose is unplugged: use whatever there is
    if (id && ['OverconstrainedError', 'NotFoundError'].includes(e.name)) {
      try { return await ask(''); } catch (again) { throw explain(again, kind); }
    }
    throw explain(e, kind);
  }
}

export const openMic = () => open('audio', chosen.mic, { echoCancellation: true, noiseSuppression: chosen.noise, autoGainControl: true });

// On a phone or tablet: the camera on the front or the one on the back
export const touch = matchMedia('(pointer: coarse)').matches;
let facing = 'user';
export const facingOf = (stream) => (stream?.source ?? stream)?.getVideoTracks()[0]?.getSettings?.().facingMode ?? (touch && !chosen.camera ? facing : 'user');
export function turnAround(stream) {
  facing = facingOf(stream) === 'environment' ? 'user' : 'environment';
  choose('camera', '');
}
const plainCamera = () => open('video', chosen.camera, { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, ...(touch && !chosen.camera ? { facingMode: facing } : {}) });
// if blur stops working in the middle. The camera is off by then
let lost = () => {};
export const onLost = (f) => { lost = f; };
export async function openCamera() {
  const stream = await plainCamera();
  if (!chosen.blur) return stream;
  try {
    return await blurred(stream, (s) => lost(s));
  } catch {
    stop(stream);
    throw new Error('Couldn’t blur your background, so your camera is off. To use it anyway, turn off blur in Settings.');
  }
}
// no phone lets a page see its screen, though some browsers there say they could
const phone = touch && Math.min(screen.width, screen.height) < 600;
export const canShare = () => !phone && !!navigator.mediaDevices?.getDisplayMedia;

// null if they thought better of it. Which sounds come with it is up to the
// browser and the system: a tab's always can in Chrome and Edge.
export async function openScreen(sounds = true) {
  try {
    return await navigator.mediaDevices.getDisplayMedia({
      video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 15, max: 30 } },
      audio: sounds && { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      ...(sounds ? { systemAudio: 'include' } : {}),
    });
  } catch (e) {
    // blocked by the computer looks the same as changing your mind, but for its words
    if (/system|policy/i.test(e.message)) throw new Error('Your computer is blocking your browser from seeing the screen. On a Mac, allow it in System Settings, Privacy & Security, Screen & System Audio Recording. Then reopen the browser.');
    if (e.name === 'NotAllowedError' || e.name === 'AbortError') return null;
    throw new Error('Couldn’t get a picture of the screen.');
  }
}

// One voice to send: the microphone, with a shared screen's sound mixed in if it
// has any. Close the mixer, if there is one, when it's no longer sent.
export function blend(mic, screen) {
  const [track] = mic.getAudioTracks();
  const extra = screen?.getAudioTracks()[0];
  if (!extra) return { track, mixer: null };
  const mixer = new AudioContext();
  const out = mixer.createMediaStreamDestination();
  for (const t of [track, extra]) mixer.createMediaStreamSource(new MediaStream([t])).connect(out);
  return { track: out.stream.getAudioTracks()[0], mixer };
}

export const stop = (stream) => { stream?.done?.(); stream?.getTracks().forEach((t) => t.stop()); };

export async function playOn(node) {
  if (node.setSinkId) await node.setSinkId(chosen.speaker).catch(() => {});
}

// No ringing for now: Starscape's notifications are enough. true brings it back
const NOISE = false;

// RINGING. One loop of sound, made once and repeated by the browser itself.
let ctx = null;
let ringing = null;

export function ring(kind) { // 'in', 'out' or null
  if (!NOISE) return;
  if (ringing?.kind === kind) return;
  ringing?.source.stop();
  ringing = null;
  if (!kind) return;
  try {
    ctx ??= new AudioContext();
    ctx.resume();
    const rate = ctx.sampleRate;
    const [notes, length, loud] = kind === 'in'
      ? [[[0, 0.36, 659], [0.18, 0.7, 880], [0.9, 1.26, 659], [1.08, 1.6, 880]], 3.2, 0.16]
      : [[[0, 1.1, 440]], 4, 0.05];
    const sound = ctx.createBuffer(1, rate * length, rate);
    const data = sound.getChannelData(0);
    for (const [from, to, pitch] of notes) {
      for (let i = Math.floor(from * rate); i < to * rate; i++) {
        const t = i / rate - from;
        const fade = Math.min(1, t / 0.02, (to - from - t) / 0.12);
        data[i] += Math.sin(2 * Math.PI * pitch * t) * fade * loud;
      }
    }
    const source = ctx.createBufferSource();
    source.buffer = sound;
    source.loop = true;
    source.connect(ctx.destination);
    source.start();
    ringing = { kind, source };
  } catch {} // no sound until the page has been clicked: the screen still shows it
}
