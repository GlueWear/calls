// CALLS: contacts, recents, voicemail, settings, and the call you're on.

import { ship, calls, trunk, decline, hush, end, pass } from './ship.js';
import * as card from './between.js';
import { make, icon, steady, pressing, linked } from './dom.js';
import { toShip } from './names.js';
import * as people from './people.js';
import * as server from './server.js';
import * as media from './media.js';
import { canBlur } from './blur.js';
import * as call from './call.js';
import * as group from './group.js';
import { room, called } from './room.js';
import { picker } from './pick.js';
import { corner } from './resize.js';
import { zoom } from './zoom.js';
import { awake } from './awake.js';
import * as voice from './voice.js';
import * as tape from './record.js';
import * as photo from './photo.js';
import * as tlon from './tlon.js';

const $ = (id) => document.getElementById(id);
const { nameOf, face, groupFace, blocked } = people;

let live = []; // every call our ship is on, in any window
let recents = [];
let missed = 0; // since you last looked at them
let tab = 'contacts';
let find = ''; // what's typed in the search box, on whichever tab
let shown = []; // the pages open over the list, the last on top: { who }, { group, title } or { naming, node }
let reach = 0; // how far down the list was
let picking = null; // choosing who to call, for a call with several people
let voicemail = []; // for us: { id, ship, at, ms, heard }
let sent = []; // from us: { id, ship, at, ms, got }
let note = null; // { text, ship?, bad? }
let failed = null; // a group call that never got going: { group, text, server }
let trunkIs = 'here'; // 'here', 'missing' or 'coming'
let serverIs = { state: 'checking' };
let hears = null; // whether Trunk tells our agent of calls: true, false, or null if it hasn't said
let wire = 0; // how new Trunk is
let cutOff = false;
let ready = false;

// the call this page is on, with one person or a group
const cur = () => call.current() ?? group.current();
const kind = () => (group.current() && !call.current() ? group : call); // on both, it's moving to the group

const start = (who) => {
  note = failed = null;
  voice.cancel();
  if (cur()) return say('You’re already on a call.', { bad: true });
  if (blocked.has(who)) return blockedOne(who);
  if (find) look('');
  call.dial(who).catch((e) => say(e.message, { bad: true }));
};
const join = async (g) => {
  note = failed = null;
  voice.cancel();
  if (group.current()?.group.flag === g.flag) return;
  // one that's over isn't gone back to: the same people are called again
  if (g.folk && !people.callIn(g)) g = people.fresh(g.members.filter((who) => !blocked.has(who)));
  if (g.folk && !g.members.length) return say('There’s nobody else to call.', { bad: true });
  if (group.current()) await group.leave();
  if (find) look('');
  if (call.current()) await call.hangUp();
  group.join(g).catch((e) => say(e.message, { bad: true }));
};
// one person is an ordinary call
const callThese = (who) => {
  picking = null;
  draw();
  return who.length === 1 ? start(who[0]) : join(people.fresh(who));
};
const answer = async (c) => {
  note = failed = null;
  voice.cancel();
  if (group.current()) await group.leave();
  call.answer(c);
};
// instead of waiting for them to pick up
const leave = async (who) => {
  note = failed = null;
  if (call.current()) await call.hangUp();
  bars();
  tried(voice.record(who));
};
const naming = () => shown.at(-1)?.naming; // giving someone a nickname or a photo
const on2 = (n) => (n === 1 ? '1 person is on it' : `${n} people are on it`);
const say = (text, more = {}) => { note = { text, ...more }; bars(); };
const tried = (promise) => promise.catch((e) => say(e.message, { bad: true }));

// CALLS GOING ON that this page isn't on: people calling us, group calls anyone's
// on, and our own in another window. They're on the Active tab.

const over = new Set(); // ours that this page has just ended, till the ship says so too
function goings() {
  const mine = [call.current()?.id, group.current()?.id].filter(Boolean);
  mine.forEach((one) => over.add(one));
  const id = (l) => `${l.host}/${l.name}`;
  for (const one of over) if (!live.some((c) => c.id === one) && !people.lines.some((l) => id(l) === one && l.up)) over.delete(one);
  const theirs = live.filter((c) => !mine.includes(c.id) && !over.has(c.id));
  const rooms = people.lines.filter((l) => l.who.length && !mine.includes(id(l)) && !(l.up && over.has(id(l))));
  // asked onto a call with several people: it rings as one with one person does
  const asks = (l) => l.ring && people.isFolk(l.name);
  return {
    ringing: [...theirs.filter((c) => c.dir === 'in' && !c.up), ...rooms.filter(asks).map((l) => ({ id: id(l), ship: l.host, line: l }))],
    rooms: rooms.filter((l) => !asks(l)),
    elsewhere: theirs.filter((c) => c.up || c.dir === 'out'),
  };
}

const bar = (kind, lead, title, text, ...buttons) => make('div', { className: `bar ${kind}`, role: kind === 'ringing' ? 'alert' : 'status' },
  lead, make('div', { className: 'words' }, make('b', {}, title), text && make('small', {}, text)), make('div', { className: 'does' }, buttons));
const push = (text, onclick, kind = '') => make('button', { className: `push ${kind}`, onclick }, text);
const ringingBar = (c) => {
  const g = c.line && people.groupOf(c.line);
  const rest = g ? g.members.filter((who) => who !== c.ship).map(nameOf) : [];
  return bar('ringing', face(c.ship), nameOf(c.ship), rest.length ? `is calling you and ${rest.join(', ')}` : 'is calling',
    push('Decline', () => (g ? tried(hush(c.line)) : decline(c)), 'stop'),
    push(cur() ? 'End and answer' : 'Answer', () => (g ? join(g) : answer(c)), 'go'));
};

function activeView() {
  const { ringing, rooms, elsewhere } = goings();
  if (!ringing.length && !rooms.length && !elsewhere.length) return [empty('No active calls', 'When someone calls you, or a group is on a call, it shows here.')];
  return [make('div', { className: 'list active' },
    ...ringing.map(ringingBar),
    ...rooms.map((l) => { const g = people.groupOf(l); return bar('', groupFace(g), `Call ${people.place(g)}`, l.up ? 'You’re on it in another window' : on2(l.who.length),
      push(l.up ? 'Join here' : 'Join', () => join(g), 'go')); }),
    ...elsewhere.map((c) => bar('', face(c.ship), nameOf(c.ship), 'On a call in another window',
      push('End', () => tried(end(c))))))];
}

// A call that starts brings up its tab, and when it's over the one you were on is
// back. Not while you're typing: the number on the tab says so then.
let known = null; // null until the ship has said
let told = false;
let from = null; // the tab to go back to
function active() {
  const { ringing, rooms, elsewhere } = goings();
  const all = [...ringing.map((c) => c.id), ...rooms.map((l) => `${l.host}/${l.name}`), ...elsewhere.map((c) => c.id)];
  $('tab-active').replaceChildren('Active', ...(all.length ? [make('i', { className: 'count' }, String(all.length))] : []));
  $('tab-active').setAttribute('aria-label', all.length ? `Active, ${all.length} going on` : 'Active');
  // opened from a notification about voicemail, that's what they came for
  const isNew = all.some((id) => !known?.has(id)) && (known || tab !== 'voicemail');
  if (told) known = new Set(all);
  if (isNew && tab !== 'active' && !find.trim() && !picking && !naming()) { const was = tab; go('active'); from = was; } else if (!all.length && tab === 'active' && from) go(from);
  else if (tab === 'active' && !find.trim()) draw();
}

