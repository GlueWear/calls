// WHO THERE IS TO CALL: your contacts in Tlon, your pals, and the groups you're in.

import { ship } from './ship.js';
import { make, icon } from './dom.js';

const known = new Map(); // ~ship -> { name, picture, status, bio }: what they call themselves
const given = new Map(); // ~ship -> { name, picture }: what you call them. Tlon keeps it with your contacts
export const book = new Set(); // your contacts in Tlon
const added = new Set(); // in %pals: those you've added...
const adders = new Set(); // ...and those who've added you
export const has = { tlon: false, pals: false }; // whether they're there to ask
export const contacts = []; // ~ships: your contacts in Tlon
// { flag, host, slug, title, picture, members: [~ship], admins: [~ship] }
export const groups = [];
export const blocked = new Set(); // ~ships that may not call you. Trunk keeps this
export const clubs = new Map(); // Tlon's DMs with several people: id -> [~ship]
export const lines = []; // group calls going on: { host, name, title, who, at, up }

// on a page that's https itself, the browser won't show a picture that isn't
const web = (url) => (typeof url === 'string' && (/^(https:\/\/|\/)/.test(url) || (location.protocol === 'http:' && url.startsWith('http://'))) ? url : '');
const learn = (who, name, picture, status, bio) => {
  const had = known.get(who) ?? { name: '', picture: '', status: '', bio: '' };
  known.set(who, { name: name?.trim() || had.name, picture: web(picture) || had.picture, status: status?.trim() || had.status, bio: bio?.trim() || had.bio });
};
// a card as Tlon has it: all of it, so what's gone from it is gone here
const said = (card, what) => (typeof card?.[what]?.value === 'string' ? card[what].value.trim() : '');
const theirs = (who, card) => known.set(who, { name: said(card, 'nickname'), picture: web(said(card, 'avatar')), status: said(card, 'status'), bio: said(card, 'bio') });
const yours = (who, card) => given.set(who, { name: said(card, 'nickname'), picture: web(said(card, 'avatar')) });
export const about = (who) => known.get(who) ?? {}; // their profile in Tlon, as far as we have it
export const gave = (who) => given.get(who) ?? { name: '', picture: '' };

// one profile again, as it is now
export async function look(who) {
  const c = await ship.scry('contacts', `/v1/contact/${who}`).catch(() => null);
  if (!c) return;
  // what you gave them is in this in place of theirs
  learn(who, gave(who).name ? '' : c.nickname?.value, gave(who).picture ? '' : c.avatar?.value);
  Object.assign(known.get(who), { status: c.status?.value?.trim() ?? '', bio: c.bio?.value?.trim() ?? '' });
}

export const block = (policy) => { // as Trunk says it is
  if (!Array.isArray(policy?.block)) return;
  blocked.clear();
  for (const who of policy.block) blocked.add(who);
};
export const askBlocked = () => ship.scry('trunk', '/policy').then(block, () => {});

const sig = (who) => `~${who.replace('~', '')}`;
// Our agent makes whoever you add in %pals a contact in Tlon. Without Tlon, they're
// your list. Those who only added you aren't in it: anyone can do that
const gather = () => contacts.splice(0, Infinity, ...[...(has.tlon ? book : added)].filter((who) => who !== ship.name).sort(byName));

