// A 1:1 CALL. Sound and pictures go straight between the two browsers. Trunk
// carries the words that set it up, the way Talon and the others use it: a ring,
// then one offer and one answer, each complete, so nothing about the connection
// is sent later.
//
// Everything that may be sent is therefore in the first offer: one voice and one
// picture. The camera or a shared screen goes on the picture, and a shared
// screen's sound is mixed in with the voice.

import { ship, calls, trunk } from './ship.js';
import { DOWN } from './server.js';
import { openMic, openCamera, openScreen, blend, playOn, stop, ring } from './media.js';

const LANE = 'calls-media'; // says whether a picture or the mic is on
const LANES = [LANE, 'ursketch-media'];
const GATHER = 5000; // the longest we spend finding out how we can be reached
const OFFER = 12000; // ...so an offer this long after its ring isn't coming
const AGAIN = 6000; // ...but Trunk gives it again to a page that has just begun to listen

let now = null; // the call this page is on
let tell = () => {};
export const current = () => now;
export const onChange = (f) => { tell = f; };

const sound = new Audio();
sound.autoplay = true;

// is there a picture to look at? They say so, or else it's whether one is arriving
export const seeing = (call) => !!call.picture && (call.said ? !!call.theirs : call.arriving);

const mark = (sdp) => sdp?.match(/^a=fingerprint:(.+)$/m)?.[1].trim() ?? '';
const signal = (call, kind, more = {}) => trunk({ send: { ship: call.ship, sig: { [kind]: { id: call.id, ...more } } } });

function check(type, how) {
  if (!how?.sdp || !how.fpr || mark(how.sdp) !== how.fpr) throw new Error('That call’s security check failed, so it was ended.');
  return { type, sdp: how.sdp };
}

// OFFERS TRUNK GAVE THIS PAGE, for calls that haven't been answered yet
const offers = new Map(); // call id -> { from, offer }
function keep(from, { offer, reject, hangup }) {
  if (offer?.id) {
    offers.delete(offer.id);
    offers.set(offer.id, { from, offer });
    if (offers.size > 16) offers.delete(offers.keys().next().value);
  }
  offers.delete((reject ?? hangup)?.id);
}
const kept = ({ id, ship: from }) => (offers.get(id)?.from === from ? offers.get(id).offer : null);

// WHEN THIS PAGE BEGAN TO LISTEN TO TRUNK. A call that was ringing already is told
// to it again then, with its offer. Trunk does that from wire 21 on
let began = 0;
let again = true;
export function listening(wire) {
  again = wire >= 21;
  began = Date.now();
  now?.look?.();
}

// The offer follows the ring by a few seconds. Someone who answers from a
// notification is here before this page has heard anything, however long it's rung
const wait = (call, at) => new Promise((done) => {
  const start = Date.now();
  let late;
  call.arrived = () => { clearTimeout(late); call.look = null; done(); };
  call.look = () => {
    clearTimeout(late);
    // not listening yet: that's still to come, but not for ever
    const from = began || start + OFFER;
    late = setTimeout(call.arrived, Math.max(0, at + OFFER - Date.now(), again ? from + AGAIN - Date.now() : 0));
  };
  call.look();
});

async function iceServers() {
  const list = await ship.scry('trunk', '/ice').catch(() => null);
  return (Array.isArray(list) ? list : [])
    .filter((s) => /^(stuns?|turns?):/i.test(s.url))
    .map(({ url, user, cred }) => ({ urls: url, ...(user ? { username: user, credential: cred } : {}) }));
}

// Describe our side once every way to reach us is known, or after a while
// whatever is known: a server that's down shouldn't hold up a call.
async function describe(pc, desc) {
  await pc.setLocalDescription(desc);
  if (pc.iceGatheringState !== 'complete') {
    await new Promise((done) => {
      const late = setTimeout(done, GATHER);
      pc.addEventListener('icegatheringstatechange', () => {
        if (pc.iceGatheringState === 'complete') { clearTimeout(late); done(); }
      });
    });
  }
  const { sdp } = pc.localDescription;
  return { sdp, fpr: mark(sdp) };
}

