// Making things to put on the page.

export function make(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k in node && !k.startsWith('aria')) node[k] = v;
    else if (v !== null && v !== undefined) node.setAttribute(k, v);
  }
  node.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  return node;
}

// WHAT SOMEONE WROTE, with the web addresses in it to press. Each shows where it
// really goes, so [a name](https://...) becomes: a name (https://...). Anything
// that isn't plainly a web address stays as text. It's a list of text and { url, text }
export function parts(said) {
  const text = said.replace(/\[([^[\]\n]+)\]\((https?:\/\/[^\s()]+(?:\([^\s()]*\)[^\s()]*)*)\)/gi, '$1 ($2)');
  const all = [];
  let at = 0;
  for (const found of text.matchAll(/(?:https?:\/\/|www\.)[^\s<>"\u200b-\u200f\u202a-\u202e\u2060-\u2069]+/gi)) {
    if ((/^w/i.test(found[0]) ? /[\w@./-]/ : /\w/).test(text[found.index - 1] ?? ' ')) continue; // in the middle of a word
    let link = found[0];
    for (let was; was !== link;) { // the end of the sentence isn't the address's
      was = link;
      link = link.replace(/[.,;:!?'*_…’”]+$/, '');
      if (/[)\]]$/.test(link) && link.split(link.endsWith(')') ? '(' : '[').length < link.split(link.at(-1)).length) link = link.slice(0, -1);
    }
    const bare = /^w/i.test(link);
    if (bare && !/^www\.[^./]+\.[^.]/i.test(link)) continue;
    let url;
    try { url = new URL(bare ? `https://${link}` : link); } catch { continue; }
    if (url.username || url.password) continue; // https://a.com@b.com goes to b.com
    if (found.index > at) all.push(text.slice(at, found.index));
    all.push({ url: url.href, text: link });
    at = found.index + link.length;
  }
  if (at < text.length) all.push(text.slice(at));
  return all;
}
export const linked = (said) => parts(said).map((one) => (one.url ? make('a', { href: one.url, target: '_blank', rel: 'noopener noreferrer' }, one.text) : one));

const DRAWN = {
  phone: '<path d="M6.6 3.5h2.6l1.6 4-2 1.5a12 12 0 0 0 6.2 6.2l1.5-2 4 1.6v2.6a2.1 2.1 0 0 1-2.3 2.1A17.2 17.2 0 0 1 4.5 5.8a2.1 2.1 0 0 1 2.1-2.3Z"/>',
  down: '<path transform="rotate(135 12 12)" d="M6.6 3.5h2.6l1.6 4-2 1.5a12 12 0 0 0 6.2 6.2l1.5-2 4 1.6v2.6a2.1 2.1 0 0 1-2.3 2.1A17.2 17.2 0 0 1 4.5 5.8a2.1 2.1 0 0 1 2.1-2.3Z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  camera: '<rect x="3" y="6.5" width="12.5" height="11" rx="2"/><path d="m15.5 10.5 5.5-3v9l-5.5-3"/>',
  screen: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M9 20h6M12 13.5v-5M9.6 10.6 12 8.2l2.4 2.4"/>',
  record: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.6" fill="currentColor"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  tape: '<circle cx="6.5" cy="12" r="3.8"/><circle cx="17.5" cy="12" r="3.8"/><path d="M6.500 15.800h11"/>',
  play: '<path d="M8 5.500v13l10.500-6.500Z"/>',
  stop: '<rect x="6.500" y="6.500" width="11" height="11" rx="1.500"/>',
  gone: '<path d="m7 7 10 10M17 7 7 17"/>',
  more: '<path d="m9 6 6 6-6 6"/>',
  in: '<path d="M17 7 7 17M7 9v8h8"/>',
  out: '<path d="M7 17 17 7M9 7h8v8"/>',
  flip: '<path d="M4 7.500h3.200L8.800 5h6.400l1.600 2.500H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.500a1 1 0 0 1 1-1Z"/><path d="M8.500 12.500a3.600 3.600 0 0 1 6.500-1.300M15.200 9.200v2.200H13M15.500 13.700A3.600 3.600 0 0 1 9 15M8.800 17v-2.200H11"/>',
  people: '<circle cx="9" cy="8.500" r="3.300"/><path d="M3 19a6 6 0 0 1 12 0M15.500 5.600a3.300 3.300 0 0 1 0 5.800M17.500 13.800A6 6 0 0 1 21 19"/>',
  add: '<circle cx="9" cy="8.500" r="3.300"/><path d="M3 19a6 6 0 0 1 12 0M18.500 7v6M15.500 10h6"/>',
  pencil: '<path d="m4.500 19.500 1-4.200L16 4.800a1.800 1.800 0 0 1 2.600 0l.6.6a1.800 1.800 0 0 1 0 2.600L8.700 18.500ZM14.500 6.300l3.200 3.200"/>',
  to: '<path d="M4.500 12h15M13.500 6l6 6-6 6"/>',
  from: '<path d="M19.500 12h-15M10.500 6l-6 6 6 6"/>',
  both: '<path d="M4 8.300h15.500M15.500 4.300l4 4-4 4M20 15.700H4.500M8.500 11.700l-4 4 4 4"/>',
  drop: '<circle cx="9" cy="8.500" r="3.300"/><path d="M3 19a6 6 0 0 1 12 0M15.500 10h6"/>',
  info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11.200v5M12 7.800v.100"/>',
  block: '<circle cx="12" cy="12" r="8.500"/><path d="m6 6 12 12"/>',
  tick: '<path d="m5.500 12.500 4.500 4.500 9-10"/>',
  admin: '<path d="M12 3.500 19 6v5.500c0 4.300-2.900 7.400-7 9-4.100-1.600-7-4.700-7-9V6Z"/>',
  off: '<path d="M4 4l16 16"/>',
};

export function icon(name, off = false) {
  const box = document.createElement('span');
  box.className = 'icon';
  box.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${DRAWN[name]}${off ? DRAWN.off : ''}</svg>`;
  return box;
}

// DRAWING AGAIN when there's news waits until nothing is pressed: a button that's
// replaced under your finger never hears the click.
let held = false;
let letting = 0;
const owed = new Set();

export const pressing = () => held;
export const steady = (draw) => () => { if (held) owed.add(draw); else draw(); };

function release() {
  if (!held && !owed.size) return;
  clearTimeout(letting);
  letting = setTimeout(() => { // after the click, which comes just behind
    held = false;
    const now = [...owed];
    owed.clear();
    for (const draw of now) draw();
  }, 50);
}
const listen = (type, f) => window.addEventListener(type, f, true);
listen('pointerdown', () => { clearTimeout(letting); held = true; });
listen('click', () => { held = false; }); // what the click itself draws is at once
for (const type of ['pointerup', 'pointercancel', 'change', 'keydown', 'blur']) listen(type, release);
listen('pointermove', (e) => { if (!e.buttons) release(); }); // a menu can keep the release to itself
