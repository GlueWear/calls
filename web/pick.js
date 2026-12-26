// CHOOSING PEOPLE for a call with several: a box to find them in, those you've
// chosen, and a button. It's the same one before a call and on one.

import { ship } from './ship.js';
import { make, icon } from './dom.js';
import { toShip } from './names.js';
import * as people from './people.js';

const { nameOf, face } = people;

// on: who's on the call already. label: what the button says for so many
export function picker({ on = [], label, done }) {
  const chosen = [];
  const not = new Set([ship.name, ...on]);
  const box = make('input', {
    type: 'search', placeholder: 'Find people', 'aria-label': 'Find people to add', autocomplete: 'off', autocapitalize: 'off', spellcheck: false,
    oninput: () => draw(),
    onkeydown: (e) => {
      if (e.key !== 'Enter' || !box.value.trim()) return;
      const [one] = found();
      if (one && !chosen.includes(one)) toggle(one);
    },
  });
  const chips = make('div', { className: 'chips' });
  const list = make('div', { className: 'list' });
  const go = make('button', { className: 'push go', onclick: async () => { go.disabled = true; await done([...chosen]); draw(); } });
  const node = make('div', { className: 'picker' }, box, chips, list, make('div', { className: 'picked' }, go));

  function toggle(who) {
    if (chosen.includes(who)) chosen.splice(chosen.indexOf(who), 1);
    else chosen.push(who);
    box.value = '';
    draw();
    if (chosen.includes(who)) chips.scrollTop = chips.scrollHeight;
  }
  function found() {
    const exact = toShip(box.value);
    const who = people.everyone().filter((w) => w !== exact && people.matches(w, box.value));
    return (exact ? [exact, ...who] : who).filter((w) => !not.has(w) && !people.blocked.has(w)).slice(0, 200);
  }
  function draw() {
    chips.replaceChildren(...chosen.map((who) => make('button', { className: 'chip', title: `Take ${nameOf(who)} off`, 'aria-label': `Take ${nameOf(who)} off`, onclick: () => toggle(who) }, face(who), nameOf(who), icon('gone'))));
    const all = found();
    list.replaceChildren(...all.map((who) => {
      const has = chosen.includes(who);
      const name = nameOf(who);
      return make('div', { className: 'row' }, make('button', { className: 'open', 'aria-pressed': String(has), 'aria-label': `${has ? 'Chosen:' : 'Choose'} ${name}`, onclick: () => toggle(who) },
        face(who), make('span', { className: 'words' }, make('b', {}, name), name !== who && make('small', {}, who)), make('span', { className: 'tick' }, has && icon('tick'))));
    }));
    const no = toShip(box.value);
    if (!all.length) list.append(make('p', { className: 'foot' }, people.blocked.has(no) ? `You blocked ${nameOf(no)}. Unblock them in Contacts first.` : box.value.trim() ? 'No one by that name. To add any ship, type its whole name, like ~sampel-palnet.' : 'Type a ship’s name, like ~sampel-palnet.'));
    go.disabled = !chosen.length;
    go.replaceChildren(icon('phone'), label(chosen.length));
  }
  draw();
  return { node, draw, box };
}