function hold(call, lane) {
  if (!LANES.includes(lane.label)) return;
  call.lane = lane;
  lane.onopen = () => say(call);
  lane.onmessage = (e) => {
    if (typeof e.data !== 'string' || e.data.length > 200) return;
    try {
      const { video, muted, recording, moves, join, cant } = JSON.parse(e.data);
      if (join) return void onMove(String(join));
      if (cant) return void onCant();
      call.canMove = moves === true;
      if (call.canMove) call.known?.(true);
      call.said = true;
      call.theirs = ['camera', 'screen'].includes(video) ? video : null;
      call.theyMuted = muted === true;
      call.theyRecord = recording === true;
      tell();
    } catch {}
  };
}

function say(call) {
  if (call.lane?.readyState === 'open') call.lane.send(JSON.stringify({ video: call.sharing, muted: call.muted, recording: call.recording, moves: true }));
}

// BECOMING A GROUP CALL, when one of you adds someone. Their page asks this one,
// over the call itself, to come to the new call. This one stays up until both are
// on it, so if it can't be done nothing is lost.
//   { join: the line's name, on the ship of whoever asks } or { cant: true }
// moves, above, says that we know how.
let onMove = () => {};
let onCant = () => {};
export const onMoving = (move, cant) => { onMove = move; onCant = cant; };
export function ask(what) {
  if (now?.lane?.readyState === 'open') now.lane.send(JSON.stringify(what));
}
// They've just answered: whether they know how is said once we're connected
export function canCome() {
  const call = now;
  if (!call || call.canMove) return Promise.resolve(!!call);
  return new Promise((done) => { call.known = done; setTimeout(done, 8000, false); });
}
// We're both there. What we send goes along, still on. asked: they hadn't answered
// this one, and have been asked onto the other
export async function handOver(asked = false) {
  const call = now;
  now = null;
  if (!call) return null;
  ring(null);
  call.pc?.close();
  call.mixer?.close();
  sound.srcObject = null;
  Promise.allSettled([calls(asked ? { became: call.id } : { end: ending(call) }), signal(call, 'hangup')]);
  return call;
}
// They're off this call. If we're both moving, that's how it should be: give the
// rest of it a moment
function over() {
  const call = now;
  if (!call?.moving) return close('Call ended.');
  setTimeout(() => { if (now === call) close('Call ended.'); }, 3000);
}

async function connect(call) {
  const servers = await iceServers();
  if (now !== call) return null;
  const pc = call.pc = new RTCPeerConnection({ iceServers: servers });
  call.relayed = servers.length > 0;
  call.voice = pc.addTrack(call.mic.getAudioTracks()[0], call.mic);
  pc.ondatachannel = (e) => hold(call, e.channel);
  pc.ontrack = ({ track }) => {
    if (now !== call) return;
    if (track.kind === 'audio') {
      sound.srcObject = new MediaStream([track]);
      playOn(sound);
      sound.play().catch(() => {});
      return;
    }
    call.picture = new MediaStream([track]);
    // some apps don't say when a picture starts, but it arriving does
    track.onunmute = () => { call.arriving = true; tell(); };
    track.onmute = () => { call.arriving = false; tell(); };
    call.arriving = !track.muted;
    tell();
  };
  pc.onconnectionstatechange = () => {
    if (now !== call) return;
    if (pc.connectionState === 'connected') {
      call.phase = 'live';
      call.since ??= Date.now();
      ring(null);
    } else if (pc.connectionState === 'disconnected') {
      call.phase = 'lost';
    } else if (pc.connectionState === 'failed') {
      hangUp(call.relayed
        ? 'The connection failed.'
        : `Couldn’t connect. ${DOWN}`);
      return;
    }
    tell();
  };
  return pc;
}

const fresh = (call) => ({ muted: false, sharing: null, camera: null, screen: null, theirs: null, theyMuted: false, recording: false, theyRecord: false, arriving: false, said: false, ...call });

