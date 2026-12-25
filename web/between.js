// BETWEEN THE CARD AND THE CALLS WINDOW, in this browser. None of it goes
// through the ship.
//
// A call's sound and picture live in the Calls window, so the card asks the
// window to answer or to call. Starscape brings the window to the front, or
// opens it, and what's wanted waits here until it has read it.

const KEY = 'calls.want';
const FRESH = 20000; // left longer than this, nobody's waiting for it any more
const line = 'BroadcastChannel' in window ? new BroadcastChannel('calls') : null;

// from the card: { answer: id }, { call: ~ship }, { group: { host, name, title } },
// { recents: true }, { voicemail: true } or { dial: true }
export function want(what) {
  localStorage.setItem(KEY, JSON.stringify({ ...what, at: Date.now() }));
  window.open('/apps/calls');
}

// in the window: once each
export function take() {
  try {
    const what = JSON.parse(localStorage.getItem(KEY));
    localStorage.removeItem(KEY);
    return what && Math.abs(Date.now() - what.at) < FRESH ? what : null;
  } catch {
    return null;
  }
}

// One in a tab you can't see isn't the one you meant
export const onWant = (f) => window.addEventListener('storage', (e) => { if (e.key === KEY && e.newValue && !document.hidden) f(); });

// which call this browser has, and whether it's muted: only its window knows
let last = '';
export function tell(call) {
  const now = JSON.stringify(call ? { id: call.id, muted: call.muted } : null);
  if (now !== last) line?.postMessage({ on: JSON.parse(now) });
  last = now;
}
export function onAsk(ask, mute) { // mute is given { id, muted }, or { id, leave }
  line?.addEventListener('message', ({ data }) => {
    if (data.ask) { last = ''; ask(); }
    if (data.id) mute(data);
  });
}

// ...and the card's side of that
export const askMute = (id, muted) => line?.postMessage({ id, muted });
export const askLeave = (id) => line?.postMessage({ id, leave: true });
export function onTell(f) {
  line?.addEventListener('message', ({ data }) => { if ('on' in data) f(data.on); });
  line?.postMessage({ ask: true });
}
