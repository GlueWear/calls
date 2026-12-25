// RECORDING YOUR SCREEN DURING A CALL: a screen, window or tab you pick, with
// everyone's voices. It's kept in this browser and saved to your downloads when
// you stop, or when the call ends. Nothing goes to a ship or a server.

import { openScreen, canShare, stop as letGo } from './media.js';

const KINDS = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
const PIECE = 10000; // the browser hands over what it has this often, so a long one isn't all held in memory

let now = null;
export const canRecord = () => canShare() && 'MediaRecorder' in window;
export const recording = () => !!now;

// voices: streams. Called again whenever who's speaking may have changed
export function hear(voices) {
  if (!now) return;
  const tracks = new Map(voices.filter(Boolean).flatMap((s) => s.getAudioTracks()).filter((t) => t.readyState === 'live').map((t) => [t.id, t]));
  for (const [id, source] of now.heard) if (!tracks.has(id)) { source.disconnect(); now.heard.delete(id); }
  for (const [id, track] of tracks) {
    if (now.heard.has(id)) continue;
    const source = now.mixer.createMediaStreamSource(new MediaStream([track]));
    source.connect(now.out);
    now.heard.set(id, source);
  }
}

// true once it's going, false if they thought better of it
export async function start(name, changed) {
  if (now) return true;
  const picture = await openScreen(false);
  if (!picture) return false;
  const mixer = new AudioContext();
  const out = mixer.createMediaStreamDestination();
  const pieces = [];
  const type = KINDS.find((k) => MediaRecorder.isTypeSupported(k));
  const tape = new MediaRecorder(new MediaStream([...picture.getVideoTracks(), ...out.stream.getAudioTracks()]), { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 3e6 });
  const mine = { picture, mixer, out, tape, heard: new Map() };
  tape.ondataavailable = (e) => { if (e.data.size) pieces.push(e.data); };
  tape.onstop = () => {
    letGo(picture);
    mixer.close();
    if (now === mine) now = null;
    if (pieces.length) save(new Blob(pieces, { type: tape.mimeType }), name);
    changed();
  };
  // the browser has its own button to stop
  picture.getVideoTracks()[0].onended = () => { if (tape.state !== 'inactive') tape.stop(); };
  tape.start(PIECE);
  now = mine;
  return true;
}

export function stop() {
  if (now && now.tape.state !== 'inactive') now.tape.stop();
}

function save(blob, name) {
  const at = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${name} ${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}.${two(at.getMinutes())}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`.replace(/[/\\:*?"<>|]/g, '-');
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