// Trunk tells our agent of calls only once the owner has switched that on. They can
// here: their press goes to Trunk as one on its own page would. We never do it for
// them. If Trunk won't have it from here, we send them there
const LATER = 'calls.hears.later'; // they've been told, and put it away. It's in Settings too
const TURN_ON = 'In Trunk, under “Apps that hear calls”, switch on calls.';
let refused = false;
let slowly = 0;
let turning = ''; // 'pressed', then 'slow' if it takes long enough to be worth a sign
function turned(to) {
  if (to === turning) return;
  turning = to;
  bars();
  if (tab === 'settings') redraw();
}
async function turnOn() {
  turned('pressed');
  clearTimeout(slowly);
  slowly = setTimeout(() => turning && turned('slow'), 500);
  // once it's on, our agent says so, and that's when it's done
  await trunk({ 'app-events': { agent: 'calls', allow: true } }).catch((e) => { refused = e.refused; turned(''); });
}
const turnOnButton = (kind = '') => make('button', { className: `push ${kind}`, onclick: turnOn, disabled: !!turning },
  ...(turning === 'slow' ? [make('i', { className: 'busy', 'aria-hidden': 'true' }), 'Turning on'] : ['Turn on']));
const openTrunk = (className = '') => make('a', { className, href: '/apps/trunk', target: '_blank' }, 'Open Trunk');

// BARS across the top: anything you should know. Someone calling is there only while
// you can't see the tabs, being on another call
const bars = steady(() => {
  const { ringing } = goings();
  // calling several people, it rings until the first of them comes
  const c = group.current();
  const calling = c?.group.folk && c.group.host === ship.name && c.phase === 'live' && !c.met;
  if (!call.current()) media.ring(calling ? 'out' : ringing.length && !cur() ? 'in' : null);
  document.title = ringing.length ? `${nameOf(ringing[0].ship)} is calling` : cur() ? `Call ${cur().ship ? `with ${nameOf(cur().ship)}` : people.place(cur().group)}` : 'Calls';
  active();
  $('bars').replaceChildren(...[
    ...(cur() || voice.current() || failed || naming() ? ringing.map(ringingBar) : []),
    cutOff && bar('bad', null, 'Can’t reach your ship', 'Calls will be back when it is.'),
    trunkIs === 'missing' && bar('', null, 'Calls needs Trunk', 'It connects calls between ships.', push('Install', install, 'strong')),
    trunkIs === 'coming' && bar('', null, 'Installing Trunk…', 'This can take a minute.'),
    hears === false && !cur() && !ringing.length && !localStorage.getItem(LATER) && bar('', null, 'Hear calls while Calls is closed', refused ? TURN_ON : 'Lets Trunk tell Calls when someone is calling you.', refused ? openTrunk('push strong') : turnOnButton('strong'),
      make('button', { className: 'plain', title: 'Dismiss', 'aria-label': 'Dismiss', onclick: () => { localStorage.setItem(LATER, '1'); bars(); } }, icon('gone'))),
    note && bar(note.bad ? 'bad' : '', note.group ? groupFace(note.group) : note.ship ? face(note.ship) : null, note.group?.title ?? (note.ship ? nameOf(note.ship) : note.text), note.ship || note.group ? note.text : '',
      note.ship && note.text === 'They declined.' && push('Leave a voicemail', () => leave(note.ship)),
      note.ship && push('Call again', () => start(note.ship)),
      note.group && push('Try again', () => join(note.group)),
      make('button', { className: 'plain', title: 'Dismiss', 'aria-label': 'Dismiss', onclick: () => { note = null; bars(); } }, icon('gone'))),
  ].filter(Boolean));
});

// THE LISTS

const row = (lead, title, text, does, onclick, ...more) => make('div', { className: 'row' },
  make('button', { className: 'open', onclick, title: does }, lead,
    make('span', { className: 'words' }, make('b', {}, title), text && make('small', {}, ...[text].flat()))),
  more);

// HOW YOU STAND with someone in %pals, as an arrow by their name wherever it's listed
const BOND = { to: 'You added them', from: 'They added you', both: 'You’re pals' };
const arrow = (who) => { const how = people.bond(who); return how && make('span', { className: `bond ${how}`, role: 'img', title: BOND[how], 'aria-label': BOND[how] }, icon(how)); };
const named = (who) => { const its = arrow(who); return its ? make('span', { className: 'named' }, make('span', {}, nameOf(who)), its) : nameOf(who); };

// Pressing a row calls. What's behind them is on a page of its own, from the button
// at the end: someone's profile, or who's in a group
const infoButton = (page, name) => make('button', { className: 'plain info', title: `Info about ${name}`, 'aria-label': `Info about ${name}`, onclick: () => turnTo(page) }, icon('info'));
const aboutPerson = (who) => infoButton({ who }, nameOf(who));
const aboutGroup = (g) => infoButton({ group: g, title: g.title }, g.title);
const callName = (g) => (people.callIn(g) ? `Join the call ${people.place(g)}` : `Call ${g.title}`);
const others = (n) => (n === 1 ? '1 other person' : `${n} other people`);
const groupRow = (g) => {
  const on = people.callIn(g);
  return row(groupFace(g), g.title, on ? `On a call: ${on2(on.who.length)}` : others(g.members.length), callName(g), () => join(g), aboutGroup(g));
};
const groupsBy = (t) => people.groups.filter((g) => g.title.toLowerCase().includes(t.toLowerCase()));
const person = (who, text = '') => row(face(who), named(who), [nameOf(who) !== who && who, blocked.has(who) && 'Blocked', text].filter(Boolean).join(' · '), blocked.has(who) ? `${nameOf(who)} is blocked` : `Call ${nameOf(who)}`, () => start(who), aboutPerson(who));
const empty = (title, text) => make('div', { className: 'empty' }, make('b', {}, title), make('p', {}, text));

// what's typed: a ship by its whole name first, then everyone and every group like it
function matches() {
  const exact = toShip(find);
  const who = people.everyone().filter((w) => w !== exact && people.matches(w, find)).slice(0, 200);
  return { who: exact && exact !== ship.name ? [exact, ...who] : who, groups: groupsBy(find.trim()) };
}

function resultsView() {
  const { who, groups } = matches();
  if (!who.length && !groups.length) return ready ? [empty('No one by that name', 'To call any ship, type its whole name, like ~sampel-palnet.')] : [];
  return [make('div', { className: 'list' }, [
    who.length && make('h2', {}, 'People'), ...who.map((one) => person(one)),
    groups.length && make('h2', {}, 'Groups'), ...groups.map(groupRow),
  ].filter(Boolean))];
}

// What's open in Tlon is first, as that's likely who you're here to call
let chat = tlon.chat();
const sought = new Set(); // groups we didn't know, that we've looked for
function inTlon() {
  if (!chat) return null;
  if (chat.ship) return chat.ship === ship.name ? null : { who: chat.ship };
  if (chat.club) {
    const all = people.clubs.get(chat.club) ?? [];
    return all.length > 1 ? { g: people.fresh(all) } : all.length === 1 ? { who: all[0] } : null;
  }
  const g = people.groups.find((one) => one.flag === chat.group);
  if (!g && ready && !sought.has(chat.group)) { // joined since we started
    sought.add(chat.group);
    people.load().then(redraw);
  }
  return g ? { g } : null;
}
function lookAtTlon() {
  const was = JSON.stringify(chat);
  chat = tlon.chat();
  if (was !== JSON.stringify(chat) && tab === 'contacts' && !shown.length) redraw();
}
// Opened again, by its icon: to Contacts, with that chat on top. Not if there's
// something else to see, or it was a press on something here that brought it up
let meant = -Infinity; // when we were last asked for something in particular
function front() {
  lookAtTlon();
  const { ringing, rooms, elsewhere } = goings();
  if (!chat || pressing() || performance.now() - meant < 1000 || cur() || voice.current() || picking || naming() || find.trim() || ringing.length + rooms.length + elsewhere.length) return;
  go('contacts');
}

