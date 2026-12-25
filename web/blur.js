// BLURRING WHAT'S BEHIND YOU. It all happens on this computer: the camera's
// pictures go through blur-worker.js and only what comes out is ever shown or sent.
// If that fails there's no picture, rather than one of your room.

const START = 15000; // the longest to get going

let able;
export function canBlur() {
  if (able === undefined) {
    try {
      able = !!new OffscreenCanvas(1, 1).getContext('webgl2') && !!window.Worker
        && (direct() || ('requestVideoFrameCallback' in HTMLVideoElement.prototype && 'captureStream' in HTMLCanvasElement.prototype));
    } catch { able = false; }
  }
  return able;
}

// Chrome hands over a camera's pictures one by one, even when the page is out of
// sight. Elsewhere they're taken from a video as it plays, which stops while you're
// on another tab: the last one stays up until you're back.
const direct = () => 'MediaStreamTrackProcessor' in window && 'MediaStreamTrackGenerator' in window;

// The same camera, blurred. `source` is the real one, and done() lets go of it.
// lost() is called if it stops working later.
export async function blurred(source, lost) {
  if (!canBlur()) throw new Error('can’t blur here');
  const worker = new Worker('/apps/calls/blur-worker.js', { type: 'module' });
  const [track] = source.getVideoTracks();
  let over = false;
  let video;
  const done = () => {
    over = true;
    worker.terminate();
    if (video) video.srcObject = null;
    source.getTracks().forEach((t) => t.stop());
  };
  let stream;
  try {
    await new Promise((ready, fail) => {
      const late = setTimeout(fail, START, new Error('too slow'));
      let going = false;
      const failed = () => {
        clearTimeout(late);
        if (over) return;
        fail(new Error('blur failed'));
        if (going) { done(); stream.getTracks().forEach((t) => t.stop()); lost(stream); }
      };
      const first = () => { going = true; clearTimeout(late); ready(); };
      worker.onerror = failed;
      worker.onmessageerror = failed;
      if (direct()) {
        const { readable } = new window.MediaStreamTrackProcessor({ track, maxBufferSize: 1 });
        const out = new window.MediaStreamTrackGenerator({ kind: 'video' });
        stream = new MediaStream([out]);
        worker.onmessage = ({ data }) => { if (data.lost) failed(); else if (data.ready) first(); };
        worker.postMessage({ readable, writable: out.writable }, [readable, out.writable]);
        return;
      }
      video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, srcObject: source });
      const canvas = document.createElement('canvas');
      const pen = canvas.getContext('2d', { alpha: false });
      let busy = false;
      const next = async () => {
        if (over) return;
        video.requestVideoFrameCallback(next);
        if (busy || !video.videoWidth) return;
        busy = true;
        try {
          const picture = await createImageBitmap(video);
          if (!over) worker.postMessage({ picture }, [picture]);
        } catch { failed(); }
      };
      worker.onmessage = ({ data }) => {
        if (over) return;
        if (data.lost) return failed();
        const { picture } = data;
        if (canvas.width !== picture.width || canvas.height !== picture.height) Object.assign(canvas, { width: picture.width, height: picture.height });
        pen.drawImage(picture, 0, 0);
        picture.close();
        busy = false;
        if (!going) { stream = canvas.captureStream(); first(); }
      };
      video.requestVideoFrameCallback(next);
      video.play().catch(failed);
    });
  } catch (e) {
    done();
    throw e;
  }
  return Object.assign(stream, { source, done });
}
