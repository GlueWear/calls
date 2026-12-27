// A GROUP CALL. Everyone sends their sound and picture to a call server, which
// passes them on. It happens on the group's line in Trunk, the one Talon uses, so
// people with Talon and people with Calls are on the same call. The line is on
// the ship that hosts the group: that ship says who may join and gives out the
// tickets. We talk to the call server (Galène) with its own protocol.js, and say
// what's on or off as Talon does.
//
// Only if the group's host can't, having no Trunk or no call server, is the line
// on the ship of whoever starts the call.

import { ship, calls, trunk } from './ship.js';
import { openMic, openCamera, openScreen, blend, stop } from './media.js';
import * as people from './people.js';
import { DOWN } from './server.js';

const ANSWER = 8000; // how long a ship gets to answer us
const STILL = 60000; // see stillHere

let now = null;
let tell = () => {};
export const current = () => now;
export const onChange = (f) => { tell = f; };

// WAITING FOR TRUNK. It answers on /calls, where everything it says arrives

const waiting = new Set();
function hearing(test, action) {
  return new Promise((done) => {
    const over = (said) => { clearTimeout(late); waiting.delete(look); done(said); };
    const look = (msg) => { const said = test(msg); if (said) over(said); };
    const late = setTimeout(over, ANSWER, null);
    waiting.add(look);
    trunk(action).catch(() => over(null));
  });
}
export function hear(msg) {
  [...waiting].forEach((look) => look(msg));
  const access = msg['access-state'];
  if (access && now?.line && isLine(access, now.line)) {
    now.kept = new Set(access.muted ?? []);
    tell();
  }
  // A line made for one call goes when the call's over. Its ship hears when the
  // last one leaves
  const on = msg['on-line'];
  if (on?.from === ship.name && people.isFolk(on.name) && !on.who.length && now?.group.slug !== on.name) shut(on.name).catch(() => {});
}
// Someone may have been added to a call we're on that someone else started
export function whoElse() {
  const g = now?.group;
  if (!g?.folk || g.host === ship.name) return;
  const all = people.listed(people.lines.find((l) => l.host === g.host && l.name === g.slug)?.title);
  if (!all.length || all.join() === g.members.join()) return;
  g.members = all;
  tell();
}
const shut = (name) => trunk({ 'close-room': { name } });
const ours = (call) => call.group.folk && call.group.host === ship.name;

const isLine = (x, line) => x?.from === line.host && x.name === line.name;
// { location, token }, or { why } if it said no, or null if it said nothing
const ask = (line) => hearing(
  ({ ticket, denied }) => (isLine(ticket, line) ? ticket : isLine(denied, line) ? denied : null),
  { 'join-room': { host: line.host, name: line.name } },
);
const openLine = (line, g) => hearing(
  ({ open }) => isLine(open, line),
  { 'configure-room': {
    host: line.host, name: line.name, open: true, listen: false, 'keep-sfu': true, sfu: null,
    title: g.plain ?? g.title, members: [...new Set([...g.members, ship.name, g.host])], admins: g.admins,
  } },
);

// for a call with several people, there's only the one line it can be on
async function ticketAmong(call) {
  const g = call.group;
  const line = { host: g.host, name: g.slug };
  const mine = g.host === ship.name;
  whoElse(); // if anyone was added since we were asked
  let said = await ask(line);
  if (now !== call) throw new Error('It was ended.'); // or its line would be made with nobody to close it
  if (mine && said?.why === 'no such room') {
    call.made = true;
    await openLine(line, g);
    said = await ask(line);
  }
  if (said?.token) return { line, ticket: said };
  if (mine) throw Object.assign(new Error(DOWN), { server: true });
  if (said?.why === 'no such room') throw new Error('That call is over.');
  throw new Error(said ? `${people.nameOf(g.host)}’s ship didn’t let you in.` : `Can’t reach ${people.nameOf(g.host)}’s ship.`);
}