// ABOUT someone or a group: who they are, and a button to call them
function turnTo(page) {
  if (!shown.length) reach = $('view').scrollTop;
  shown.push(page);
  draw();
  $('view').scrollTop = 0;
  if (page.who) people.look(page.who).then(redraw);
}
// BLOCKING is Trunk's, so it holds for every app that calls through it. They
// aren't told: to them it's as if you don't pick up
const setBlocked = (who, yes) => tried(trunk({ [yes ? 'block' : 'unblock']: who }));
function askBlock(who) {
  sure(`Are you sure you want to block ${nameOf(who)}?`, 'Block', () => {
    // on a call with them in another window: we'd not hear them hang up
    for (const c of live) if (c.ship === who && (c.up || c.dir === 'out')) tried(end(c));
    setBlocked(who, true);
  });
}
function sure(asked, yes, then, more = '') {
  const box = make('dialog', { className: 'sure', 'aria-labelledby': 'sure', onclose: () => box.remove() },
    make('p', { id: 'sure' }, asked), more && make('p', { className: 'more' }, more),
    make('div', { className: 'does' }, yes ? [push('Cancel', () => box.close()), push(yes, () => { box.close(); then(); }, 'stop')] : push('Close', () => box.close())));
  document.body.append(box);
  box.showModal();
}

// YOUR CONTACTS, in Tlon, and YOUR PALS, in %pals. One thing at a time
let changing = false;
const change = async (does) => {
  if (changing) return;
  changing = true;
  await tried(does());
  changing = false;
  redraw();
};
function dropContact(who) {
  const { name, picture } = people.gave(who);
  const go = () => change(() => people.letGo(who));
  if (!name && !picture) return go();
  const what = name && picture ? 'nickname and photo' : name ? 'nickname' : 'photo';
  sure(`Remove ${nameOf(who)} from your contacts?`, 'Remove', go, `The ${what} you gave them will go too.`);
}
const palled = (who) => change(async () => {
  if (!people.isPal(who)) return people.setPal(who, true);
  const lists = await people.palLists(who);
  if (people.bond(who) !== 'both' && !lists.length) return people.setPal(who, false);
  sure(`Remove ${nameOf(who)} as a pal?`, 'Remove', () => change(() => people.setPal(who, false)), lists.length ? 'They’ll come off your lists in Pals too.' : '');
});

// A NICKNAME AND A PHOTO for someone. Only you see them, here and in Tlon. It's one
// page that's kept as it is while you type, whatever news comes
function nameThem(who) {
  const had = people.gave(who);
  let file = null; // one you've just chosen
  let picture = had.picture;
  let local = '';
  let busy = false;
  const can = photo.canKeep(); // asked now, so the button knows at once
  const clear = () => { URL.revokeObjectURL(local); local = ''; };
  const box = make('input', {
    type: 'text', id: 'nickname', maxLength: 30, value: had.name, placeholder: people.about(who).name || who, autocomplete: 'off', spellcheck: false,
    oninput: () => look(), onkeydown: (e) => { if (e.key === 'Enter' && !save.disabled) save.click(); },
  });
  const pick = make('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => {
    if (!pick.files[0]) return;
    clear();
    [file] = pick.files;
    local = URL.createObjectURL(file);
    pick.value = '';
    look();
  } });
  const seen = make('div', { className: 'seen' });
  const said = make('p', { className: 'alert', role: 'alert' });
  const choose = push('Choose a photo', async () => {
    if (await can) pick.click();
    else sure('Photos need storage', '', null, 'To add a photo, set up S3 storage on your ship.');
  });
  const drop = push('Remove photo', () => { clear(); file = null; picture = ''; look(); });
  const back = () => { clear(); if (shown.at(-1) === page) turnBack(); };
  const cancel = push('Cancel', back);
  const save = push('Save', async () => {
    busy = true;
    said.textContent = '';
    look();
    try {
      const as = {};
      if (file) as.picture = await photo.keep(file);
      else if (picture !== had.picture) as.picture = picture;
      if (box.value.trim() !== had.name) as.name = box.value.trim();
      await people.keepAs(who, as);
      back();
      redraw();
    } catch (e) {
      busy = false;
      said.textContent = e.message;
      look();
    }
  }, 'go');
  function look() {
    const name = box.value.trim();
    const long = new TextEncoder().encode(name).length > 64; // Tlon's limit
    if (long) said.textContent = 'That nickname is too long.';
    else if (!busy && said.textContent.startsWith('That nickname')) said.textContent = '';
    seen.replaceChildren(face(who, 'huge', local || picture || people.about(who).picture || ''));
    drop.hidden = !file && !picture;
    for (const one of [box, choose, drop]) one.disabled = busy;
    save.disabled = busy || long || (!file && picture === had.picture && name === had.name);
    save.textContent = busy ? 'Saving…' : 'Save';
  }
  look();
  const node = make('div', { className: 'list about' }, make('button', { className: 'back', onclick: back }, icon('more'), nameOf(who)),
    make('div', { className: 'who naming' }, seen, make('div', { className: 'does' }, choose, drop, pick),
      make('label', { htmlFor: 'nickname' }, make('span', {}, 'Nickname'), box),
      make('p', {}, `Only you see these, here and in Tlon.${people.book.has(who) ? '' : ' Saving adds them to your contacts.'}`), said,
      make('div', { className: 'does' }, cancel, save)));
  const page = { naming: true, who, node };
  shown.push(page);
  draw();
  $('view').scrollTop = 0;
  if (!media.touch) box.focus();
}
// they can't be called: Trunk wouldn't let their answer through. So this says why
function blockedOne(who) {
  bars();
  drawCall();
  picking = null;
  if (shown.at(-1)?.who === who) return draw();
  turnTo({ who });
}
const byBlocked = () => [...blocked].sort(people.byName);
const blockedRow = () => row(make('span', { className: 'face' }, icon('block')), 'Blocked', blocked.size === 1 ? '1 person' : `${blocked.size} people`, 'People you blocked', () => turnTo({ blocked: true, title: 'Blocked' }), icon('more'));
function blockedView(back) {
  return [make('div', { className: 'list about' }, back, make('h2', {}, 'Blocked'), byBlocked().map((who) => row(face(who), nameOf(who), nameOf(who) !== who && who, `Info about ${nameOf(who)}`, () => turnTo({ who }),
    make('button', { className: 'push', 'aria-label': `Unblock ${nameOf(who)}`, onclick: () => setBlocked(who, false) }, 'Unblock')))), ...(blocked.size ? [] : [empty('Nobody is blocked', 'You can block someone from their info.')])];
}
function turnBack() {
  shown.pop();
  draw();
  $('view').scrollTop = shown.length ? 0 : reach;
}
function aboutView() {
  const page = shown.at(-1);
  if (page.naming) return [page.node];
  const before = shown.at(-2);
  const back = make('button', { className: 'back', onclick: turnBack }, icon('more'), before ? before.title ?? nameOf(before.who) : 'Back');
  const call = (text, onclick) => make('button', { className: 'push go', onclick }, icon('phone'), text);
  if (page.blocked) return blockedView(back);
  if (page.who) {
    const { status, bio } = people.about(page.who);
    const name = nameOf(page.who);
    const no = blocked.has(page.who);
    const other = page.who !== ship.name && !no;
    const how = people.bond(page.who);
    const act = (pic, text, onclick, kind = '', more = {}) => make('button', { className: `act ${kind}`, onclick, ...more }, make('i', {}, icon(pic)), text);
    return [make('div', { className: 'list about' }, back, make('div', { className: 'who' }, face(page.who, 'huge'),
      make('div', {}, make('div', { className: 'title' }, make('h1', {}, name),
        how && make('button', { className: `plain bond ${how}`, title: BOND[how], 'aria-label': BOND[how], onclick: () => { page.told = !page.told; draw(); } }, icon(how)),
        other && people.has.tlon && make('button', { className: 'plain', title: 'Nickname and photo', 'aria-label': `Give ${name} a nickname or a photo`, onclick: () => nameThem(page.who) }, icon('pencil'))),
      name !== page.who && make('p', {}, page.who), how && page.told && make('p', { role: 'status' }, BOND[how])),
      status && make('p', { className: 'status' }, linked(status)),
      ...(no ? [make('p', {}, `You blocked ${name}. They can’t call you or leave you voicemail, and you can’t call them.`), make('button', { className: 'push', onclick: () => setBlocked(page.who, false) }, 'Unblock')]
        : [make('div', { className: 'acts' },
          act('phone', 'Call', () => start(page.who), 'call'),
          other && people.has.tlon && (people.book.has(page.who) ? act('drop', 'Remove contact', () => dropContact(page.who)) : act('add', 'Add contact', () => change(() => people.keepAs(page.who)))),
          other && people.has.pals && act('people', 'Pals', () => palled(page.who), '', { 'aria-pressed': String(people.isPal(page.who)), title: people.isPal(page.who) ? 'Remove as a pal' : 'Add as a pal' }),
          other && trunkIs === 'here' && act('block', 'Block', () => askBlock(page.who), 'block'))]),
      bio && make('p', { className: 'bio' }, linked(bio))))];
  }
  const g = people.groups.find((one) => one.flag === page.group.flag) ?? page.group; // as it is now
  const going = people.callIn(g)?.who ?? [];
  return [make('div', { className: 'list about' }, back, make('div', { className: 'who' }, groupFace(g, 'huge'),
    make('div', {}, make('h1', {}, g.title), make('p', {}, going.length ? `On a call: ${on2(going.length)}` : others(g.members.length))),
    call(going.length ? 'Join the call' : 'Call everyone', () => join(g))),
  ...(g.members.length ? g.members.map((who) => person(who, going.includes(who) && 'On the call'))
    : [empty('Nobody else yet', 'When other people join this group, you can call them here.')]))];
}