export async function dial(who) {
  if (now) throw new Error('You’re already on a call.');
  if (who === ship.name) throw new Error('That’s your own ship.');
  const call = now = fresh({ id: crypto.randomUUID(), ship: who, dir: 'out', phase: 'starting' });
  tell();
  try {
    call.mic = await openMic();
    if (now !== call) return stop(call.mic);
    const pc = await connect(call);
    if (!pc) return;
    call.picker = pc.addTransceiver('video', { direction: 'sendrecv' }).sender;
    await already(call);
    if (now !== call) return;
    hold(call, pc.createDataChannel(LANE));
    await calls({ start: { id: call.id, ship: who } });
    call.told = true;
    if (now !== call) return;
    await signal(call, 'ring');
    if (now !== call) return;
    call.phase = 'ringing';
    ring('out');
    tell();
    const offer = await describe(pc, await pc.createOffer());
    if (now !== call) return;
    await Promise.all([signal(call, 'offer', offer), calls({ offer: { id: call.id, ...offer } })]);
  } catch (e) {
    if (now === call) hangUp(e.message);
  }
}

// one of the incoming calls our agent is holding
export async function answer(held) {
  if (now) await hangUp();
  const call = now = fresh({ id: held.id, ship: held.ship, dir: 'in', phase: 'starting', offer: held.offer ?? kept(held), told: true });
  tell();
  try {
    call.mic = await openMic();
    if (now !== call) return stop(call.mic);
    if (!call.offer) {
      call.phase = 'waiting';
      tell();
      await wait(call, Math.min(held.at, Date.now()));
      if (now !== call) return;
      if (!call.offer) {
        call.phase = 'missing';
        stop(call.mic);
        return tell();
      }
    }
    call.phase = 'connecting';
    tell();
    const pc = await connect(call);
    if (!pc) return;
    await pc.setRemoteDescription(check('offer', call.offer));
    const lane = pc.getTransceivers().find((t) => t.receiver.track.kind === 'video');
    if (lane) {
      lane.direction = 'sendrecv';
      call.picker = lane.sender;
      await already(call);
    } else {
      // their app only does voice
      stop(call.camera);
      stop(call.screen);
      call.camera = call.screen = null;
    }
    if (now !== call) return;
    const desc = await describe(pc, await pc.createAnswer());
    if (now !== call) return;
    // our agent first: Trunk tells every device that this call was taken, and
    // the agent has to know it was taken here
    await calls({ answered: call.id });
    await signal(call, 'accept', desc);
  } catch (e) {
    if (now === call) hangUp(e.message);
  }
}

// Put everything away. The microphone and camera lights go off here.
function close(note = '') {
  const call = now;
  now = null;
  ring(null);
  if (!call) return;
  call.pc?.close();
  stop(call.mic);
  stop(call.camera);
  stop(call.screen);
  call.mixer?.close();
  sound.srcObject = null;
  tell(note && { note, ship: call.ship });
}

const ending = (call) => ({ id: call.id, how: call.dir === 'out' ? 'unanswered' : 'missed' });

export async function hangUp(note) {
  const call = now;
  close(note);
  if (!call?.told) return;
  // our agent first: once Trunk has it, it only knows that some device of ours was done with it
  await Promise.allSettled([calls({ end: ending(call) }), signal(call, 'hangup')]);
}

// the page is going away
window.addEventListener('pagehide', () => {
  const call = now;
  close();
  if (call?.told) {
    ship.last([
      ['calls', 'json', { end: ending(call) }],
      ['trunk', 'trunk-action', { send: { ship: call.ship, sig: { hangup: { id: call.id } } } }],
    ]);
  }
});