export async function load() {
  const [all, cards, light, pals, dms, policy] = await Promise.all([
    ship.scry('contacts', '/all'), ship.scry('contacts', '/v1/book'), ship.scry('groups', '/v2/light/groups'), ship.scry('pals', '/json'), ship.scry('chat', '/clubs'), ship.scry('trunk', '/policy'),
  ].map((p) => p.catch(() => null)));
  for (const [who, c] of Object.entries(all ?? {})) if (c) learn(who, c.nickname, c.avatar, c.status, c.bio);
  block(policy);
  if (cards) { // what couldn't be had stays as it was
    has.tlon = true;
    book.clear();
    given.clear();
  }
  for (const [who, entry] of Object.entries(cards ?? {})) {
    if (!who.startsWith('~')) continue; // a card with no ship: nobody to call
    const [own, mine] = [entry].flat();
    theirs(who, own);
    yours(who, mine);
    book.add(who);
    // the list may know what the card doesn't. It has yours in place of theirs
    const c = all?.[who];
    const had = known.get(who);
    if (c) learn(who, had.name || gave(who).name ? '' : c.nickname, had.picture || gave(who).picture ? '' : c.avatar, had.status ? '' : c.status, had.bio ? '' : c.bio);
  }
  for (const [id, c] of Object.entries(dms ?? {})) clubs.set(id, [...new Set([...c.team ?? [], ...c.hive ?? []])].filter((who) => who !== ship.name));
  if (pals) {
    has.pals = true;
    for (const [set, list] of [[added, pals.outgoing], [adders, pals.incoming]]) {
      set.clear();
      for (const who of Object.keys(list ?? {})) set.add(sig(who));
    }
  }
  gather();
  if (light) groups.length = 0;
  for (const [flag, g] of Object.entries(light ?? {})) {
    const [host, slug] = flag.split('/');
    const seats = Object.entries(g.seats ?? {});
    groups.push({
      flag,
      host,
      slug,
      title: g.meta?.title || flag,
      picture: web(g.meta?.image),
      members: seats.map(([who]) => who).filter((who) => who !== ship.name).sort(byName),
      admins: [...new Set([host, ...seats.filter(([, s]) => s?.roles?.some((r) => g.admins?.includes(r))).map(([who]) => who)])],
    });
  }
  groups.sort((a, b) => a.title.localeCompare(b.title));
}

// NEWS OF THEM. Tlon and %pals say when something changes, whichever app it was done
// in, so nothing here has to be asked for again. changed() if it's any different
export function follow(changed) {
  const now = (who) => JSON.stringify([known.get(who), given.get(who), book.has(who), added.has(who), adders.has(who)]);
  const watch = (app, path, about, take) => ship.watch(app, path, (news) => {
    const who = about(news);
    if (!who?.startsWith('~')) return;
    const was = now(who);
    take(who, news);
    if (was === now(who)) return;
    gather();
    changed();
  }, () => {}).catch(() => {});
  if (has.tlon) {
    watch('contacts', '/v1/news', ({ page, wipe, peer }) => page?.kip ?? wipe?.kip ?? peer?.who, (who, { page, wipe, peer }) => {
      if (wipe) {
        book.delete(who);
        given.delete(who);
        return;
      }
      theirs(who, (page ?? peer).contact);
      if (!page) return;
      yours(who, page.mod);
      book.add(who);
    });
  }
  // {"meet": "sampel"}, and so on
  const whose = (news) => sig(Object.values(news)[0]);
  if (has.pals) {
    watch('pals', '/targets', whose, (who, { part }) => (part ? added.delete(who) : added.add(who)));
    watch('pals', '/leeches', whose, (who, { away }) => (away ? adders.delete(who) : adders.add(who)));
  }
}

// YOUR CONTACTS are Tlon's, so what's done here is done there. Adding someone, with
// or without a name and a picture for them
const card = ({ name, picture }, gone) => Object.fromEntries([['nickname', 'text', name], ['avatar', 'look', picture]]
  .filter(([, , value]) => value || (gone && value === '')).map(([what, type, value]) => [what, value ? { type, value } : null]));
const toTlon = (json) => ship.poke('contacts', 'contact-action-1', json).catch(async () => {
  await load(); // it may have been done already, in another window
  throw new Error('Tlon didn’t take that. Try again.');
});
export async function keepAs(who, as = {}) { // as: { name, picture }, '' to clear one, left out to leave it
  if (book.has(who)) await toTlon({ edit: { kip: who, contact: card(as, true) } });
  else {
    await toTlon({ page: { kip: who, contact: card(as) } }).catch(async (e) => {
      if (!book.has(who)) throw e;
      // they've just become one, as a pal does
      if (as.name || as.picture) await toTlon({ edit: { kip: who, contact: card(as) } });
    });
  }
  given.set(who, { ...gave(who), ...as, picture: web(as.picture ?? gave(who).picture) });
  book.add(who);
  gather();
}
export async function letGo(who) {
  await toTlon({ wipe: [who] });
  book.delete(who);
  given.delete(who);
  gather();
}

// PALS: who has added whom, each on their own ship. Adding someone tells them
export const isPal = (who) => added.has(who);
export const bond = (who) => (added.has(who) ? (adders.has(who) ? 'both' : 'to') : adders.has(who) ? 'from' : '');
export async function setPal(who, yes) {
  await ship.poke('pals', 'pals-command', { [yes ? 'meet' : 'part']: { ship: who.slice(1), in: [] } });
  if (yes) added.add(who); else added.delete(who);
  gather();
}
// the lists you've put them on in %pals, which they come off if you remove them
export const palLists = async (who) => (await ship.scry('pals', '/json').catch(() => null))?.outgoing?.[who.slice(1)]?.lists ?? [];