async function ticketFor(call) {
  const g = call.group;
  if (g.folk) return ticketAmong(call);
  const main = { host: g.host, name: g.slug };
  const inFor = g.host === ship.name ? null : people.standIn(g, ship.name);
  // a call already going on in the stand-in's place is where everybody is
  const busy = people.lines.find((l) => l.who.length && people.isFor(l, g));
  const tried = [];
  const get = async (line, make) => {
    if (tried.some((t) => isLine({ from: t.host, name: t.name }, line))) return null;
    tried.push(line);
    let said = await ask(line);
    if (make && said?.why === 'no such room') {
      await openLine(line, g);
      said = await ask(line);
    }
    if (said?.token) return { line, ticket: said };
    line.why = said?.why;
    return null;
  };
  let got = busy ? await get({ host: busy.host, name: busy.name }) : null;
  got ??= g.slug ? await get(main, true) : null;
  if (got) return got;
  if (main.why === 'not a member' || main.why === 'missing join role') throw new Error('The group’s host didn’t let you in. You may need to be let on by an admin.');
  // someone else's stand-in we've been told of, before making our own
  for (const l of people.lines) if (!got && people.isFor(l, g)) got = await get({ host: l.host, name: l.name });
  if (!got && inFor && (await ship.scry('trunk', '/sfu'))?.configured) got = await get(inFor, true);
  if (got) return got;
  throw Object.assign(new Error(DOWN), { server: true });
}

// THE CALL SERVER

let loading = null;
const protocol = () => (loading ??= new Promise((done, fail) => {
  const s = document.createElement('script');
  s.src = '/apps/calls/protocol.js';
  s.onload = done;
  s.onerror = () => { loading = null; fail(new Error('Can’t reach your ship.')); };
  document.head.append(s);
}));

