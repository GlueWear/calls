// Finds the person in each picture (person.js), and blurs the rest. A picture comes
// in as a stream of them or one at a time, and goes back the same way: see blur.js.

import { PERSON } from './person.js';

const lost = (e) => { console.warn('Blur stopped:', e); postMessage({ lost: true }); };
onunhandledrejection = (e) => lost(e.reason);

// what comes while we're still starting
const early = [];
onmessage = ({ data }) => early.push(data);

const SIZE = 256; // what the person-finder looks at, either way
const SMALL = 320; // the blurred part is worked out this big

const { instance: { exports: finder } } = await WebAssembly.instantiate(Uint8Array.from(atob(PERSON), (c) => c.charCodeAt(0)), {});
finder._initialize?.();
finder.start();
const input = new Uint8Array(finder.memory.buffer, finder.input(), SIZE * SIZE * 4);
const found = new Uint8Array(finder.memory.buffer, finder.output(), SIZE * SIZE);
const person = new Uint8Array(SIZE * SIZE); // found, steadied from one picture to the next
let any = false;
const little = new OffscreenCanvas(SIZE, SIZE).getContext('2d', { willReadFrequently: true, alpha: false });

const canvas = new OffscreenCanvas(16, 16);
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
if (!gl) throw new Error('no webgl2');

const VERTEX = `#version 300 es
out vec2 at; uniform float flip;
void main() { vec2 p = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.); at = flip > 0. ? vec2(p.x, 1. - p.y) : p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
const HEAD = `#version 300 es
precision highp float; in vec2 at; out vec4 color; uniform sampler2D a, b, c; uniform vec2 by;
`;
// what's behind, smaller, with the person left out so they don't smear into it
const BEHIND = `${HEAD}void main() {
  vec3 s = vec3(0.); for (int i = 0; i < 4; i++) s += texture(a, at + by * vec2(i % 2 == 0 ? -1. : 1., i < 2 ? -1. : 1.)).rgb;
  float w = max(.02, 1. - smoothstep(.1, .5, texture(b, at).r)); color = vec4(s / 4. * w, w);
}`;
const BLUR = `${HEAD}void main() {
  vec4 s = vec4(0.); float t = 0.;
  for (int i = -14; i <= 14; i++) { float w = exp(-float(i * i) / 98.); s += texture(a, at + by * float(i)) * w; t += w; }
  color = s / t;
}`;
const BOTH = `${HEAD}void main() {
  vec4 s = texture(b, at); color = vec4(mix(s.rgb / max(s.a, .004), texture(a, at).rgb, smoothstep(.35, .7, texture(c, at).r)), 1.);
}`;

function program(text) {
  const p = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, text]]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'no program');
  gl.useProgram(p);
  ['a', 'b', 'c'].forEach((name, i) => gl.uniform1i(gl.getUniformLocation(p, name), i));
  return { p, by: gl.getUniformLocation(p, 'by'), flip: gl.getUniformLocation(p, 'flip') };
}
const [behind, blur, both] = [BEHIND, BLUR, BOTH].map(program);

function texture() {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return t;
}
const whole = texture();
const mask = texture();
const rooms = [0, 1].map(() => ({ t: texture(), f: gl.createFramebuffer() }));
let w = 0;
let h = 0;
let sw = 0;
let sh = 0;
function fit(width, height) {
  if (w === width && h === height) return;
  [w, h] = [width, height];
  any = false;
  Object.assign(canvas, { width: w, height: h });
  const less = Math.min(1, SMALL / Math.max(w, h));
  [sw, sh] = [Math.max(1, Math.round(w * less)), Math.max(1, Math.round(h * less))];
  for (const { t, f } of rooms) {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  }
}

function pass({ p, by, flip }, to, from, x = 0, y = 0) {
  gl.useProgram(p);
  gl.bindFramebuffer(gl.FRAMEBUFFER, to?.f ?? null);
  gl.viewport(0, 0, to ? sw : w, to ? sh : h);
  gl.uniform2f(by, x, y);
  gl.uniform1f(flip, to ? 0 : 1);
  from.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function paint(picture, width, height) {
  little.drawImage(picture, 0, 0, SIZE, SIZE);
  input.set(little.getImageData(0, 0, SIZE, SIZE).data);
  finder.find();
  // small changes are eased in, so edges don't shimmer. Big ones are at once
  if (any && w === width && h === height) {
    for (let i = 0; i < person.length; i++) {
      const by = found[i] - person[i];
      person[i] += by * Math.min(1, 0.35 + Math.abs(by) / 160);
    }
  } else person.set(found);
  fit(width, height);
  any = true;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, mask);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, SIZE, SIZE, 0, gl.RED, gl.UNSIGNED_BYTE, person);
  gl.bindTexture(gl.TEXTURE_2D, whole);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  const [one, two] = rooms;
  pass(behind, one, [whole, mask], 1 / w, 1 / h);
  for (let i = 0; i < 2; i++) {
    pass(blur, two, [one.t], 1 / sw, 0);
    pass(blur, one, [two.t], 0, 1 / sh);
  }
  pass(both, null, [whole, one.t, mask]);
  if (gl.isContextLost() || gl.getError()) throw new Error('lost the graphics');
}

async function stream(readable, writable) {
  const from = readable.getReader();
  const to = writable.getWriter();
  let told = false;
  for (;;) {
    const { value: frame, done } = await from.read();
    if (done) return;
    let made;
    try {
      paint(frame, frame.displayWidth, frame.displayHeight);
      made = new VideoFrame(canvas, { timestamp: frame.timestamp, alpha: 'discard' });
    } finally { frame.close(); }
    await to.write(made);
    if (!told) postMessage({ ready: true });
    told = true;
  }
}

const take = ({ readable, writable, picture }) => {
  if (readable) return void stream(readable, writable).catch(lost);
  try {
    paint(picture, picture.width, picture.height);
    picture.close();
    const made = canvas.transferToImageBitmap();
    postMessage({ picture: made }, [made]);
  } catch (e) { lost(e); }
};
onmessage = ({ data }) => take(data);
early.forEach(take);
