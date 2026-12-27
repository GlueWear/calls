// THE CARD, on Starscape's desktop. A box to find someone or dial any ship, group
// calls going on, and who you spoke with last. While it rings: answer or decline.
// On a call: how long, mute, and hang up.

import { ship, decline, hush, end, pass } from './ship.js';
import { make, icon, steady } from './dom.js';
import { toShip } from './names.js';
import * as people from './people.js';
import { want, askMute, askLeave, onTell } from './between.js';

const { nameOf, face, groupFace } = people;
let live = [];
let recents = [];
let missed = 0;
let voicemail = 0; // not heard yet
let here = null; // the call this browser is on: { id, muted }
let ready = false;
let ticking = 0;

const press = (name, pic, kind, onclick, off = false) => make('button', { className: `control ${kind}`, title: name, 'aria-label': name, onclick }, icon(pic, off));

// ON A CALL, or it's ringing. c.line is set for a group's
function going(c) {
  const ringing = c.line ? c.ring : c.dir === 'in' && !c.up;
  const status = make('small', { className: 'status' }, ringing ? `is calling${c.line ? ' you and others' : ''}` : 'Calling…');
  const mine = here?.id === c.id;
  const muted = mine && here.muted;
  // the clock, while there's a call to time
  const tick = () => {
    const s = Math.max(0, Math.floor((Date.now() - c.up) / 1000));
    const two = (n) => String(n).padStart(2, '0');
    status.textContent = s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
    ticking = setTimeout(tick, 1000 - ((Date.now() - c.up) % 1000));
  };
  if (c.up) tick();
  const g = c.line && people.groupOf(c.line);
  return make('div', { className: 'going' },
    make('div', { className: 'who' }, g && !ringing ? groupFace(g) : face(c.ship), make('div', { className: 'words' }, make('b', {}, g && !ringing ? g.title : nameOf(c.ship)), status)),
    make('div', { className: 'controls' }, ringing
      ? [press('Decline', 'down', 'stop', () => (g ? hush(c.line) : decline(c))), press('Answer', 'phone', 'go', () => want(g ? named(g) : { answer: c.id }))]
      : [c.up && mine && press(muted ? 'Unmute' : 'Mute', 'mic', muted ? '' : 'on', () => askMute(c.id, !muted), muted),
        g ? press('Leave', 'down', 'stop', () => askLeave(c.id)) : press('Hang up', 'down', 'stop', () => end(c).catch(() => {}))]));
}

// NOTHING GOING ON. The box stays the same one, so typing isn't lost when the
// rest is drawn again.
const box = make('input', {
  type: 'text', placeholder: 'Search or dial', 'aria-label': 'Search your contacts, or dial a ship', autocomplete: 'off', autocapitalize: 'off', spellcheck: false,
  oninput: () => list(),
  onkeydown: (e) => {
    if (e.key === 'Enter') found()[0]?.go();
    if (e.key === 'Escape') { box.value = ''; list(); }
  },
});
const count = make('button', { className: 'missed', onclick: () => want({ recents: true }) });
const rows = make('div', { className: 'people' });
const home = make('div', { className: 'home' }, make('div', { className: 'top' }, box, count,
  make('button', { className: 'plain find', title: 'Search or dial', 'aria-label': 'Search or dial', onclick: () => want({ dial: true }) }, icon('phone'))), rows);

const person = (who) => ({ key: who, name: nameOf(who), ...(people.blocked.has(who) ? { small: 'Blocked', says: `${nameOf(who)} is blocked` } : { says: `Call ${nameOf(who)}` }), face: () => face(who), go: () => dial({ call: who }) });
const messages = () => ({
  key: 'voicemail', name: 'Voicemail', small: `${voicemail} new`, says: `${voicemail} new voicemail${voicemail === 1 ? '' : 's'}. Open Voicemail`,
  pic: 'more', face: () => make('span', { className: 'face new' }, icon('tape')), go: () => want({ voicemail: true }),
});
const named = (g) => ({ group: { host: g.host, name: g.slug, title: g.raw ?? g.title } });
const party = (g) => {
  const on = people.callIn(g);
  // the same people twice are one
  return { key: g.folk ? [...g.members].sort().join() : g.flag, name: g.title, on: on?.who.length, says: on ? `Join the call ${people.place(g)}` : `Call ${g.title}`, face: () => groupFace(g), go: () => dial(named(g)) };
};
function dial(what) {
  box.value = '';
  box.blur();
  list();
  want(what);
}

