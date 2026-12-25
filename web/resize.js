// CHANGING THE SIZE of a picture: something to take hold of, with a mouse, a
// finger or the arrow keys. How big you left it is kept in this browser.

import { make } from './dom.js';

const KEY = 'calls.sizes';
let sizes = {};
try { sizes = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch {}

// a share of the room there is, so it suits any window
export const sizeOf = (what, usual) => (sizes[what] > 0 && sizes[what] < 1 ? sizes[what] : usual);
function keep(what, share) {
  sizes[what] = share;
  try { localStorage.setItem(KEY, JSON.stringify(sizes)); } catch {}
}

// at(event) gives the share where the pointer is, limit(share) what's allowed,
// and changed() draws it
export function grip(what, name, { usual, at, limit, changed }) {
  const set = (share) => { keep(what, limit(share)); changed(); };
  const node = make('div', {
    className: `grip ${what}`, title: name, role: 'slider', tabIndex: 0, 'aria-label': name,
    onclick: (e) => e.stopPropagation(),
    onpointerdown: (e) => {
      if (e.button) return;
      e.preventDefault();
      e.stopPropagation();
      node.setPointerCapture(e.pointerId);
      node.focus({ preventScroll: true });
      node.onpointermove = (m) => set(at(m));
    },
    onlostpointercapture: () => { node.onpointermove = null; },
    ondblclick: () => set(usual()), // as it was
    onkeydown: (e) => {
      const by = { ArrowUp: 0.04, ArrowLeft: 0.04, ArrowDown: -0.04, ArrowRight: -0.04 }[e.key];
      if (!by) return;
      e.preventDefault();
      set(sizeOf(what, usual()) + by);
    },
  });
  return node;
}

// A SMALL PICTURE in the corner of a stage, on any call. Drag its own corner to
// change its size. small() gives { node, video } for the one that's there now
export function corner(stage, small) {
  const usual = () => (stage.clientWidth < stage.clientHeight ? 0.34 : 0.26);
  const shapeOf = (video) => video.videoWidth / video.videoHeight || 16 / 9;
  const lay = () => {
    const it = small();
    if (!it) return;
    const { clientWidth: w, clientHeight: h } = stage;
    const shape = shapeOf(it.video);
    const wide = Math.min(w * sizeOf('corner', usual()), w - 28, (h - 28) * shape);
    it.node.style.width = `${wide}px`;
    it.node.style.height = `${wide / shape}px`;
  };
  const hold = grip('corner', 'Change size', {
    usual, changed: lay,
    limit: (share) => Math.min(0.95, Math.max(share, 90 / stage.clientWidth)),
    at: (e) => { // the corner across from it stays where it is
      const box = stage.getBoundingClientRect();
      return Math.max(box.right - 14 - e.clientX, (box.bottom - 14 - e.clientY) * shapeOf(small().video)) / box.width;
    },
  });
  new ResizeObserver(lay).observe(stage);
  return { hold, lay };
}