let only = false; // just the groups
function contactsView() {
  let first = inTlon();
  if (!people.groups.length) only = false;
  if (first?.who && (only || blocked.has(first.who))) first = null;
  const contacts = people.contacts.filter((who) => who !== first?.who && !blocked.has(who));
  const groups = people.groups.filter((g) => g !== first?.g);
  const several = make('div', { className: 'tops' }, make('button', { className: 'push', onclick: pickPeople }, icon('add'), 'New group call'),
    !!people.groups.length && make('button', { className: 'push', 'aria-pressed': String(only), title: only ? 'Show everyone' : 'Show only groups', onclick: () => { only = !only; draw(); document.querySelector('.tops [aria-pressed]')?.focus(); } }, icon('people'), 'Groups'));
  if (!first && !contacts.length && !groups.length && !blocked.size) return ready ? [make('div', { className: 'list' }, several), empty('No contacts yet', 'Your contacts and groups in Tlon, and your pals, show up here. To call any ship, type its name above.')] : [];
  return [make('div', { className: 'list' }, [
    several,
    ...first ? [make('h2', {}, 'Open in Tlon'), first.who ? person(first.who) : groupRow(first.g)] : [],
    !only && contacts.length && make('h2', {}, 'Contacts'), ...(only ? [] : contacts).map((who) => person(who)),
    groups.length && make('h2', {}, 'Groups'), ...groups.map(groupRow),
    !only && !!blocked.size && make('div', { className: 'last' }, blockedRow()),
  ].filter(Boolean))];
}

// CHOOSING several people to call
function pickPeople() {
  picking = picker({ label: (n) => (n > 1 ? `Call ${n} people` : 'Call'), done: callThese });
  picking.all = make('div', { className: 'list picking' },
    make('button', { className: 'back', onclick: () => { picking = null; draw(); } }, icon('more'), 'New group call'), picking.node);
  draw();
  if (!media.touch) picking.box.focus();
}