// A group's line has the group's own name, on the ship that hosts the group. One
// standing in for it, on another ship, says which group it's for.
export function standIn(g, host) {
  const name = `${g.slug}--${g.host.slice(1)}`;
  return name.length <= 64 ? { host, name } : null;
}
export const isFor = (line, g) => (line.host === g.host ? line.name === g.slug
  : line.name === standIn(g, line.host)?.name && (line.host === ship.name || g.members.includes(line.host)));
export const callIn = (g) => lines.find((l) => l.who.length && isFor(l, g));

// A CALL WITH SEVERAL PEOPLE and no group in Tlon. It has a line of its own, on
// the ship of whoever starts it, for as long as it lasts. Trunk keeps a line's
// title short, so our %calls tell each other who's on it. Ours gives that as the
// line's title: the ships, with commas (.raw).

const PLAIN = 'Group call'; // all that Trunk is told. The agent knows it by this
export const isFolk = (name) => /^calls-[a-z0-9]{8,32}$/.test(name ?? '');
export const listed = (title) => {
  const all = (title ?? '').split(', ');
  return all.every((who) => /^~[a-z-]{3,}$/.test(who)) ? all.filter((who) => who !== ship.name) : [];
};
export function folk(host, slug, members) {
  return {
    folk: true, flag: `${host}/${slug}`, host, slug, picture: '', admins: [host], members: [...new Set(members)].filter((who) => who !== ship.name),
    get raw() { return [...new Set([this.host, ship.name, ...this.members])].join(', '); },
    get title() {
      const all = this.members.map(nameOf);
      return (all.length > 12 ? [...all.slice(0, 3), `${all.length - 3} more`] : all).join(', ') || PLAIN;
    },
    plain: PLAIN,
  };
}
// one of our own that hasn't begun
export const fresh = (members) => folk(ship.name, `calls-${[...crypto.getRandomValues(new Uint8Array(6))].map((n) => n.toString(16).padStart(2, '0')).join('')}`, members);
export const place = (g) => `${g.folk ? 'with' : 'in'} ${g.title}`; // 'Call in' one, or 'with'

// the group a line is for. If it isn't one of ours, what the line says
export const groupOf = (line) => (isFolk(line.name) && listed(line.title).length ? folk(line.host, line.name, listed(line.title)) : null)
  ?? groups.find((g) => isFor(line, g))
  ?? { flag: `${line.host}/${line.name}`, host: line.host, slug: line.name, title: line.title || line.name, picture: '', members: [], admins: [line.host] };

export const nameOf = (who) => given.get(who)?.name || known.get(who)?.name || who;
export const byName = (a, b) => nameOf(a).replace('~', '').localeCompare(nameOf(b).replace('~', ''));

// everyone we could suggest: contacts, any pals who aren't, then the people in your groups
export const everyone = () => [...new Set([...contacts, ...added, ...groups.flatMap((g) => g.members), ...blocked])];
export const matches = (who, text) => {
  const t = text.trim().toLowerCase();
  return who.replace('~', '').startsWith(t.replace('~', '')) || nameOf(who).toLowerCase().includes(t) || !!known.get(who)?.name.toLowerCase().includes(t);
};

// the picture you gave them, else theirs, else their sigil from Starscape, else their first letter
export function face(who, size = '', picture = given.get(who)?.picture || known.get(who)?.picture) {
  const box = make('span', { className: `face ${size}` });
  const letter = () => box.replaceChildren(nameOf(who).replace('~', '').slice(0, 1).toUpperCase());
  const sigil = () => show(`/apps/starscape/sigil/${who}.svg`, letter);
  const show = (src, onerror) => box.replaceChildren(make('img', { alt: '', draggable: false, onerror, src }));
  if (picture) show(picture, sigil);
  else sigil();
  return box;
}

export function groupFace({ picture, title, folk: several }, size = '') {
  const box = make('span', { className: `face square ${size}` });
  if (several) { box.append(icon('people')); return box; }
  const letter = () => box.replaceChildren(title.replace('~', '').slice(0, 1).toUpperCase());
  if (picture) box.append(make('img', { alt: '', draggable: false, onerror: letter, src: picture }));
  else letter();
  return box;
}