// Where to connect, by Galène's own rule. It says so too, at <location>.status,
// but a page on another address isn't let read that.
function placeOf(location) {
  const at = new URL(location);
  if (window.location.protocol === 'https:' && at.protocol !== 'https:') throw Object.assign(new Error(DOWN), { server: true });
  const [, base, group] = at.pathname.match(/^(.*?)\/group\/(.+?)\/*$/) ?? [];
  if (!group) throw Object.assign(new Error(DOWN), { server: true });
  return { host: at.host, group: decodeURIComponent(group), endpoint: `${at.protocol.replace('http', 'ws')}//${at.host}${base}/ws` };
}

const ships = (call) => [...new Set([...call.people.values()].map((p) => p.ship).filter((w) => w.startsWith('~') && w !== ship.name))];

function someone(call, id) {
  const user = call.conn?.users[id];
  if (!user || id === call.conn.id || user.username === 'listener') return null;
  if (!call.people.has(id)) call.people.set(id, { id, ship: user.username, name: user.data?.name, stream: null, video: false, muted: false });
  const them = call.people.get(id);
  them.canSpeak = !!user.permissions?.includes('present');
  them.runs = !!user.permissions?.includes('op');
  return them;
}

// what others need to show us: to everyone, or to someone who just came
function say(call, to = '') {
  if (!call.conn || call.phase !== 'live') return;
  call.conn.userMessage('talon-video', to, !!(call.screen || call.camera));
  call.conn.userMessage('talon-mute', to, call.muted);
  if (call.recording || !to) call.conn.userMessage('calls-recording', to, call.recording);
}

async function connect(call) {
  const { line, ticket } = await ticketFor(call);
  if (now !== call) return;
  call.line = line;
  call.id = `${line.host}/${line.name}`;
  const { host, group, endpoint } = placeOf(ticket.location);
  await protocol();
  if (now !== call) return;
  const conn = call.conn = new window.ServerConnection();
  const mine = () => now === call && call.conn === conn;
  let met = false; // it has spoken to us
  conn.onconnected = () => {
    met = true;
    conn.join(group, ship.name, { type: 'token', token: ticket.token }, { name: people.nameOf(ship.name) });
  };
  conn.onjoined = (kind, _, can, status, data, error, message) => {
    if (!mine()) return;
    if (kind === 'fail') return end(message || 'The call server said no. The call may be full.');
    if (kind === 'change') return allowed(call, can);
    if (kind !== 'join') return;
    call.tries = 0;
    call.phase = 'live';
    call.since ??= Date.now();
    call.canSpeak = can.includes('present');
    call.runs = can.includes('op');
    call.hushed = call.let = false;
    conn.request({ '': ['audio', 'video'] });
    if (call.canSpeak) publish(call);
    else {
      stop(call.camera);
      stop(call.screen);
      call.camera = call.screen = null;
    }
    call.settle('');
    here(call);
    tell();
  };
  conn.onuser = (id, kind) => {
    if (!mine()) return;
    if (kind === 'delete') call.people.delete(id);
    else if (someone(call, id)) {
      call.met = true;
      if (kind === 'add') say(call, id);
      if (call.people.get(id).ship === call.awaited?.who) call.awaited.done(true);
    }
    tell();
  };
  conn.onusermessage = (from, to, who, time, privileged, kind, error, value) => {
    if (!mine()) return;
    if (kind === 'kicked' && privileged) return end('An admin removed you from the call.');
    const them = someone(call, from);
    if (!them) return;
    if (kind === 'talon-video') them.video = !!value;
    else if (kind === 'talon-mute') them.muted = !!value;
    else if (kind === 'calls-recording') them.recording = !!value;
    else return;
    tell();
  };
  conn.ondownstream = (s) => {
    s.ondowntrack = (track, _, stream) => {
      const them = mine() && someone(call, s.source);
      if (them) { them.stream = s.stream || stream; tell(); }
    };
    s.onclose = () => {
      const them = call.people.get(s.source);
      if (them && them.stream === s.stream) { them.stream = null; tell(); }
    };
  };
  conn.onerror = () => {};
  // cut off: a few tries to get back on, further apart each time
  conn.onclose = () => {
    if (!mine()) return;
    // never got on at all: trying again won't change that
    if (!met && !call.since) return end(DOWN, true);
    again(call);
  };
  conn.connect(endpoint);
}

// An admin changed what we may do, during the call. Being let speak again doesn't
// put us on the air: that's for us to do.
function allowed(call, can) {
  const could = call.canSpeak;
  call.canSpeak = can.includes('present');
  call.runs = can.includes('op');
  if (could && !call.canSpeak) {
    call.hushed = true;
    call.let = false;
    call.up = call.picker = call.voice = null; // the call server closes it
    stop(call.camera);
    stop(call.screen);
    call.mixer?.close();
    call.camera = call.screen = call.mixer = null;
    mute(true);
  } else if (!could && call.canSpeak) {
    call.hushed = false;
    call.let = true;
    mute(true);
    publish(call);
  }
  tell();
}

function again(call) {
  call.up = call.picker = call.voice = null;
  call.people.clear();
  if (call.tries >= 3) return (call.since ? end('You were disconnected.') : end(DOWN, true));
  call.tries++;
  call.phase = call.since ? 'lost' : 'connecting';
  tell();
  setTimeout(() => { if (now === call) connect(call).catch((e) => now === call && (call.tries >= 3 ? end(e.message, e.server) : again(call))); }, 1500 * call.tries);
}

// As Talon does it: one stream, with a voice and a place for a picture. The
// camera and a shared screen take turns there.
function publish(call) {
  const up = call.up = call.conn.newUpStream();
  up.label = 'camera';
  up.setStream(call.mic);
  call.voice = up.pc.addTransceiver(call.mic.getAudioTracks()[0], { direction: 'sendonly', streams: [call.mic] }).sender;
  call.picker = up.pc.addTransceiver('video', { direction: 'sendonly', streams: [call.mic] }).sender;
  if (call.screen) mix(call);
  show(call);
}

// Trunk counts us as on the line for a minute and a half at a time, and tells
// the group when we go. So while we're on a call, and only then, we say once a
// minute that we still are.
function here(call) {
  const { host, name } = call.line;
  const still = () => trunk({ 'enter-room': { host, name } }).catch(() => {});
  call.stillHere = still;
  still();
  clearInterval(call.still);
  call.still = setInterval(still, STILL);
  told(call);
}

// our %calls, and through it everyone who should know
function told(call) {
  const { group: g, line: { host, name } } = call;
  calls({ [call.moving ? 'moved' : 'joined']: { host, name, title: g.raw ?? g.title, who: ships(call), members: g.members } }).catch(() => {});
}

// from: the call with one person this one goes on from. It gives back '' once
// we're on, or else why we aren't
export async function join(group, from = null) {
  if (now) throw new Error('You’re already on a call.');
  let settle;
  const settled = new Promise((done) => { settle = done; });
  const call = now = {
    group, moving: !!from, settle, met: false, made: false, awaited: null, id: group.flag, get title() { return group.title; }, phase: 'starting', people: new Map(), tries: 0, since: null,
    muted: false, recording: false, camera: null, screen: null, mic: null, canSpeak: true, runs: false, kept: new Set(),
  };
  tell();
  try {
    call.mic = from?.mic ?? await openMic();
    if (now !== call) { if (!from) stop(call.mic); return 'It was ended.'; }
    call.phase = 'connecting';
    tell();
    await connect(call);
  } catch (e) {
    if (now === call) end(e.message, e.server);
  }
  return settled;
}

// THE REST OF BECOMING A GROUP CALL (see call.js)

// is this one here yet? false if they can't, or don't come for a while
export function awaited(who) {
  const call = now;
  if (!call) return Promise.resolve(false);
  if (ships(call).includes(who)) return Promise.resolve(true);
  return new Promise((done) => {
    const late = setTimeout(() => call.awaited.done(false), 15000);
    call.awaited = { who, done: (yes) => { clearTimeout(late); call.awaited = null; done(yes); } };
  });
}
export const cant = () => now?.awaited?.done(false);

// everyone's over: what we were sending goes on here
export async function arrive({ mic, camera: pictures, screen: shared, muted }) {
  const call = now;
  if (!call) { [mic, pictures, shared].forEach(stop); return; }
  call.moving = false;
  Object.assign(call, { mic, camera: pictures, screen: shared });
  if (shared) onceStopped(call, shared);
  mute(muted);
  await mix(call);
  await show(call);
}

// ask more people onto a call we started, or the same ones again
export async function add(who) {
  const call = now;
  if (!call || !ours(call)) return;
  const g = call.group;
  const all = [...new Set([...g.members, ...who])];
  if (all.length > g.members.length) {
    const had = g.members;
    g.members = all;
    if (!await openLine(call.line, g)) { g.members = had; throw new Error('Trunk didn’t add them. Try again.'); }
  }
  if (now !== call) return;
  await calls({ invite: { name: call.line.name, title: g.raw, who } });
  tell();
}

// what our ship and the host's hear when we go. If nobody's left, the group does
function goodbye(call) {
  // the line was made for this call
  const last = ours(call) && (call.since ? call.phase === 'live' && !ships(call).length : call.made) ? [['trunk', 'trunk-action', { 'close-room': { name: call.group.slug } }]] : [];
  if (!call.line || !call.since) return last;
  const { host, name } = call.line;
  return [
    // our agent first: what Trunk then says about who's left is newer than what we know
    ['calls', 'json', { left: { host, name, who: ships(call), members: call.group.members } }],
    ['trunk', 'trunk-action', { 'leave-room': { host, name } }],
    ...last,
  ];
}

// server: what's missing is a call server
function close(note = '', server = false) {
  const call = now;
  now = null;
  if (!call) return [];
  const bye = goodbye(call);
  call.awaited?.done(false);
  call.settle(note || 'It was ended.');
  clearInterval(call.still);
  if (call.conn) {
    call.conn.onclose = call.conn.onuser = call.conn.onjoined = null;
    try { call.conn.close(); } catch {}
    call.conn.send = () => {}; // what was still being set up has nobody to tell
  }
  if (!call.moving) stop(call.mic); // else it's still on the other call
  stop(call.camera);
  stop(call.screen);
  call.mixer?.close();
  tell(note && !call.moving && { note, group: call.group, never: !call.since, server });
  return bye;
}

function end(note, server) {
  return Promise.allSettled(close(note, server).map(([app, mark, json]) => ship.poke(app, mark, json)));
}
export const leave = () => end('');

window.addEventListener('pagehide', () => {
  const bye = close();
  if (bye.length) ship.last(bye);
});

// WHAT WE SEND

export function mute(on = !now?.muted) {
  if (!now?.mic) return;
  if (!on && !now.canSpeak) return;
  now.muted = on;
  if (!on) now.let = false;
  now.mic.getAudioTracks().forEach((t) => { t.enabled = !on; });
  say(now);
  tell();
}

async function mix(call) {
  const old = call.mixer;
  const { track, mixer } = blend(call.mic, call.screen);
  call.mixer = mixer;
  await call.voice?.replaceTrack(track);
  old?.close();
}

async function show(call) {
  const track = (call.screen ?? call.camera)?.getVideoTracks()[0] ?? null;
  if (track) track.contentHint = call.screen ? 'detail' : 'motion';
  await call.picker?.replaceTrack(track);
  if (now !== call) return;
  say(call);
  tell();
}

// from the start, so you can be ready before you're on
export const canPicture = () => !!now?.canSpeak;

// every voice on the call, for a recording
export const voices = () => (now ? [now.mic, now.screen, ...[...now.people.values()].map((p) => p.stream)] : []);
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

// the browser has its own button to stop
function onceStopped(call, stream) {
  stream.getVideoTracks()[0].onended = () => { if (now === call && call.screen === stream) screen().catch(() => {}); };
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
    onceStopped(call, stream);
  }
  await mix(call);
  await show(call);
}

export async function swap(kind, again = false) {
  const call = now;
  if (!call || kind === 'speaker') return;
  if (kind === 'mic' && call.mic) {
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

// a phone sleeps pages that aren't on its screen. Say we're here as soon as it's back
document.addEventListener('visibilitychange', () => { if (!document.hidden && now?.phase === 'live') now.stillHere?.(); });

// WHAT AN ADMIN CAN DO. The call server does it at once to whoever is on the call.
// Trunk, on the line's ship, remembers who is muted, so that leaving and coming
// back doesn't undo it.

const theirs = (call, p) => (p.ship.startsWith('~') ? [...call.people.values()].filter((q) => q.ship === p.ship) : [p]);

// p: someone on the call, or just { ship } if they've left
export async function quiet(p, on) {
  const call = now;
  if (!call?.runs) return;
  for (const { id } of theirs(call, p)) if (id) call.conn.userAction(on ? 'unpresent' : 'present', id);
  if (!p.ship.startsWith('~')) return;
  const { host, name } = call.line;
  await trunk({ 'moderate-member': { host, name, who: p.ship, mute: on } });
}

// everyone who's here now, but for admins. Trunk isn't told: this is for a noisy
// moment, not something to find still on at the next call
export const others = (call) => [...call.people.values()].filter((p) => !p.runs);
export function quietAll(on) {
  if (!now?.runs) return;
  for (const p of others(now)) {
    if (on ? p.canSpeak : !p.canSpeak && !now.kept.has(p.ship)) now.conn.userAction(on ? 'unpresent' : 'present', p.id);
  }
}

export function remove(p) {
  if (!now?.runs) return;
  for (const { id } of theirs(now, p)) now.conn.userAction('kick', id, 'An admin removed you from the call.');
}

// for this call. Admins for good are the group's admins, in Tlon
export function admin(p, on) {
  if (!now?.runs) return;
  for (const { id } of theirs(now, p)) now.conn.userAction(on ? 'op' : 'unop', id);
}

// who's kept muted, on the call or not. It answers on /calls
export function askKept() {
  if (!now?.runs || !now.line) return;
  const { host, name } = now.line;
  trunk({ 'get-room-access': { host, name } }).catch(() => {});
}

