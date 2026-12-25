// Keeps the screen on during a call, so a phone doesn't lock in the middle of it.
// The browser lets go of this whenever the page is out of sight, so it's asked
// for again when it's back.

let want = false;
let asking = false;
let lock = null;

async function take() {
  if (!want || lock || asking || document.hidden || !navigator.wakeLock) return;
  asking = true;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.onrelease = () => { lock = null; };
    if (!want) lock.release();
  } catch {} // on low battery it may say no
  asking = false;
}
document.addEventListener('visibilitychange', take);

export function awake(yes) {
  want = yes;
  if (yes) take();
  else lock?.release().catch(() => {});
}