// what to list: what matches, or else calls to join and then the latest. With no
// calls yet, who there is to call
function found() {
  const t = box.value.trim();
  if (!t) {
    const all = [...(voicemail ? [messages()] : []), ...people.lines.filter((l) => l.who.length).map((l) => party(people.groupOf(l))),
      ...recents.map((r) => (r.group ? party(people.groupOf(r.group)) : person(r.ship)))];
    if (ready && !recents.length) all.push(...people.contacts.filter((who) => !people.blocked.has(who)).map(person), ...people.groups.map(party));
    return all.filter((one, i) => all.findIndex((other) => other.key === one.key) === i);
  }
  const exact = toShip(t);
  const who = people.everyone().filter((w) => people.matches(w, t) && w !== exact);
  return [...(exact && exact !== ship.name ? [person(exact)] : []), ...who.map(person),
    ...people.groups.filter((g) => g.title.toLowerCase().includes(t.toLowerCase())).map(party)];
}

function list() {
  // as many as fit whole. A narrow or a short card has only faces
  const slim = innerWidth < 120;
  const low = innerHeight < 120;
  const bare = slim || low;
  count.hidden = !missed;
  count.textContent = missed;
  count.title = `${missed} missed`;
  count.setAttribute('aria-label', `${missed} missed. Open Recents`);
  const all = found();
  const room = low ? Math.floor((innerWidth - 150 - (missed ? 34 : 0)) / 48) : Math.floor((innerHeight - 16 - 42) / 46);
  rows.replaceChildren(...all.slice(0, Math.max(1, room)).map((one) => make('button', { className: one.on ? 'on' : '', title: one.says, 'aria-label': one.says, onclick: one.go },
    one.face(), !bare && make('span', { className: 'words' }, make('b', {}, one.name), one.on ? make('small', {}, `${one.on} on a call`) : one.small && make('small', {}, one.small)), !bare && one.pic && icon(one.pic))));
  if (!all.length && ready && !bare) {
    rows.append(make('p', {}, box.value.trim() ? 'No one by that name. To dial a ship, type its whole name.' : 'Type a name, or a ship like ~sampel-palnet.'));
  }
}

const draw = steady(() => {
  clearTimeout(ticking);
  const rung = live.find((one) => one.dir === 'in' && !one.up)
    ?? people.lines.filter((l) => l.ring && l.who.length && people.isFolk(l.name)).map((l) => ({ id: `${l.host}/${l.name}`, ship: l.host, line: l, ring: true }))[0];
  const rooms = people.lines.filter((l) => l.up).map((l) => ({ id: `${l.host}/${l.name}`, up: l.up, line: l }));
  const c = rung ?? [...live, ...rooms].find((one) => one.id === here?.id) ?? live[0];
  document.body.className = `card ${innerWidth < 120 ? 'slim' : ''} ${innerHeight < 120 ? 'low' : ''}`;
  if (c) return document.body.replaceChildren(going(c));
  list();
  if (home.parentNode !== document.body) document.body.replaceChildren(home);
});

window.addEventListener('resize', draw);
draw();
await ship.start();
onTell((on) => { here = on; draw(); });
await ship.watch('calls', '/ui', (msg) => {
  if (msg.live) live = msg.live;
  if (msg.lines) people.lines.splice(0, Infinity, ...msg.lines);
  if (msg.voicemail) voicemail = msg.voicemail.filter((v) => !v.heard).length;
  if (msg.recents) {
    recents = msg.recents.sort((a, b) => b.at - a.at);
    missed = msg.missed;
    ready = true;
  }
  draw();
});
people.load().then(() => { draw(); people.follow(draw); });
// while the card is here, calls from people who don't have Calls show too
ship.watch('trunk', '/calls', (msg) => { if (msg.policy) { people.block(msg.policy); draw(); } pass(msg); }, () => {}).catch(() => {});
