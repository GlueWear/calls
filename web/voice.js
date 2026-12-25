// VOICEMAIL: a few seconds of sound. Yours stays on your ship; theirs comes from
// their ship each time you play it, so it needs their ship to be on.

import { openMic, stop as letGo, playOn } from './media.js';

export const LONGEST = 5000;
const PATIENCE = 15000; // for a ship that may be off
const TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];

// LEAVING ONE. { ship, phase: 'starting' | 'recording' | 'done' | 'sending', sound, ms }
let now = null;
let tell = () => {};
export const current = () => now;
export const onChange = (f) => { tell = f; };

export async function record(who) {
  cancel();
  const mine = now = { ship: who, phase: 'starting', sound: null, ms: 0 };
  tell();
  let mic;
  try {
    mic = await openMic();
  } catch (e) {
    if (now === mine) cancel();
    throw e;
  }
  if (now !== mine) return letGo(mic);
  const type = window.MediaRecorder && TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) {
    letGo(mic);
    cancel();
    throw new Error('This browser can’t record sound.');
  }
  const pieces = [];
  const tape = mine.tape = new MediaRecorder(mic, { mimeType: type, audioBitsPerSecond: 48000 });
  let from = 0;
  tape.ondataavailable = (e) => { if (e.data.size) pieces.push(e.data); };
  tape.onstart = () => {
    from = performance.now();
    if (now !== mine) return enough(mine);
    mine.phase = 'recording';
    mine.late = setTimeout(enough, LONGEST, mine);
    tell();
  };
  tape.onstop = () => {
    clearTimeout(mine.late);
    letGo(mic);
    if (now !== mine) return;
    mine.ms = Math.min(LONGEST, Math.round(performance.now() - from));
    mine.sound = new Blob(pieces, { type: type.split(';')[0] });
    mine.phase = 'done';
    tell();
  };
  tape.start();
}

function enough(one) {
  if (one.tape && one.tape.state !== 'inactive') one.tape.stop();
}
export const finish = () => now && enough(now);

export function cancel() {
  const was = now;
  now = null;
  hush();
  if (!was) return;
  enough(was);
  tell();
}

const NOT = {
  full: 'You have as many sent voicemails as your ship keeps. Delete some in Voicemail, then send this one.',
  'too-big': 'That recording is too big to send.',
};
export async function send() {
  const mine = now;
  if (mine?.phase !== 'done') return;
  hush();
  mine.phase = 'sending';
  tell();
  const res = await fetch(`/apps/calls/voicemail?ship=${mine.ship}&ms=${mine.ms}`, {
    method: 'POST', headers: { 'content-type': mine.sound.type }, body: mine.sound,
  }).catch(() => null);
  if (now !== mine) return;
  if (!res?.ok) {
    mine.phase = 'done';
    tell();
    throw new Error(NOT[(await res?.json().catch(() => null))?.error] ?? 'Couldn’t send that. Try again.');
  }
  now = null;
  tell();
}

// PLAYING ONE
const sound = new Audio();
let playing = null; // { key, phase: 'getting' | 'playing', quit }
export const playingNow = () => playing;

export function hush() {
  if (!playing) return;
  playing.quit?.abort();
  playing = null;
  sound.pause();
  if (sound.src) URL.revokeObjectURL(sound.src);
  sound.removeAttribute('src');
  tell();
}
sound.onended = hush;

async function play(key, get) {
  const again = playing?.key === key;
  hush();
  if (again) return; // it was the stop button
  const mine = playing = { key, phase: 'getting', quit: new AbortController() };
  tell();
  try {
    const blob = await get(mine.quit);
    if (playing !== mine) return;
    sound.src = URL.createObjectURL(blob);
    playOn(sound);
    await sound.play();
    if (playing !== mine) return;
    mine.phase = 'playing';
    tell();
  } catch (e) {
    if (playing !== mine) return;
    hush();
    throw e.plain ? e : new Error('Couldn’t play that.');
  }
}

const plain = (text) => Object.assign(new Error(text), { plain: true });

export const preview = () => play('new', async () => now.sound);

// from: 'sent' for one of yours, or the ship that left it
export const hear = (from, id, name) => play(`${from}/${id}`, async (quit) => {
  const late = setTimeout(() => quit.abort(), PATIENCE);
  const away = `${name}’s ship isn’t answering. A voicemail plays from the ship that left it, so try again later.`;
  try {
    const res = await fetch(`/apps/calls/sound/${from}/${id}`, { signal: quit.signal, cache: 'no-store' });
    if (res.status === 404) throw plain('That voicemail has been deleted by whoever left it.');
    if (!res.ok) throw plain(res.status === 504 ? away : 'Couldn’t play that.');
    return await res.blob();
  } catch (e) {
    throw e.name === 'AbortError' ? plain(away) : e;
  } finally {
    clearTimeout(late);
  }
});