const HOW = {
  in: { talked: 'Incoming', missed: 'Missed', declined: 'Declined', other: 'Answered elsewhere', unanswered: 'Missed' },
  out: { talked: 'Outgoing', unanswered: 'No answer', declined: 'They declined', missed: 'No answer', other: 'Ended' },
};
const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const when = (at) => (new Date(at).toDateString() === new Date().toDateString() ? clock.format(at) : `${day.format(at)}, ${clock.format(at)}`);
const lasted = (s) => (s < 60 ? `${s} sec` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} hr ${Math.round((s % 3600) / 60)} min`);

function recentsView() {
  if (!recents.length) return [empty('No calls yet', 'Calls you make and get are listed here.')];
  return [
    make('div', { className: 'list' }, recents.map((r) => {
      const missed = r.dir === 'in' && r.how === 'missed';
      const g = r.group && people.groupOf(r.group);
      const name = g ? g.title : nameOf(r.ship);
      const line = row(g ? groupFace(g) : face(r.ship), g ? name : named(r.ship), [
        icon(r.dir), [g ? (missed ? 'Missed group call' : 'Group call') : HOW[r.dir][r.how], when(r.at), r.how === 'talked' && lasted(r.lasted)].filter(Boolean).join(' · '),
      ], g ? callName(g) : `Call ${name}`, () => (g ? join(g) : start(r.ship)),
      make('button', { className: 'plain faint', title: 'Remove', 'aria-label': `Remove this call with ${name}`, onclick: () => tried(calls({ forget: r.id })) }, icon('gone')),
      g ? aboutGroup(g) : aboutPerson(r.ship));
      line.classList.toggle('missed', missed);
      return line;
    })),
    make('div', { className: 'foot' }, make('button', { className: 'push', onclick: () => tried(calls({ 'clear-recents': null })) }, 'Clear recents')),
  ];
}

const long = (ms) => `0:${String(Math.max(1, Math.round(ms / 1000))).padStart(2, '0')}`;

function voicemailView() {
  const playing = voice.playingNow();
  const one = (v, mine) => {
    const name = nameOf(v.ship);
    const key = `${mine ? 'sent' : v.ship}/${v.id}`;
    const its = playing?.key === key ? playing.phase : '';
    const hear = () => tried(voice.hear(mine ? 'sent' : v.ship, v.id, name));
    const label = its ? 'Stop' : `Play voicemail ${mine ? 'to' : 'from'} ${name}`;
    const line = row(face(v.ship), named(v.ship), [
      its === 'getting' ? 'Getting it from their ship…' : [when(v.at), long(v.ms), mine && !v.got && 'Not delivered yet'].filter(Boolean).join(' · '),
    ], label, hear,
    make('button', { className: 'plain faint', title: 'Delete', 'aria-label': `Delete voicemail ${mine ? 'to' : 'from'} ${name}`, onclick: () => { if (its) voice.hush(); tried(calls(mine ? { 'forget-sent': v.id } : { 'forget-voice': { ship: v.ship, id: v.id } })); } }, icon('gone')),
    aboutPerson(v.ship),
    make('button', { className: 'plain', title: label, 'aria-label': label, onclick: hear }, icon(its ? 'stop' : 'play')));
    line.classList.toggle('new', !mine && !v.heard);
    return line;
  };
  if (!voicemail.length && !sent.length) return [empty('No voicemail', 'When someone doesn’t pick up, you can leave them one while it rings. Theirs show up here.')];
  return [make('div', { className: 'list' }, [
    ...voicemail.map((v) => one(v, false)),
    sent.length && make('h2', {}, 'Sent'),
    ...sent.map((v) => one(v, true)),
    sent.length && make('p', { className: 'foot' }, 'Voicemail you send stays on your ship. Delete one here and it can’t be played any more.'),
  ].filter(Boolean))];
}

// LEAVING ONE, in place of the lists
function drawLeave() {
  const v = voice.current();
  $('leave').hidden = !v || !!cur();
  $('home').hidden = !!cur() || !!v || !!failed;
  if (!v) return $('leave').replaceChildren();
  const push = (text, onclick, kind = '', pic) => make('button', { className: `push ${kind}`, onclick }, pic && icon(pic), text);
  const playing = !!voice.playingNow();
  $('leave').replaceChildren(
    make('div', { className: 'who' }, face(v.ship, 'huge'), make('h1', {}, nameOf(v.ship)),
      make('p', { role: 'status' }, { starting: 'Starting the microphone…', recording: 'Recording. Say your message.', done: `Voicemail, ${long(v.ms)}`, sending: 'Sending…' }[v.phase]),
      make('div', { className: `tape ${v.phase}` }, make('i', { style: `animation-duration:${voice.LONGEST}ms` })),
      make('div', { className: 'does' }, v.phase === 'recording' ? push('Stop', voice.finish, 'stop', 'stop')
        : v.phase === 'done' ? [push(playing ? 'Stop' : 'Play', () => tried(voice.preview()), '', playing ? 'stop' : 'play'), push('Record again', () => tried(voice.record(v.ship))),
          push('Send', () => tried(voice.send().then(() => { if (!voice.current()) say('Voicemail sent.'); })), 'go')] : null),
      v.phase !== 'sending' && make('button', { className: 'plain-text', onclick: voice.cancel }, 'Cancel')));
}
voice.onChange(steady(() => { drawLeave(); bars(); if (tab === 'voicemail' && !find.trim()) draw(); }));

const DEVICE = { mic: 'Microphone', camera: 'Camera', speaker: 'Speaker' };

// one menu for each kind there is
// Changed during a call, the microphone or camera is opened again the new way
function choice(name, text, what, kind, can = true) {
  const input = make('input', {
    type: 'checkbox', checked: !!media.chosen[what], disabled: !can && !media.chosen[what],
    onchange: async () => {
      media.choose(what, input.checked);
      input.disabled = true; // one at a time, so what's on is always what's chosen
      await tried((group.current() ? group : call).swap(kind, true));
      input.disabled = !can && !input.checked;
    },
  });
  input.setAttribute('role', 'switch');
  return make('label', { className: 'choice' }, make('span', { className: 'words' }, make('b', {}, name), make('small', {}, can ? text : 'This browser can’t do it.')), input);
}

function devicePickers() {
  const box = make('div', { className: 'devices' });
  const fill = async () => {
    const found = await media.devices();
    box.replaceChildren(...Object.entries(DEVICE).filter(([kind]) => found[kind].length).map(([kind, name]) => make('label', {}, make('span', {}, name),
      make('select', { onchange: (e) => { media.choose(kind, e.target.value); tried(group.current() ? group.swap(kind) : call.swap(kind)); if (kind === 'speaker') on?.room?.speaker(); } },
        make('option', { value: '' }, 'Same as system'),
        found[kind].map((d) => make('option', { value: d.id, selected: d.id === media.chosen[kind] }, d.name))))));
    if (!box.children.length) box.append(make('p', {}, 'No microphones or cameras found.'));
    box.append(
      choice('Noise cancellation', 'Keeps background noise out of your microphone.', 'noise', 'mic'),
      choice('Blur my background', 'Only you are in focus on your camera.', 'blur', 'camera', canBlur()),
    );
  };
  fill();
  return box;
}

function settingsView() {
  const { state, host, text } = serverIs;
  const words = {
    checking: 'Checking…',
    asking: `Getting one from ${server.BROKER}…`,
    ready: `Set up: ${host}`,
    none: 'Not set up. Calls may only connect on the same network.',
    partial: `Only partly set up${host ? `: ${host}` : ''}. Calls may only connect on the same network.`,
  }[state];
  const ask = () => {
    if (state === 'partial' && !serverIs.ours && !confirm(`This replaces the call server settings already in Trunk${host ? ` (${host})` : ''}. Continue?`)) return;
    getServer();
  };
  return [
    make('section', {}, make('h2', {}, 'Sound and camera'), devicePickers()),
    trunkIs === 'here' && make('section', {}, make('h2', {}, 'Call server'), make('p', {}, words),
      text && make('p', { className: 'alert' }, text),
      ['none', 'partial'].includes(state) && make('button', { className: 'push', onclick: ask }, `Get one from ${server.BROKER}`)),
    trunkIs === 'here' && make('section', {}, make('h2', {}, 'Who can call you'),
      make('p', {}, 'Trunk decides this for all your calling apps. ', openTrunk())),
    trunkIs === 'here' && make('section', {}, make('h2', {}, 'When Calls is closed'), hears
      ? make('p', {}, 'You’re told of every call.')
      : make('p', {}, 'You’re told when someone who has Calls rings you. For calls from other apps, like Talon, ',
        ...(hears === null && wire < server.EVENTS ? ['Trunk has to be updated first.'] : ['Trunk has to let Calls hear them. ', ...(hears === false && !refused ? [] : [TURN_ON, ' ', openTrunk()])])),
      hears === false && !refused && turnOnButton()),
  ].filter(Boolean);
}

const VIEWS = { active: activeView, contacts: contactsView, recents: recentsView, voicemail: voicemailView, settings: settingsView };

function draw() {
  for (const b of document.querySelectorAll('nav [data-tab]')) b.setAttribute('aria-selected', b.dataset.tab === tab);
  $('view').className = shown.length ? 'page' : find.trim() ? 'results' : tab;
  $('view').setAttribute('aria-labelledby', `tab-${tab}`);
  document.querySelector('.search').hidden = !!picking; // it has its own
  if (picking) {
    if (picking.all.parentNode === $('view')) picking.draw();
    else $('view').replaceChildren(picking.all);
    return;
  }
  if (naming() && shown.at(-1).node.parentNode === $('view')) return; // or you'd lose your place in what you're typing
  $('view').replaceChildren(...(shown.length ? aboutView : find.trim() ? resultsView : VIEWS[tab])());
}

const redraw = steady(draw); // for news, not for what you press

const seen = () => { if (tab === 'recents' && missed && !document.hidden) calls({ seen: null }).catch(() => {}); };

function badge() {
  const put = (name, title, n, what) => {
    $(name).replaceChildren(title, ...(n ? [make('i', { className: 'count' }, String(n))] : []));
    $(name).setAttribute('aria-label', n ? `${title}, ${n} ${what}` : title);
  };
  put('tab-recents', 'Recents', missed, 'missed');
  put('tab-voicemail', 'Voicemail', voicemail.filter((v) => !v.heard).length, 'new');
}

// fill in the search box, or clear it
function look(text) {
  shown = [];
  find = $('search').value = text;
  draw();
}

function go(to) {
  tab = to;
  from = null;
  picking = null;
  look('');
  seen();
}

// THE CALL YOU'RE ON. Made once for each, then only its parts are changed, so
// the pictures don't blink.

let on = null; // { id, ...its parts }
let ticking = 0;

const STATUS = { starting: 'Starting…', ringing: 'Calling…', waiting: 'Connecting…', connecting: 'Connecting…', lost: 'Reconnecting…' };

function time(call) {
  const s = Math.floor((Date.now() - call.since) / 1000);
  const two = (n) => String(n).padStart(2, '0');
  return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

// The clock on the screen, while a call is on it. It asks nothing of the ship.
function tick() {
  clearTimeout(ticking);
  const c = cur();
  if (!c || !on) return;
  on.status.textContent = c.phase === 'live' ? time(c) : STATUS[c.phase] ?? '';
  if (c.phase === 'live') ticking = setTimeout(tick, 1000 - ((Date.now() - c.since) % 1000));
}

// TWO PICTURES on a 1:1 call: a big one, and a small one in the corner. Click the
// small one to swap them, drag its corner to change its size.
function pictures(video, self) {
  const theirs = make('div', { className: 'picture' }, video);
  const ours = make('div', { className: 'picture' }, self);
  const stage = make('div', { className: 'stage' }, theirs, ours);
  const closer = [zoom(theirs, video), zoom(ours, self, () => self.classList.contains('mirror'))];
  let swapped = false;
  let small = null;
  const { hold, lay } = corner(stage, () => small && { node: small, video: small.querySelector('video') });
  for (const v of [video, self]) v.addEventListener('resize', lay);
  const draw = (seen, own) => {
    theirs.hidden = video.hidden = !seen;
    ours.hidden = self.hidden = !own;
    if (!own) swapped = false;
    small = swapped ? theirs : ours;
    for (const p of [theirs, ours]) {
      p.classList.toggle('small', p === small);
      if (p !== small) p.style.width = p.style.height = '';
      // with nothing in the corner to click, the big one goes back to it
      const name = p === small ? 'Make this the big one' : swapped && !seen ? 'Make this the small one' : '';
      p.title = name;
      p.tabIndex = name ? 0 : -1;
      if (name) p.setAttribute('aria-label', name); else p.removeAttribute('aria-label');
      p.setAttribute('role', name ? 'button' : 'presentation');
    }
    small.append(hold);
    closer[0].look(seen && small !== theirs);
    closer[1].look(own && small !== ours);
    stage.classList.toggle('swapped', swapped);
    lay();
  };
  for (const p of [theirs, ours]) {
    p.onclick = () => { if (p.title) { swapped = !swapped; drawCall(); } };
    p.onkeydown = (e) => { if (e.target === p && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); p.onclick(); } };
  }
  return { stage, draw };
}

function build(c) {
  const control = (name, pic, onclick, kind = '') => make('button', { className: `control ${kind}`, title: name, 'aria-label': name, onclick }, icon(pic));
  const video = make('video', { autoplay: true, playsInline: true, muted: true });
  const self = make('video', { autoplay: true, playsInline: true, muted: true, className: 'self' });
  const status = make('span', { className: 'status' });
  const parts = {
    name: make('b', {}, c.group ? c.title : nameOf(c.ship)),
    add: c.group ? null : control('Add people', 'add', () => (call.current()?.canMove || call.current()?.phase === 'ringing' ? panel('add') : say(`${nameOf(c.ship)} needs the latest Calls before you can add people.`, { bad: true }))),
    id: c.id, video, self, status,
    room: c.group ? room(c.group) : null,
    leave: c.group || c.dir !== 'out' ? null : make('button', { className: 'push', onclick: () => leave(c.ship) }, icon('tape'), 'Leave a voicemail'),
    who: null,
    aside: make('small', {}),
    mic: control('Mute', 'mic', () => kind().mute()),
    camera: control('Turn on camera', 'camera', () => tried(kind().camera())),
    screen: control('Share screen', 'screen', () => tried(kind().screen())),
    record: control('Record screen', 'record', () => tried(record())),
    flip: media.touch ? control('Other camera', 'flip', () => tried(flip())) : null,
    people: c.group ? control('People', 'people', () => panel('people')) : null,
    full: control('Full screen', 'full', () => (document.fullscreenElement ? document.exitFullscreen() : $('call').requestFullscreen()).catch(() => {}), 'full'),
    gear: control('Sound and camera', 'gear', () => panel('gear')),
    end: control(c.group ? 'Leave' : 'Hang up', 'down', () => (c.group ? group.leave() : call.hangUp()), 'stop'),
    menu: make('div', { className: 'menu', hidden: true }),
    back: make('div', { className: 'missing', hidden: true },
      make('p', {}, 'This call can’t be picked up any more. You can call them back.'),
      make('button', { className: 'push go', onclick: async () => { await call.hangUp(); start(c.ship); } }, icon('phone'), 'Call back')),
  };
  if (!c.group) parts.who = make('div', { className: 'who' }, face(c.ship, 'huge'), make('h1', {}, nameOf(c.ship)), parts.leave);
  if (!c.group) {
    parts.pictures = pictures(video, self);
    parts.pictures.stage.append(parts.who, parts.back);
  }
  $('call').replaceChildren(
    c.group ? parts.room.box : parts.pictures.stage,
    make('div', { className: 'under' }, make('div', { className: 'line' }, parts.name, make('div', {}, status, parts.aside)),
      make('div', { className: 'controls' }, parts.mic, parts.camera, parts.flip, media.canShare() ? parts.screen : null, tape.canRecord() ? parts.record : null, parts.people ?? parts.add, document.fullscreenEnabled ? parts.full : null, parts.gear, parts.end), parts.menu),
  );
  return parts;
}

async function flip() {
  const c = cur();
  if (!c?.camera) return;
  media.turnAround(c.camera);
  await kind().swap('camera');
}

// What's open above the buttons: 'gear', 'people' or nothing
function panel(which) {
  on.panel = on.panel === which ? null : which;
  on.menu.hidden = !on.panel;
  if (on.panel === 'gear') on.menu.replaceChildren(devicePickers());
  if (on.panel === 'add') {
    const c = cur();
    const pick = picker({ on: c.group ? c.group.members : [c.ship], label: (n) => (n > 1 ? `Add ${n} people` : 'Add'), done: (who) => tried((c.group ? group.add(who) : widen(who)).finally(() => { if (on?.panel === 'add') panel('add'); })) });
    on.menu.replaceChildren(pick.node);
    if (!media.touch) pick.box.focus();
  }
  if (on.panel === 'people') { group.askKept(); drawPeople(); }
  for (const name of ['gear', 'people', 'add']) on[name]?.setAttribute('aria-expanded', on.panel === name);
}

// ADDING PEOPLE TO A CALL WITH ONE PERSON makes it a group call, on our ship. We
// get on that first, then they come over, and only then does this one end. If
// either can't, it just goes on. If they haven't answered yet, there's nothing to
// keep: this one stops ringing there and that one starts.
async function widen(who) {
  const c = call.current();
  if (!c || c.moving) return;
  const g = people.fresh([c.ship]);
  c.moving = true;
  note = null;
  drawCall();
  bars();
  const why = await group.join(g, c);
  const still = () => call.current() === c;
  if (why) {
    c.moving = false;
    drawCall();
    if (still()) throw new Error(`Nobody was added. ${why}`);
    return;
  }
  if (still() && c.phase === 'ringing') { // not answered yet: they're asked onto this one instead
    await group.add([c.ship, ...who]);
    if (group.current()?.group !== g) return;
    await group.arrive(await call.handOver(true) ?? c);
    return;
  }
  const came = await call.canCome() && (call.ask({ join: g.slug }), await group.awaited(c.ship));
  if (group.current()?.group !== g) return; // hung up meanwhile
  if (!came && still()) {
    c.moving = false;
    await group.leave();
    drawCall();
    throw new Error(`Nobody was added. ${nameOf(c.ship)} couldn’t move to a group call.`);
  }
  await group.arrive(await call.handOver() ?? c);
  await group.add(who);
}
// ...and when it's them adding someone
async function follow(slug) {
  const c = call.current();
  if (!c || c.moving || group.current() || !people.isFolk(slug)) return call.ask({ cant: true });
  c.moving = true;
  const g = people.folk(c.ship, slug, [c.ship]);
  drawCall();
  hush({ host: g.host, name: slug, title: g.raw }).catch(() => {}); // it's no news to us
  const why = await group.join(g, c);
  if (why) {
    c.moving = false;
    if (call.current() === c) { call.ask({ cant: true }); say(`${nameOf(c.ship)} tried to add people. ${why}`, { bad: true }); }
    return drawCall();
  }
  if (call.current() === c) await group.arrive(await call.handOver());
}
call.onMoving((slug) => tried(follow(slug)), group.cant);

// WHO'S ON A GROUP CALL, and what an admin can do about them
const drawPeople = steady(() => {
  const c = group.current();
  if (!c || on?.panel !== 'people') return;
  const act = (name, pic, off, onclick) => make('button', { className: 'plain', title: name, 'aria-label': name, onclick }, icon(pic, off));
  const one = (lead, name, text, ...buttons) => make('div', { className: 'one' }, lead, make('span', { className: 'words' }, make('b', {}, name), text && make('small', {}, text)), ...buttons);
  const faceOf = (p) => (p.ship.startsWith('~') ? face(p.ship) : make('span', { className: 'face' }, '?'));
  const told = (p) => [p.runs && 'Admin', c.kept.has(p.ship) ? 'Muted by an admin' : !p.canSpeak ? 'Can only listen' : p.muted && 'Muted'].filter(Boolean).join(' · ');
  const all = [...c.people.values()].sort((a, b) => called(a).localeCompare(called(b)));
  const away = [...c.kept].filter((who) => !all.some((p) => p.ship === who) && who !== ship.name);
  const rest = group.others(c);
  const speaking = rest.some((p) => p.canSpeak);
  const speak = (p, name) => act(`Let ${name} speak`, 'mic', true, () => tried(group.quiet(p, false)));
  // a call with several people: who's been asked and isn't on it. Whoever started
  // it can ask more, as the line's on their ship
  const mine = c.group.folk && c.group.host === ship.name && c.phase === 'live';
  const absent = c.group.folk ? c.group.members.filter((who) => !all.some((p) => p.ship === who)) : [];
  const top = on.menu.scrollTop;
  on.menu.replaceChildren(make('div', { className: 'people' }, [
    mine && make('button', { className: 'push first', onclick: () => panel('add') }, icon('add'), 'Add people'),
    one(face(ship.name), 'You', told({ ...c, ship: ship.name }), c.runs && !c.canSpeak && speak({ ship: ship.name, id: c.conn.id }, 'yourself')),
    ...all.map((p) => {
      const name = called(p);
      const theirs = c.group.admins.includes(p.ship); // an admin of the group, so not ours to undo
      return one(faceOf(p), name, told(p), ...(c.runs ? [
        !p.canSpeak ? speak(p, name) : !p.runs && act(`Mute ${name} for everyone`, 'mic', false, () => tried(group.quiet(p, true))),
        p.ship.startsWith('~') && !theirs && act(p.runs ? `Stop ${name} being an admin` : `Make ${name} an admin for this call`, 'admin', p.runs, () => group.admin(p, !p.runs)),
        !p.runs && act(`Remove ${name} from the call`, 'gone', false, () => group.remove(p)),
      ] : []));
    }),
    absent.length && make('h2', {}, 'Not on the call'),
    ...absent.map((who) => one(face(who), nameOf(who), blocked.has(who) && 'Blocked', mine && !blocked.has(who) && act(`Call ${nameOf(who)} again`, 'phone', false, (e) => { e.currentTarget.disabled = true; tried(group.add([who])); }))),
    c.group.folk && c.group.host !== ship.name && make('p', { className: 'foot' }, `${nameOf(c.group.host)} started this call and can add people.`),
    c.runs && away.length && make('h2', {}, 'Kept muted, not on the call'),
    ...(c.runs ? away.map((who) => one(face(who), nameOf(who), '', speak({ ship: who }, nameOf(who)))) : []),
    c.runs && rest.length && make('button', { className: 'push', onclick: () => group.quietAll(speaking) }, speaking ? 'Mute everyone' : 'Let everyone speak'),
  ].filter(Boolean)));
  on.menu.scrollTop = top;
});

// record a screen with the call's voices, until it's pressed again or the call ends
async function record() {
  if (tape.recording()) return tape.stop();
  const c = cur();
  if (!await tape.start(`Call ${c.ship ? `with ${nameOf(c.ship)}` : people.place(c.group)}`, () => { kind().recorded(false); drawCall(); })) return;
  if (cur() !== c) return tape.stop();
  kind().recorded(true);
  drawCall();
}

const put = (video, stream) => { if (video.srcObject !== (stream ?? null)) video.srcObject = stream ?? null; };

// one line, whatever's in it, so nothing on the screen moves when it changes
function aside(...words) {
  on.aside.textContent = on.aside.title = words.filter(Boolean).join(' · ');
}

// It stays up until you've read it
function couldnt() {
  const { group: g, text, server: needs } = failed;
  const close = (to) => { failed = null; drawCall(); bars(); if (to) go(to); };
  return make('div', { className: 'stage' }, make('div', { className: 'who', role: 'alert' }, groupFace(g, 'huge'), make('h1', {}, g.title),
    make('p', { className: 'why' }, make('b', {}, 'The call couldn’t start'), text),
    make('div', { className: 'does' },
      make('button', { className: 'push', onclick: () => close() }, 'Close'),
      needs && make('button', { className: 'push', onclick: () => close('settings') }, 'Open Settings'),
      make('button', { className: 'push go', onclick: () => join(g) }, icon('phone'), 'Try again'))));
}

function drawCall() {
  const c = cur();
  drawLeave();
  $('call').hidden = !c;
  document.body.classList.toggle('on-call', !!c);
  awake(!!c);
  if (!c || (on && on.call !== c)) tape.stop();
  if (!c) {
    if (on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    on = null;
    $('call').hidden = !failed;
    $('call').classList.remove('seeing');
    $('call').replaceChildren(...(failed ? [couldnt()] : []));
    return;
  }
  // a group call learns its id on the way: it's the same call while it's the same object
  if (on?.call !== c) on = Object.assign(build(c), { call: c });
  const set = (button, name, pic, isOn, off) => {
    if (button.title !== name || button.off !== !!off) button.replaceChildren(icon(pic, off));
    button.off = !!off;
    button.title = name;
    button.setAttribute('aria-label', name);
    button.setAttribute('aria-pressed', isOn);
  };
  const heard = !c.muted && c.canSpeak !== false; // filled in while you can be heard, as the camera is while you're seen
  set(on.mic, c.muted ? 'Unmute' : 'Mute', 'mic', heard, !heard);
  set(on.camera, c.camera ? 'Turn off camera' : 'Turn on camera', 'camera', !!c.camera, !c.camera);
  set(on.screen, c.screen ? 'Stop sharing' : 'Share screen', 'screen', !!c.screen, !c.screen);
  set(on.record, tape.recording() ? 'Stop recording' : 'Record screen', 'record', tape.recording(), !tape.recording());
  tape.hear(kind().voices());
  on.mic.disabled = !c.mic || c.phase === 'missing' || c.canSpeak === false;
  on.camera.disabled = on.screen.disabled = !kind().canPicture();
  if (on.flip) on.flip.disabled = !c.camera;
  if (on.add) on.add.disabled = !['ringing', 'live'].includes(c.phase) || !!c.moving;
  if (c.group) {
    const n = c.people.size;
    if (on.name.textContent !== c.title) on.name.textContent = c.title;
    on.room.draw(c);
    drawPeople();
    aside(...[...c.people.values()].filter((p) => p.recording).map((p) => `${called(p)} is recording`),
      c.phase === 'live' && !c.canSpeak && (c.hushed ? 'An admin muted you' : 'You can only listen'),
      c.let && 'An admin let you speak. Unmute when you’re ready',
      c.phase === 'live' && (n ? `${n + 1} people` : c.group.folk && c.met ? 'Everyone else has left' : c.group.folk && c.group.host === ship.name ? 'Calling…' : 'Nobody else is here yet'), c.screen && 'You’re sharing your screen', c.recording && 'You’re recording');
    return tick();
  }
  const seen = call.seeing(c);
  put(on.video, seen ? c.picture : null);
  put(on.self, c.screen ?? c.camera);
  on.self.classList.toggle('mirror', !c.screen && media.facingOf(c.camera) !== 'environment');
  const own = !!(c.screen || c.camera);
  on.pictures.draw(seen, own);
  on.who.hidden = seen;
  if (on.leave) on.leave.hidden = !['starting', 'ringing'].includes(c.phase);
  on.back.hidden = c.phase !== 'missing';
  $('call').classList.toggle('seeing', seen || on.pictures.stage.classList.contains('swapped'));
  aside(c.moving && 'Moving to a group call…', c.theyRecord && 'They’re recording', c.theyMuted && 'They’re muted', c.screen && 'You’re sharing your screen', c.recording && 'You’re recording');
  tick();
}

function changed(ended) {
  if (ended?.never) failed = { text: ended.note, group: ended.group, server: ended.server };
  else if (ended) note = { text: ended.note, ship: ended.ship, group: ended.group };
  // hung up on the way to a group call: that's off too
  if (!call.current() && group.current()?.moving) return group.leave();
  drawCall();
  bars();
  card.tell(cur());
}
call.onChange(changed);
group.onChange(changed);

media.onLost((stream) => {
  if (cur()?.camera !== stream) return;
  tried(kind().camera());
  say('Blur stopped working, so your camera was turned off.', { bad: true });
});

// what the card on the desktop asks for
card.onAsk(() => card.tell(cur()), ({ id, muted, leave }) => {
  if (cur()?.id !== id) return;
  if (leave) group.leave();
  else kind().mute(muted);
});

function wanted() {
  const want = card.take();
  if (!want) return;
  meant = performance.now();
  if (want.recents) go('recents');
  else if (want.voicemail) go('voicemail');
  else if (want.dial) { look(''); $('search').focus(); }
  else if (want.call) start(want.call);
  else if (want.group) join(people.groupOf(want.group));
  else {
    const held = live.find((c) => c.id === want.answer && c.dir === 'in' && !c.up);
    if (held && call.current()?.id !== held.id) answer(held);
  }
}

// STARTING UP

async function install() {
  trunkIs = 'coming';
  bars();
  try {
    await server.installTrunk(() => {
      trunkIs = 'here';
      withTrunk();
    });
  } catch {
    trunkIs = 'missing';
    say('Couldn’t install Trunk. Try again.', { bad: true });
  }
}

async function getServer() {
  serverIs = { ...serverIs, state: 'asking', text: '' };
  if (tab === 'settings') redraw();
  let text = '';
  await server.getServer().catch((e) => { text = e.message; });
  serverIs = { ...await server.status().catch(() => ({ state: 'none' })), text };
  if (tab === 'settings') redraw();
}

// Trunk forgets the lines on a ship when it's blocked. Once it isn't, its groups'
// lines are asked for again, or we'd not hear of calls there
function policy(now) {
  const was = [...blocked];
  people.block(now);
  for (const who of was) if (!blocked.has(who)) for (const g of people.groups) if (g.host === who) trunk({ 'peek-room': { host: who, name: g.slug } }).catch(() => {});
  listed();
}
const listed = () => { if (tab !== 'settings' || shown.length || find.trim()) redraw(); };

// What the card asks for waits for this: Trunk's answers only come to a page that's listening
let listens;
const listening = new Promise((done) => { listens = done; });

async function withTrunk() {
  bars();
  wire ||= await server.trunkWire();
  await ship.watch('trunk', '/calls', (msg) => {
    if (msg.recv) call.hear(msg.recv);
    if (msg.policy) policy(msg.policy);
    group.hear(msg);
    pass(msg);
  }, () => say('Trunk won’t let Calls hear about calls. Update Trunk, then reload.', { bad: true })).finally(listens);
  call.listening(wire);
  // Is anybody on the lines we know? Asked once, now. Their hosts tell us of any
  // change after this
  const [ours, others] = await Promise.all([ship.scry('trunk', '/rooms'), ship.scry('trunk', '/lines')]).catch(() => [[], []]);
  for (const { host = ship.name, name } of [...ours ?? [], ...others ?? []].slice(0, 40)) trunk({ 'who-is-on': { host, name } }).catch(() => {});
  people.askBlocked().then(listed); // it may have changed before we were listening
  serverIs = await server.status().catch((e) => ({ state: 'checking', text: e.message }));
  if (serverIs.state === 'none' || (serverIs.state === 'partial' && serverIs.ours)) getServer();
  else if (tab === 'settings') redraw();
}

async function begin() {
  $('tab-settings').append(icon('gear'));
  for (const b of document.querySelectorAll('nav [data-tab]')) b.onclick = () => go(b.dataset.tab);
  const [, who] = location.pathname.match(/\/apps\/calls\/dial\/([^/]+)/) ?? [];
  if (who) {
    find = $('search').value = toShip(decodeURIComponent(who)) ?? '';
    // so that reloading later is only Calls
    history.replaceState(null, '', '/apps/calls');
  }
  $('search').oninput = (e) => { find = e.target.value; shown = []; draw(); };
  $('search').onkeydown = (e) => {
    if (e.key === 'Escape') look('');
    if (e.key !== 'Enter' || !find.trim()) return;
    const { who: [one], groups: [g] } = matches();
    if (one) start(one);
    else if (g) join(g);
  };
  // from a notification
  const asked = () => {
    if (location.hash !== '#voicemail') return;
    history.replaceState(null, '', '/apps/calls');
    meant = performance.now();
    go('voicemail');
  };
  window.addEventListener('hashchange', asked);
  draw();
  asked();
  ship.onlost = (yes) => { cutOff = yes; bars(); };
  tlon.onFront(front);
  tlon.onChange(lookAtTlon);
  document.documentElement.addEventListener('mouseenter', lookAtTlon);
  window.addEventListener('focus', seen);
  window.addEventListener('pointerdown', seen);
  await ship.start();
  let heard = false;
  // names first, briefly, so a call asked for by the card knows its group
  const named = people.load();
  await ship.watch('calls', '/ui', (msg) => {
    if (msg.live) {
      const mine = (list) => list.find((c) => c.id === call.current()?.id);
      const had = mine(live);
      live = msg.live;
      told = true;
      if (mine(live)) call.held(mine(live).offer);
      else if (had) call.gone();
      bars();
      if (!heard) {
        heard = true;
        Promise.allSettled([named, listening]).then(() => {
          wanted();
          card.onWant(wanted);
        });
      }
    }
    if (msg.lines) {
      people.lines.splice(0, Infinity, ...msg.lines);
      group.whoElse();
      bars();
      if (tab === 'contacts' || find.trim()) redraw(); // the lists say who's on a call
    }
    if (msg.recents) {
      missed = msg.missed;
      badge();
      recents = msg.recents.sort((a, b) => b.at - a.at);
      if (tab === 'recents') redraw();
    }
    if (msg.voicemail) {
      ({ voicemail, sent } = msg);
      badge();
      if (tab === 'voicemail') redraw();
    }
    if ('access' in msg) {
      hears = msg.access;
      turning = '';
      if (tab === 'settings') redraw();
      bars();
    }
  });
  // what's different since: a name, a contact, who's a pal
  const news = () => { if (tab !== 'settings' || shown.length || find.trim()) redraw(); bars(); };
  named.then(() => people.follow(news)).catch(() => {});
  ship.onback = () => people.load().then(news, () => {});
  named.finally(() => {
    ready = true;
    if (tab !== 'settings' || find.trim() || picking) redraw();
    bars();
  });
  wire = await server.trunkWire();
  if (wire) return withTrunk();
  listens();
  trunkIs = 'missing';
  bars();
}

navigator.mediaDevices?.addEventListener?.('devicechange', () => {
  if (tab === 'settings' && !cur()) redraw();
});

// a phone stops pictures while the page is out of sight
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) for (const v of document.querySelectorAll('#call video')) if (v.srcObject && v.paused) v.play().catch(() => {});
});

begin().catch((e) => say(e.message, { bad: true }));
