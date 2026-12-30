// WHAT'S OPEN IN TLON, when it and Calls are both open in Starscape. Apps there are
// frames on one page, all from your ship, so Tlon's address can be read, and it says
// which chat it's on. The browser says when that changes (onChange), so nothing here
// repeats. Anywhere else there's nothing to see, and Contacts is as it always is.

const TLON = /^\/apps\/(?:groups|tm-alpha)\//;
const FLAG = /^~[a-z-]+\/[^/]+$/;
const SHIP = /^~[a-z-]+$/;
const CLUB = /^0v[0-9a-v.]+$/;

// from Tlon's address: { group: '~host/name' }, { ship } or { club }, or null
export function chatAt(path, search = '') {
  const own = TLON.test(path);
  // a group's list of people is at /group/..., without the start the rest have
  if (!own && !path.startsWith('/group/')) return null;
  let at;
  try { at = decodeURIComponent(path.replace(TLON, '').replace(/^\//, '')); } catch { return null; }
  const [, group] = at.match(/^(?:groups?|chat-details\/group)\/(~[a-z-]+\/[^/]+)/) ?? [];
  if (group) return { group };
  if (!own) return null;
  const [, ship] = at.match(/^(?:dm|chat-details\/channel)\/(~[a-z-]+)(?:\/|$)/) ?? [];
  if (ship) return { ship };
  const [, club] = at.match(/^(?:group-dm|dm|chat-details\/channel)\/(0v[0-9a-v.]+)(?:\/|$)/) ?? [];
  if (club) return { club };
  // Not all its pages have a path. A group's channels, in a narrow window, and all
  // that's in Messages say it like this: GroupChannels?groupId=~host/name
  const said = new URLSearchParams(search);
  const [flag, id] = [said.get('groupId') ?? '', said.get('channelId') ?? said.get('chatId') ?? ''];
  if (FLAG.test(flag)) return { group: flag };
  if (FLAG.test(id) && said.get('chatType') === 'group') return { group: id };
  if (SHIP.test(id)) return { ship: id };
  return CLUB.test(id) ? { club: id } : null;
}

export function chat() {
  try {
    if (window.parent === window) return null;
    for (const frame of window.parent.document.querySelectorAll('iframe')) {
      let at = {};
      try { at = frame.contentWindow.location; } catch {} // it's on another site
      let found = null;
      try { found = chatAt(at.pathname ?? '', at.search); } catch {}
      if (found) return found;
    }
  } catch {} // we're in a page that isn't your ship's
  return null;
}

// then() when Tlon goes to another chat, and when it's opened or closed. A browser
// that can't say so has Calls look when the mouse comes in, or it's brought to the front
export function onChange(then) {
  let windows = null;
  try { windows = window.frameElement?.closest('.window')?.parentElement; } catch {}
  if (!windows) return;
  const until = new AbortController();
  const { signal } = until;
  const known = new WeakSet(); // frames, and what in each says where it is: new with each page
  const hear = (frame) => {
    try {
      const { location, navigation } = frame.contentWindow;
      if (!TLON.test(location.pathname) || !navigation || known.has(navigation)) return;
      known.add(navigation);
      // a function of its own for each page: Chrome doesn't call one that was used on the last
      navigation.addEventListener('currententrychange', () => then(), { signal });
    } catch {} // it's on another site
  };
  const look = () => {
    for (const frame of windows.querySelectorAll('iframe')) {
      if (frame === window.frameElement) continue;
      hear(frame);
      if (known.has(frame)) continue;
      known.add(frame);
      frame.addEventListener('load', () => { hear(frame); then(); }, { signal });
    }
  };
  const opened = new MutationObserver(() => { look(); then(); });
  opened.observe(windows, { childList: true, subtree: true });
  look();
  window.addEventListener('pagehide', () => { until.abort(); opened.disconnect(); }, { once: true });
}

// when Starscape brings our window to the front
export function onFront(then) {
  let box = null;
  try { box = window.frameElement?.closest('.window'); } catch {}
  if (!box) return;
  const front = () => box.classList.contains('active') && !box.hidden;
  let was = front();
  new MutationObserver(() => {
    const is = front();
    if (is && !was) then();
    was = is;
  }).observe(box, { attributeFilter: ['class', 'hidden'] });
}
