// LOOKING CLOSER at a picture or a shared screen, theirs or yours. Only you see it
// closer. Turn the wheel, pinch, or press + and -; then drag to look around. While
// it's closer, a small label says how much, and takes it back.

import { make } from './dom.js';

const MOST = 6;

// + and - are for the picture under the pointer, or else the biggest. 0 is all of it
const pictures = new Set(); // { box, by, back } for each that can be looked at
const size = ({ box }) => box.clientWidth * box.clientHeight;
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || !'+=-_0'.includes(e.key) || e.target.matches?.('input, select, textarea')) return;
  const all = [...pictures].filter((p) => p.box.isConnected || void pictures.delete(p)).filter(size);
  const one = all.find((p) => p.box.matches(':hover')) ?? all.sort((a, b) => size(b) - size(a))[0];
  if (!one) return;
  e.preventDefault();
  if (e.key === '0') one.back(); else one.by('+='.includes(e.key) ? 1.5 : 1 / 1.5);
});

// box holds the video, which fills it. look(true) when there's one to look at.
// flipped() says if it's shown as in a mirror
export function zoom(box, video, flipped = () => false) {
  let want = false;
  let on = false;
  let near = 1;
  let x = 0; // how far the picture is moved from the middle
  let y = 0;
  let shape = 0;
  const fingers = new Map();
  let moved = false;

  const label = make('button', { className: 'zoom', type: 'button', title: 'Back to normal size', hidden: true, onclick: (e) => { e.stopPropagation(); back(); } });
  box.append(label);

  function place() {
    const { clientWidth: w, clientHeight: h } = box;
    const { videoWidth: vw, videoHeight: vh } = video;
    const fit = vw && vh ? Math.min(w / vw, h / vh) * near : 0;
    const edge = (much, room) => Math.max(0, (much * fit - room) / 2);
    x = Math.min(edge(vw, w), Math.max(-edge(vw, w), x));
    y = Math.min(edge(vh, h), Math.max(-edge(vh, h), y));
    video.style.transform = near === 1 ? '' : `translate(${x}px, ${y}px) scale(${near})${flipped() ? ' scaleX(-1)' : ''}`;
    box.classList.toggle('near', near > 1);
    label.hidden = near === 1;
    label.textContent = `${near.toFixed(1).replace('.0', '')}×`;
    label.setAttribute('aria-label', `Zoomed in ${near.toFixed(1)} times. Back to normal size`);
  }

  // what's at (px, py), from the middle, stays there
  function to(much, px = 0, py = 0) {
    much = much < 1.02 ? 1 : Math.min(MOST, much);
    x = px - ((px - x) * much) / near;
    y = py - ((py - y) * much) / near;
    near = much;
    place();
  }
  const from = (cx, cy) => {
    const r = box.getBoundingClientRect();
    return [cx - r.left - r.width / 2, cy - r.top - r.height / 2];
  };

  box.addEventListener('wheel', (e) => {
    if (!on) return;
    e.preventDefault();
    // a pinch on a trackpad comes as a wheel with ctrl
    to(near * Math.exp(-e.deltaY * (e.deltaMode ? 16 : 1) * (e.ctrlKey ? 0.01 : 0.002)), ...from(e.clientX, e.clientY));
  }, { passive: false });
  box.addEventListener('pointerdown', (e) => {
    if (!fingers.size) moved = false; // a pinch isn't followed by a click
    if (!on || e.button || e.target.closest('.zoom, .grip')) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  box.addEventListener('pointermove', (e) => {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    if (!e.buttons) return void up(e); // let go of outside
    const is = { x: e.clientX, y: e.clientY };
    if (fingers.size === 1 && (near === 1 || (!moved && Math.hypot(is.x - was.x, is.y - was.y) < 5))) return;
    if (!moved || !box.hasPointerCapture(e.pointerId)) box.setPointerCapture(e.pointerId);
    moved = true;
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    fingers.set(e.pointerId, is);
    if (other) {
      const wide = (a) => Math.hypot(a.x - other.x, a.y - other.y);
      x += (is.x - was.x) / 2;
      y += (is.y - was.y) / 2;
      to((near * wide(is)) / Math.max(1, wide(was)), ...from((is.x + other.x) / 2, (is.y + other.y) / 2));
    } else {
      x += is.x - was.x;
      y += is.y - was.y;
      place();
    }
  });
  const up = (e) => fingers.delete(e.pointerId);
  box.addEventListener('pointerup', up);
  box.addEventListener('pointercancel', up);
  // looking around isn't a click
  box.addEventListener('click', (e) => {
    if (!moved) return;
    moved = false;
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);
  const back = () => { near = 1; x = y = 0; place(); };
  const me = { box, back, by: (much) => to(near * much) };
  // another picture, as from their camera to their screen, starts from the whole of it
  video.addEventListener('resize', () => {
    const is = video.videoWidth / video.videoHeight || 0;
    if (Math.abs(is - shape) > 0.05) back();
    shape = is;
    place();
    ready();
  });
  new ResizeObserver(place).observe(box);

  // not until there's a picture to be closer to
  function ready() {
    const yes = want && video.videoWidth > 0;
    if (on === yes) return;
    on = yes;
    if (yes) pictures.add(me); else pictures.delete(me);
    box.classList.toggle('zooms', yes);
    fingers.clear();
    moved = false;
    back();
  }

  return { look: (yes) => { want = yes; ready(); if (near > 1) place(); } };
}
