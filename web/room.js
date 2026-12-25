// HOW A GROUP CALL LOOKS. With one other person, or nobody yet, it's as a call with
// one person is: them, and your picture small in the corner. Click it to swap,
// drag its corner to change its size.
//
// With more, there's a tile for each. Click one to make it big, with the rest in a
// strip: drag the line between to share out the room. If just one of the others
// shows a picture, it's big to begin with.
//
// Tiles stay the same boxes while they're there, so pictures don't blink.

import { ship } from './ship.js';
import { make, icon } from './dom.js';
import { nameOf, face, groupFace } from './people.js';
import { playOn, facingOf } from './media.js';
import { grip, corner, sizeOf } from './resize.js';
import { zoom } from './zoom.js';

const GAP = 8;
const USUAL = 0.22; // how much of the room the strip has

const put = (video, stream) => {
  if (video.srcObject === (stream ?? null)) return;
  video.srcObject = stream ?? null;
  if (stream) video.play().catch(() => {});
};

// a ship's name is vouched for by the group's host. A guest typed theirs
export const called = (p) => (p.ship.startsWith('~') ? nameOf(p.ship) : `${p.name || 'Someone'} (guest)`);

export function room(group) {
  const title = make('h1', {}, group.title);
  const alone = make('div', { className: 'who' }, groupFace(group, 'huge'), title);
  const box = make('div', { className: 'tiles' }, alone);
  const tiles = new Map();
  let picked; // whose was clicked. null: all the same size, undefined: not said
  let big = null; // whose is big
  let small = null; // whose is in the corner
  const { hold, lay: layCorner } = corner(box, () => tiles.get(small));

  function pick(id) {
    if (tiles.size < 3) picked = id === 'me' && small === 'me' ? id : undefined;
    else picked = big === id ? null : id;
    lay();
  }

  const tile = (id, who, own) => {
    const video = make('video', { autoplay: true, playsInline: true, muted: own });
    if (!own) playOn(video);
    const name = make('span', { className: 'name' });
    const press = make('button', { type: 'button', className: 'pick' });
    const node = make('div', { className: 'tile', onclick: () => pick(id) },
      video, who.startsWith('~') ? face(who, 'huge') : make('span', { className: 'face huge' }, '?'), name, press);
    video.addEventListener('resize', layCorner);
    tiles.set(id, { node, video, name, press, closer: zoom(node, video, () => node.classList.contains('mirror')) });
    box.append(node);
    return tiles.get(id);
  };

  // as many across as keeps them closest to the shape of a picture
  function lay() {
    if (!tiles.has(picked) && picked !== null) picked = undefined;
    const n = tiles.size;
    const others = [...tiles.keys()].filter((id) => id !== 'me');
    const seen = others.filter((id) => tiles.get(id).on);
    if (!seen.length && picked === null) picked = undefined;
    const two = n < 3;
    const mine = !!tiles.get('me')?.on;
    if (two) {
      big = picked === 'me' && mine ? 'me' : others[0] ?? null;
      small = big === 'me' ? others[0] ?? null : mine ? 'me' : null;
    } else {
      big = picked !== undefined ? picked : seen.length === 1 ? seen[0] : null;
      small = null;
    }
    box.classList.toggle('two', two);
    alone.hidden = !two || big !== null;
    for (const [id, { node }] of tiles) {
      node.classList.toggle('small', id === small);
      node.hidden = two && id !== big && id !== small;
      if (id !== small) node.style.width = node.style.height = '';
    }
    if (small === null) hold.remove(); else if (hold.parentNode !== tiles.get(small).node) tiles.get(small).node.append(hold);
    const { clientWidth: w, clientHeight: h } = box;
    let best = { cols: 1, area: 0 };
    for (let cols = 1; cols <= n; cols++) {
      const wide = Math.min(w / cols, (h / Math.ceil(n / cols)) * (16 / 9));
      if (wide > best.area) best = { cols, area: wide };
    }
    box.style.setProperty('--cols', best.cols);
    strip(two ? 0 : n - 1, w - 2 * GAP, h - 2 * GAP);
    layCorner();
    for (const [id, { node }] of tiles) node.classList.toggle('big', id === big);
    // a bar to zoom with, where there's room for one
    for (const [id, { node, on, closer }] of tiles) closer.look(!!on && (two ? id === big : node.clientWidth >= 240 && node.clientHeight >= 130));
    for (const [id, { node, press, text, muted }] of tiles) {
      // with two, only what's in the corner can be made big, and yours small again
      const does = two && id === big && id !== 'me' ? '' : `. Make ${big === id ? 'smaller' : 'bigger'}`;
      press.setAttribute('aria-label', `${text}${muted ? ', muted' : ''}${does}`);
      press.tabIndex = does ? 0 : -1;
      node.classList.toggle('fixed', !does);
    }
  }
  new ResizeObserver(lay).observe(box);

  // the strip is as wide (or deep) as it was left, and its tiles as big as fit
  const line = grip('strip', 'Change size', {
    usual: () => USUAL, changed: () => lay(),
    limit: (share) => Math.min(0.75, Math.max(0.1, share)),
    at: (e) => {
      const r = box.getBoundingClientRect();
      return box.classList.contains('beside') ? (r.right - GAP - e.clientX) / (r.width - 2 * GAP) : (r.bottom - GAP - e.clientY) / (r.height - 2 * GAP);
    },
  });
  function strip(n, w, h) {
    const on = !!big && n > 0;
    const beside = w >= h;
    box.classList.toggle('beside', on && beside);
    box.classList.toggle('below', on && !beside);
    if (!on) { line.remove(); if (big) box.style.setProperty('--cols', 1); return; }
    const size = sizeOf('strip', USUAL) * (beside ? w : h);
    let across = 1;
    let down = 1;
    let wide;
    let deep;
    if (beside) {
      for (; across <= n; across++) {
        down = Math.ceil(n / across);
        wide = (size - GAP * (across - 1)) / across;
        deep = Math.min((wide * 9) / 16, (h - GAP * down) / down);
        if ((wide * 9) / 16 <= deep + 1) break;
      }
    } else {
      for (; down <= n; down++) {
        across = Math.ceil(n / down);
        deep = (size - GAP * (down - 1)) / down;
        if ((w - GAP * (across - 1)) / across >= deep) break;
      }
    }
    across = Math.min(across, n);
    down = Math.ceil(n / across);
    for (const [k, v] of Object.entries({ '--across': across, '--down': down, '--wide': `${wide}px`, '--deep': `${deep}px` })) box.style.setProperty(k, v);
    line.style.cssText = beside ? `right:${GAP + size + GAP / 2 - 8}px` : `bottom:${GAP + size + GAP / 2 - 8}px`;
    if (!line.parentNode) box.append(line);
  }

  function draw(call) {
    if (title.textContent !== group.title) title.textContent = group.title; // someone was added
    const all = [
      { id: 'me', ship: ship.name, stream: call.screen ?? call.camera, video: !!(call.screen || call.camera), muted: call.muted, canSpeak: call.canSpeak, own: true },
      ...call.people.values(),
    ];
    for (const [id, { node }] of tiles) if (!all.some((p) => p.id === id)) { node.remove(); tiles.delete(id); }
    for (const p of all) {
      const t = tiles.get(p.id) ?? tile(p.id, p.ship, p.own);
      put(t.video, p.stream);
      const on = t.on = p.video && !!p.stream;
      t.node.classList.toggle('seen', on);
      t.node.classList.toggle('mirror', !!p.own && !call.screen && facingOf(call.camera) !== 'environment');
      const muted = p.muted || p.canSpeak === false;
      const text = p.own ? 'You' : called(p);
      if (t.text !== text || t.muted !== muted) t.name.replaceChildren(...(muted ? [icon('mic', true)] : []), text);
      t.text = text;
      t.muted = muted;
    }
    lay();
  }

  return { box, draw, speaker: () => { for (const [id, t] of tiles) if (id !== 'me') playOn(t.video); } };
}
