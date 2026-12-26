// WHO THERE IS TO CALL: your contacts in Tlon, your pals, and the groups you're in.

import { ship } from './ship.js';
import { make, icon } from './dom.js';

const known = new Map(); // ~ship -> { name, picture, status, bio }
export const contacts = []; // ~ships
// { flag, host, slug, title, picture, members: [~ship], admins: [~ship] }
export const groups = [];
export const blocked = new Set(); // ~ships that may not call you. Trunk keeps this
export const clubs = new Map(); // Tlon's DMs with several people: id -> [~ship]
export const lines = []; // group calls going on: { host, name, title, who, at, up }

const web = (url) => (typeof url === 'string' && /^(https:\/\/|\/)/.test(url) ? url : '');
const learn = (who, name, picture, status, bio) => {
  const had = known.get(who) ?? { name: '', picture: '', status: '', bio: '' };
  known.set(who, { name: name?.trim() || had.name, picture: web(picture) || had.picture, status: status?.trim() || had.status, bio: bio?.trim() || had.bio });
};
export const about = (who) => known.get(who) ?? {}; // their profile in Tlon, as far as we have it

// one profile again, as it is now
export async function look(who) {
  const c = await ship.scry('contacts', `/v1/contact/${who}`).catch(() => null);
  if (!c) return;
  learn(who, c.nickname?.value, c.avatar?.value);
  Object.assign(known.get(who), { status: c.status?.value?.trim() ?? '', bio: c.bio?.value?.trim() ?? '' });
}

export const block = (policy) => { // as Trunk says it is
  if (!Array.isArray(policy?.block)) return;
  blocked.clear();
  for (const who of policy.block) blocked.add(who);
};
export const askBlocked = () => ship.scry('trunk', '/policy').then(block, () => {});

export async function load() {
  const [all, book, light, pals, dms, policy] = await Promise.all([
    ship.scry('contacts', '/all'), ship.scry('contacts', '/v1/book'), ship.scry('groups', '/v2/light/groups'), ship.scry('pals', '/json'), ship.scry('chat', '/clubs'), ship.scry('trunk', '/policy'),
  ].map((p) => p.catch(() => null)));
  for (const [who, c] of Object.entries(all ?? {})) if (c) learn(who, c.nickname, c.avatar, c.status, c.bio);
  block(policy);
  if (book) contacts.length = 0; // what couldn't be had stays as it was
  for (const [who, entry] of Object.entries(book ?? {})) {
    if (!who.startsWith('~')) continue; // a card with no ship: nobody to call
    // what they call themselves, then what you call them
    for (const c of Array.isArray(entry) ? entry : [entry]) learn(who, c?.nickname?.value, c?.avatar?.value, c?.status?.value, c?.bio?.value);
    if (who !== ship.name) contacts.push(who);
  }
  for (const [id, c] of Object.entries(dms ?? {})) clubs.set(id, [...new Set([...c.team ?? [], ...c.hive ?? []])].filter((who) => who !== ship.name));
  // those you've added in %pals, if you have it. Not those who only added you
  for (const pal of Object.keys(pals?.outgoing ?? {})) {
    const who = `~${pal.replace('~', '')}`;
    if (who !== ship.name && !contacts.includes(who)) contacts.push(who);
  }
  contacts.sort(byName);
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

export const nameOf = (who) => known.get(who)?.name || who;
export const byName = (a, b) => nameOf(a).replace('~', '').localeCompare(nameOf(b).replace('~', ''));

// everyone we could suggest: contacts, then the people in your groups
export const everyone = () => [...new Set([...contacts, ...groups.flatMap((g) => g.members), ...blocked])];
export const matches = (who, text) => {
  const t = text.trim().toLowerCase();
  return who.replace('~', '').startsWith(t.replace('~', '')) || nameOf(who).toLowerCase().includes(t);
};

// their picture, else their sigil from Starscape, else their first letter
export function face(who, size = '') {
  const box = make('span', { className: `face ${size}` });
  const letter = () => box.replaceChildren(nameOf(who).replace('~', '').slice(0, 1).toUpperCase());
  const sigil = () => show(`/apps/starscape/sigil/${who}.svg`, letter);
  const show = (src, onerror) => box.replaceChildren(make('img', { alt: '', draggable: false, onerror, src }));
  const { picture } = known.get(who) ?? {};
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
