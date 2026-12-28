// One JSON channel to the ship: pokes, subscriptions and scries.

const NEW = () => `/~/channel/calls-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

class Ship {
  name = ''; // ~sampel-palnet
  #path = NEW();
  #next = 1;
  #pokes = new Map(); // request id -> { done, fail }
  #subs = new Map(); // request id -> { app, path, on, off }
  #events = null;
  #seen = 0; // the last event we got
  #said = 0; // ...and the last we told the ship we got
  #going = false; // a write is on its way
  #queue = []; // what goes in the next one: { act, done, fail }
  #lost = 0; // how many times in a row we couldn't get back on
  onlost = () => {}; // (true) when we're cut off, (false) when we're back
  onback = () => {}; // we're listening again, and may have missed something

  async start() {
    this.name = (await (await fetch('/~/name')).text()).trim();
  }

  // One write at a time, so the ship gets things in the order they were said.
  // Whatever is said meanwhile goes together in the next.
  #put(acts) {
    return new Promise((done, fail) => {
      this.#queue.push({ acts, done, fail });
      if (!this.#going) this.#go();
    });
  }

  async #go() {
    this.#going = true;
    while (this.#queue.length) {
      const batch = this.#queue.splice(0);
      try {
        await this.#write(batch.flatMap((b) => b.acts));
        batch.forEach((b) => b.done());
      } catch (e) {
        batch.forEach((b) => b.fail(e));
      }
    }
    this.#going = false;
  }

  async #write(actions, keepalive = false) {
    if (this.#seen > this.#said) {
      this.#said = this.#seen;
      actions = [...actions, { id: this.#next++, action: 'ack', 'event-id': this.#seen }];
    }
    if (!actions.length) return;
    let res;
    try {
      res = await fetch(this.#path, {
        method: 'PUT', keepalive, headers: { 'content-type': 'application/json' }, body: JSON.stringify(actions),
      });
    } catch {
      throw new Error('Can’t reach your ship.');
    }
    if (!res.ok) throw new Error('Your ship didn’t take that. Reload and try again.');
    this.#listen();
  }

  // A channel exists from its first write, so we read it after that
  #listen() {
    if (this.#events) return;
    const events = this.#events = new EventSource(this.#path, { withCredentials: true });
    events.onmessage = (e) => {
      this.#seen = Math.max(this.#seen, Number(e.lastEventId) || 0);
      this.#hear(JSON.parse(e.data));
      if (this.#seen - this.#said > 20) this.#put([]).catch(() => {});
    };
    events.onopen = () => {
      this.#lost = 0;
      this.onlost(false);
    };
    // The browser reconnects by itself. Closed means the ship no longer has
    // this channel, as after a restart: begin another.
    events.onerror = () => {
      if (events.readyState !== EventSource.CLOSED || events !== this.#events) return;
      this.#events = null;
      for (const { fail } of this.#pokes.values()) fail(new Error('Lost the connection to your ship.'));
      this.#pokes.clear();
      this.#again();
    };
  }

  // Try a few times, further and further apart, then not until someone comes
  // back to the page
  #again() {
    const tries = this.#lost++;
    const retry = () => {
      this.#path = NEW();
      this.#seen = this.#said = 0;
      const subs = [...this.#subs.values()];
      this.#subs.clear();
      Promise.all(subs.map((s) => this.watch(s.app, s.path, s.on, s.off))).then(() => this.onback(), () => this.#again());
    };
    if (tries) this.onlost(true);
    if (tries < 5) return setTimeout(retry, 1000 * 2 ** tries);
    const back = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
      window.removeEventListener('online', back);
      retry();
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    window.addEventListener('online', back);
  }

  #hear(msg) {
    if (msg.response === 'poke') {
      const poke = this.#pokes.get(msg.id);
      this.#pokes.delete(msg.id);
      if ('err' in msg) poke?.fail(Object.assign(new Error('Your ship refused that.'), { refused: true }));
      else poke?.done();
      return;
    }
    const sub = this.#subs.get(msg.id);
    if (!sub) return;
    if (msg.response === 'diff') sub.on(msg.json);
    else if (msg.response === 'subscribe' && 'err' in msg) {
      this.#subs.delete(msg.id);
      sub.off?.();
    } else if (msg.response === 'quit') {
      this.#subs.delete(msg.id);
      this.watch(sub.app, sub.path, sub.on, sub.off).catch(() => {});
    }
  }

  #poke(app, mark, json, id = this.#next++) {
    return { id, action: 'poke', ship: this.name.slice(1), app, mark, json };
  }

  poke(app, mark, json) {
    const act = this.#poke(app, mark, json);
    return new Promise((done, fail) => {
      this.#pokes.set(act.id, { done, fail });
      this.#put([act]).catch((e) => {
        this.#pokes.delete(act.id);
        fail(e);
      });
    });
  }

  // As the page closes: no waiting, and it still goes
  last(pokes) {
    this.#write(pokes.map(([app, mark, json]) => this.#poke(app, mark, json)), true).catch(() => {});
  }

  // on(json) for each update; off() if the ship won't have it
  watch(app, path, on, off) {
    const id = this.#next++;
    this.#subs.set(id, { app, path, on, off });
    return this.#put([{ id, action: 'subscribe', ship: this.name.slice(1), app, path }]);
  }

  // null if it isn't there
  async scry(app, path) {
    const res = await fetch(`/~/scry/${app}${path}.json`, { cache: 'no-store' });
    return res.ok ? res.json() : null;
  }
}

export const ship = new Ship();
export const calls = (json) => ship.poke('calls', 'json', json);
export const trunk = (json) => ship.poke('trunk', 'trunk-action', json);

const send = (call, sig) => trunk({ send: { ship: call.ship, sig } });

// Turn down a call that's ringing. Our agent hears it first, as Trunk only says
// that some device of ours dealt with it, not how.
export async function decline({ id, ship: who }) {
  await calls({ end: { id, how: 'declined' } }).catch(() => {});
  await send({ ship: who }, { reject: { id, reason: 'declined' } }).catch(() => {});
}

// Don't ring for this group call. It can still be joined
export const hush = ({ host, name, title }) => calls({ hush: { host, name, title } });

// Pass on to our agent what Trunk told this page. Trunk never tells it how to
// connect, and tells it the rest only if the owner has said so in Trunk. The agent
// leaves what it knows already. One page in this browser does it, not every one
// that's open.
let passing = !navigator.locks;
navigator.locks?.request('calls.passing', () => new Promise(() => { passing = true; })).catch(() => { passing = true; });
const TOLD = ['ring', 'offer', 'reject', 'hangup'];
let lastOn = '';
export function pass(msg) {
  if (!passing) return;
  if (msg.policy) return void calls({ tidy: null }).catch(() => {}); // who's blocked: they may be ringing
  if (msg['on-line']) { // the same news again isn't news
    const said = JSON.stringify(msg);
    if (said === lastOn) return;
    lastOn = said;
  }
  if ('handled' in msg || msg['on-line'] || msg.shut || TOLD.some((kind) => msg.recv?.sig?.[kind])) calls({ heard: msg }).catch(() => {});
}

// End a call our ship is on, whichever window or device it's in. That one stops
// when our agent says it's over.
export const end = (call) => Promise.all([
  send(call, { hangup: { id: call.id } }),
  calls({ end: { id: call.id, how: call.up ? 'talked' : call.dir === 'out' ? 'unanswered' : 'missed' } }),
]);
