// WHAT CALLS NEED: Trunk, and a call server for it to use.

import { ship, trunk } from './ship.js';

const FROM = '~ricsul-bilwyt'; // who publishes Trunk
export const BROKER = '~nolset';
// all anyone's told when a call can't get to its server
export const DOWN = 'The call server may be down, or not set in Trunk.';

// how new Trunk is, by its own count. 0 without it
export const trunkWire = async () => (await ship.scry('trunk', '/version').catch(() => null))?.wire ?? 0;
export const EVENTS = 20; // the first that can tell our agent of calls, with no page open

// Install it, then hear from the ship when its apps change
export async function installTrunk(ready) {
  let over = false;
  const look = async () => {
    if (over || !(await trunkWire())) return;
    over = true;
    ready();
  };
  await ship.watch('docket', '/charges', look);
  await ship.poke('hood', 'kiln-install', { local: 'trunk', desk: 'trunk', ship: FROM });
}

// state: 'ready', 'none', 'partial' (some of one, or someone's own half set up)
export async function status() {
  const [sfu, ice] = await Promise.all([ship.scry('trunk', '/sfu'), ship.scry('trunk', '/ice')]);
  if (!sfu || !Array.isArray(ice)) throw new Error('Couldn’t read Trunk’s settings.');
  const host = sfu.base.replace(/^https?:\/\//, '');
  if (sfu.configured && ice.length) return { state: 'ready', host };
  if (!sfu.base && !sfu.configured && !ice.length) return { state: 'none', host };
  return { state: 'partial', host, ours: sfu.group === `ship-${ship.name.slice(1)}` };
}

const WHY = {
  'not-enabled': `${BROKER} hasn’t turned on a call server for your ship yet.`,
  busy: `${BROKER} is busy. Try again in a minute.`,
};

// Ask the broker, and give what it says straight to Trunk. The keys are in
// `got` for as long as this takes and nowhere else on the page.
export async function getServer() {
  const res = await fetch('/apps/calls/setup', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', cache: 'no-store',
  }).catch(() => null);
  const got = await res?.json().catch(() => null);
  if (!res?.ok || !got?.sfu || !got?.ice) throw new Error(WHY[got?.error] ?? `Couldn’t get a call server from ${BROKER}. Try again later.`);
  await trunk({ 'set-sfu': got.sfu });
  await trunk({ 'set-ice': got.ice });
  if ((await status()).state !== 'ready') throw new Error('Trunk didn’t keep the call server. Try again.');
}