// what Trunk says about a call this page is on
export async function hear({ from, sig }) {
  const call = now;
  keep(from, sig);
  if (!call || from !== call.ship) return;
  const { offer, accept, reject, hangup } = sig;
  const its = (x) => x?.id === call.id;
  if (its(offer) && call.dir === 'in' && !call.offer) {
    call.offer = offer;
    call.arrived?.();
  } else if (its(accept) && call.dir === 'out' && call.phase === 'ringing') {
    ring(null);
    call.phase = 'connecting';
    tell();
    try {
      await calls({ answered: call.id });
      await call.pc.setRemoteDescription(check('answer', accept));
    } catch (e) {
      if (now === call) hangUp(e.message);
    }
  } else if (its(reject)) {
    calls({ end: { id: call.id, how: 'declined' } }).catch(() => {});
    close('They declined.');
  } else if (its(hangup)) {
    calls({ end: ending(call) }).catch(() => {});
    over();
  }
}

// our agent holds the offer too, when it came by the other way
export function held(offer) {
  if (now?.dir === 'in' && !now.offer && offer) {
    now.offer = offer;
    now.arrived?.();
  }
}

// our ship says it's over: another of our windows ended it
export const gone = () => over();

// WHAT WE SEND

export function mute(on = !now?.muted) {
  if (!now?.mic) return;
  now.muted = on;
  now.mic.getAudioTracks().forEach((t) => { t.enabled = !on; });
  say(now);
  tell();
}

// the voice, with a shared screen's sound mixed in if it has any
async function mix(call) {
  const old = call.mixer;
  const { track, mixer } = blend(call.mic, call.screen);
  call.mixer = mixer;
  await call.voice?.replaceTrack(track);
  old?.close();
}

async function show(call) {
  const from = call.screen ?? call.camera;
  call.sharing = call.screen ? 'screen' : call.camera ? 'camera' : null;
  const track = from?.getVideoTracks()[0] ?? null;
  if (track) track.contentHint = call.screen ? 'detail' : 'motion';
  await call.picker?.replaceTrack(track);
  say(call);
  tell();
}

// turned on before there was anything to send it on
async function already(call) {
  if (call.screen) await mix(call);
  if (call.screen || call.camera) await show(call);
}

// from the start, so you can be ready before they pick up
export const canPicture = () => !!now && (!!now.picker || ['starting', 'ringing', 'waiting', 'connecting'].includes(now.phase));

// every voice on the call, for a recording
export const voices = () => (now ? [now.mic, now.screen, sound.srcObject] : []);
export function recorded(on) {
  if (!now || now.recording === on) return;
  now.recording = on;
  say(now);
  tell();
}

export async function camera() {
  const call = now;
  if (!canPicture()) return;
  if (call.camera) {
    stop(call.camera);
    call.camera = null;
  } else {
    const stream = await openCamera();
    if (now !== call) return stop(stream);
    call.camera = stream;
  }
  await show(call);
}

export async function screen() {
  const call = now;
  if (!canPicture()) return;
  if (call.screen) {
    stop(call.screen);
    call.screen = null;
  } else {
    const stream = await openScreen();
    if (!stream) return;
    if (now !== call) return stop(stream);
    call.screen = stream;
    // the browser has its own button to stop
    stream.getVideoTracks()[0].onended = () => { if (now === call && call.screen === stream) screen().catch(() => {}); };
  }
  await mix(call);
  await show(call);
}

// a different microphone or camera, chosen during a call
export async function swap(kind, again = false) {
  const call = now;
  if (kind === 'speaker') return playOn(sound);
  if (!call) return;
  if (kind === 'mic' && call.voice) {
    const old = call.mic;
    if (again) stop(old); // the same one: while it's open, browsers won't change how it listens
    const stream = await openMic();
    if (now !== call) return stop(stream);
    call.mic = stream;
    mute(call.muted);
    await mix(call);
    stop(old);
  }
  if (kind === 'camera' && call.camera) {
    // phones only let one be on at a time, so the old one goes first
    const old = call.camera;
    stop(old);
    const stream = await openCamera().catch(async (e) => {
      if (now === call && call.camera === old) { call.camera = null; await show(call); }
      throw e;
    });
    if (now !== call || call.camera !== old) return stop(stream);
    call.camera = stream;
    await show(call);
  }
}

// a phone sleeps pages that aren't on its screen: pick up where we were
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && now && sound.srcObject) sound.play().catch(() => {});
});
