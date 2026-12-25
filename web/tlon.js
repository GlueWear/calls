// WHAT'S OPEN IN TLON, when it and Calls are both open in Starscape. Apps there are
// frames on one page, all from your ship, so Tlon's address can be read, and it says
// which chat it's on. It's read when it's needed: nothing here watches Tlon, or
// repeats. Anywhere else there's nothing to see, and Contacts is as it always is.

const TLON = /^\/apps\/(?:groups|tm-alpha)\//;

// from Tlon's address: { group: '~host/name' }, { ship } or { club }, or null
export function chatAt(path) {
  if (!TLON.test(path)) return null;
  let at;
  try { at = decodeURIComponent(path.replace(TLON, '')); } catch { return null; }
  const [, group] = at.match(/^(?:groups?|chat-details\/group)\/(~[a-z-]+\/[^/]+)/) ?? [];
  if (group) return { group };
  const [, ship] = at.match(/^(?:dm|chat-details\/channel)\/(~[a-z-]+)(?:\/|$)/) ?? [];
  if (ship) return { ship };
  const [, club] = at.match(/^(?:group-dm|dm|chat-details\/channel)\/(0v[0-9a-v.]+)(?:\/|$)/) ?? [];
  return club ? { club } : null;
}

export function chat() {
  try {
    if (window.parent === window) return null;
    for (const frame of window.parent.document.querySelectorAll('iframe')) {
      let path = '';
      try { path = frame.contentWindow.location.pathname; } catch {} // it's on another site
      const found = chatAt(path);
      if (found) return found;
    }
  } catch {} // we're in a page that isn't your ship's
  return null;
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
