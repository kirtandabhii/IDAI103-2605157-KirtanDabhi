// One footballer: a real modelled person on a skeleton, dressed in any kit and moved by recorded walking and running.
// The people and movements come from Microsoft Rocketbox (MIT licence, see static/THIRD_PARTY.txt).
import * as THREE from 'three';
import bytes from './athlete.bin';
import info from './athlete.json';
import tones from './athlete/tones.json';
import body from './athlete/body.webp';
import skin from './athlete/skin.webp';
import face0 from './athlete/face0.webp';
import face1 from './athlete/face1.webp';
import face2 from './athlete/face2.webp';
import face3 from './athlete/face3.webp';
import face0n from './athlete/face0n.webp';
import face1n from './athlete/face1n.webp';
import face2n from './athlete/face2n.webp';
import face3n from './athlete/face3n.webp';
import hair1 from './athlete/hair1.webp';
import hair2 from './athlete/hair2.webp';

const N = info.bones.length, buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), at = Object.fromEntries(info.bones.map((b, i) => [b.name, i]));
const clips = Object.fromEntries(Object.entries(info.clips).map(([n, c]) => { const read = (o, l) => Float32Array.from(new Int16Array(buffer, o, l), v => v / 32767); return [n, { ...c, quats: read(c.quats, c.frames * N * 4), pos: read(c.pos, c.frames * 3) }]; }));

// ---- textures, unpacked once and shared by everyone ----
const shared = { map: { value: null }, skin: { value: null }, faces: [0, 1, 2, 3].map(() => ({ value: null })), bumps: [0, 1, 2, 3].map(() => ({ value: null })), hair: [0, 1, 2, 3].map(() => ({ value: null })) };
async function pixels(src) {
  const im = new Image(); await new Promise((ok, no) => { im.onload = ok; im.onerror = () => no(Error('A player picture did not load')); im.src = src; }); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); return g.getImageData(0, 0, c.width, c.height);
}
function texture(data, size, colour) { const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; if (colour) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }
const plane = (im, k, size, to, channel) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) to[(y * size + x) * 4 + channel] = im.data[(y * im.width + x + k * size) * 4]; };
async function unpack() {
  const [b, s, ...rest] = await Promise.all([body, skin, face0, face1, face2, face3, face0n, face1n, face2n, face3n, hair1, hair2].map(pixels));
  const map = new Uint8Array(b.height * b.height * 4), tint = new Uint8Array(s.data.buffer); for (let i = 0; i < 4; i++) plane(b, i, b.height, map, i); plane(b, 4, b.height, tint, 3);
  shared.map.value = texture(map, b.height); shared.skin.value = texture(tint, s.height, true);
  for (let i = 0; i < 4; i++) { const f = rest[i], n = rest[4 + i], d = new Uint8Array(n.height * n.height * 4); plane(n, 0, n.height, d, 0); plane(n, 1, n.height, d, 1); shared.faces[i].value = texture(new Uint8Array(f.data.buffer), f.height, true); shared.bumps[i].value = texture(d, n.height); }
  for (const [i, h] of [[1, rest[8]], [2, rest[9]]]) shared.hair[i].value = texture(new Uint8Array(h.data.buffer), h.height, true);
}
let loading; export const ready = () => loading ??= unpack();

// ---- shapes: one body, four heads ----
const shapes = [];
function geometry(head) {
  if (shapes[head]) return shapes[head];
  const parts = [info.meshes[0], info.meshes[head + 1]], total = parts.reduce((t, m) => t + m.points, 0), g = new THREE.BufferGeometry();
  const join = (Type, name, size, length = total) => { const a = new Type(length * size); let o = 0; for (const m of parts) { const n = name === 'idx' ? m.corners : m.points * size; a.set(new Type(buffer, m[name], n), o); o += n; } return a; };
  const pos = Float32Array.from(join(Int16Array, 'pos', 3), v => v / 16000), idx = join(Uint16Array, 'idx', 1, parts[0].corners + parts[1].corners); for (let i = parts[0].corners; i < idx.length; i++) idx[i] += parts[0].points;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(join(Int8Array, 'nor', 4), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(join(Uint16Array, 'uv', 2), 2, true));
  g.setAttribute('part', new THREE.BufferAttribute(join(Uint8Array, 'part', 2), 2)); g.setAttribute('skinIndex', new THREE.BufferAttribute(join(Uint8Array, 'bone', 4), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(join(Uint8Array, 'weight', 4), 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.6); return shapes[head] = g;
}

const numbers = new Map();
function numberMap(text) { // red: the figure, green: its outline
  if (!numbers.has(text)) {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.globalCompositeOperation = 'lighter';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.font = '800 205px Archivo, "Arial Narrow", Impact, sans-serif'; g.lineWidth = 24; g.strokeStyle = g.fillStyle = '#0f0'; g.strokeText(text, 128, 138); g.fillText(text, 128, 138); g.fillStyle = '#f00'; g.fillText(text, 128, 138);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 8; numbers.set(text, t);
  }
  return numbers.get(text);
}

const BOOTS = ['#f4f4f0', '#1b1c1f', '#ff5a36', '#d9f24a', '#2f6bff'], WHO = [3, 0, 1, 2, 3, 1, 0], HAIRS = [[1, 1, 1], [0.6, 0.55, 0.5], [1.5, 1.25, 1]];
const luminance = c => { const k = new THREE.Color(c); return 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b; };
const POINT = 'attribute vec2 part; varying vec2 vPart; varying vec2 vMap; varying vec3 vRest; varying vec3 vRestN;';

function material({ kit, seed, number, head }) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0, side: THREE.DoubleSide }), col = c => new THREE.Color(c), [ink, line] = Math.max(luminance(kit.shirt), kit.pattern === 'plain' ? 0 : luminance(kit.trim)) > 0.35 ? ['#101214', '#ffffff'] : ['#ffffff', '#101214'];
  const u = { uMap: shared.map, uSkin: shared.skin, uFace: shared.faces[head], uBump: shared.bumps[head], uHair: shared.hair[head], uShirt: { value: col(kit.shirt) }, uShorts: { value: col(kit.shorts) }, uSocks: { value: col(kit.socks) }, uTrim: { value: col(kit.trim) }, uBoots: { value: col(BOOTS[seed % 5]) },
    uTone: { value: new THREE.Vector3(...tones[head]) }, uHairTone: { value: new THREE.Vector3(...HAIRS[head === 0 ? seed % 3 : 0]) }, uWarm: { value: new THREE.Vector3(...(head === 2 ? [1, 0.93, 1.2] : [1, 1, 1])) }, uHairy: { value: head === 3 ? 0.024 : 0.13 }, uPattern: { value: { plain: 0, stripes: 1, hoops: 2, sash: 3 }[kit.pattern] || 0 }, uNumber: { value: numberMap(String(number)) }, uInk: { value: col(ink) }, uLine: { value: col(kit.pattern === 'plain' ? kit.shirt : line) } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + POINT).replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = part; vMap = uv; vRest = position; vRestN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D uMap, uSkin, uFace, uBump, uHair, uNumber; uniform vec3 uShirt, uShorts, uSocks, uTrim, uBoots, uInk, uLine, uTone, uHairTone, uWarm; uniform float uPattern, uHairy;
      varying vec2 vPart; varying vec2 vMap; varying vec3 vRest; varying vec3 vRestN;
      float edge(float d){ return smoothstep(.75, -.75, d / fwidth(d)); }
      vec3 bump(vec2 xy, vec3 n){ // lean the surface by the stored fold direction
        vec3 p0 = dFdx(-vViewPosition), p1 = dFdy(-vViewPosition); vec2 t0 = dFdx(vMap), t1 = dFdy(vMap); vec3 a = cross(p1, n), b = cross(n, p0), T = a * t0.x + b * t1.x, B = a * t0.y + b * t1.y; float d = max(dot(T, T), dot(B, B)), k = d == 0. ? 0. : inversesqrt(d);
        return normalize(T * k * xy.x + B * k * xy.y + n * sqrt(max(.05, 1. - dot(xy, xy)))); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      int pt = int(vPart.x + .5); vec3 c; vec4 folds = texture2D(uMap, vMap); vec2 lean = (folds.xy - .5) * 2.; float rough = .82, cloth = 0., r = 0.;
      if (pt == 6 || pt == 7) {
        c = texture2D(uFace, vMap).rgb * uWarm; lean = (texture2D(uBump, vMap).xy - .5) * 2.; float hairy = smoothstep(uHairy, uHairy * .4, dot(c, vec3(.3, .6, .1))) * step(1.6, vRest.y); c *= mix(vec3(1.), uHairTone * 1.5, hairy); rough = pt == 7 ? .12 : mix(.56, .85, hairy);
      } else if (pt == 8) {
        vec4 h = texture2D(uHair, vMap); if (h.a < .42) discard; c = h.rgb * 1.5; lean = vec2(0.); rough = .92;
      } else if (pt == 0) { c = texture2D(uSkin, vMap).rgb * uTone * uWarm; rough = .6; }
      else if (pt == 5) { c = texture2D(uSkin, vMap).rgb; c = vRest.y < .02 ? c * .25 : c * uBoots * 1.25; rough = .34; }
      else {
        cloth = 1.; c = pt == 3 ? uShorts : pt == 4 ? uSocks : uShirt; float panel = texture2D(uSkin, vMap).a;
        if (pt == 1) {
          if (uPattern > .5 && uPattern < 1.5) c = mix(c, uTrim, panel * edge(abs(fract((vMap.x - .5) / .07 + .5) - .5) - .25));
          else if (uPattern > 1.5 && uPattern < 2.5) c = mix(c, uTrim, panel * edge(abs(fract(vRest.y / .16) - .5) - .25));
          else if (uPattern > 2.5) c = mix(c, uTrim, panel * edge(abs(vRest.x * .75 * sign(vRestN.z) + (vRest.y - 1.24) * .55) - .06));
          bool back = vRestN.z < 0.; vec2 q = back ? vec2(-vRest.x / .29 + .5, (vRest.y - 1.12) / .3) : vec2(vRest.x / .1 + .5, (vRest.y - 1.24) / .105);
          vec2 k = textureGrad(uNumber, q, dFdx(vRest.xy) / (back ? .29 : .1), dFdy(vRest.xy) / (back ? .29 : .1)).rg * step(abs(q.x - .5), .49) * step(abs(q.y - .5), .49) * step(.1, abs(vRestN.z)); c = mix(mix(c, uLine, k.g), uInk, k.r);
        }
        c = mix(c, uTrim, smoothstep(.5 - fwidth(folds.a) * .7 - .02, .5 + fwidth(folds.a) * .7 + .02, folds.a)); vec2 w = vMap * 620.; float near = smoothstep(.9, .2, fwidth(w.x)); c *= 1. - near * .1 * (.5 + .5 * sin(w.x * 6.283) * sin(w.y * 6.283)); // the knit, only close up
      }
      float open = vPart.y / 255.; c *= mix(.42, 1., smoothstep(.0, .8, open)); if (pt < 6) c *= mix(1., folds.b * 1.18, pt == 0 ? .35 : pt == 5 ? .5 : .85);
      if (!gl_FrontFacing && cloth > .5) c *= .4;
      rough = min(1., rough + min(.5, length(fwidth(lean)) * 1.5)); diffuseColor.rgb = c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <normal_fragment_maps>', 'normal = bump(vec2(lean.x, -lean.y) * FOLD * (gl_FrontFacing ? 1. : -1.), normal);')
      .replace('void main() {', '#define FOLD 1.\nvoid main() {');
  };
  m.customProgramCacheKey = () => 'footballer';
  return m;
}
// Hair strands must also be cut out of the shadow
const depths = [0, 1, 2, 3].map(() => null);
function depth(head) {
  if (!shared.hair[head] || head === 0 || head === 3) return undefined; if (depths[head]) return depths[head];
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = s => { s.uniforms.uHair = shared.hair[head]; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 part; varying vec2 vPart; varying vec2 vMap;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = part; vMap = uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uHair; varying vec2 vPart; varying vec2 vMap;').replace('void main() {', 'void main() { if (vPart.x > 7.5 && texture2D(uHair, vMap).a < .4) discard;'); };
  m.customProgramCacheKey = () => 'footballer-shadow'; return depths[head] = m;
}

// ---- movement ----
const Q = () => new THREE.Quaternion(), mix = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const frame = (clip, t, out, root) => { // the pose at t (0 to 1) of a looping clip
  const f = ((t % 1) + 1) % 1 * clip.frames, a = Math.floor(f) % clip.frames, b = (a + 1) % clip.frames, k = f - Math.floor(f);
  for (let i = 0; i < N; i++) out[i].fromArray(clip.quats, (a * N + i) * 4).slerp(tmp.fromArray(clip.quats, (b * N + i) * 4), k);
  return root.fromArray(clip.pos, a * 3).lerp(vec.fromArray(clip.pos, b * 3), k); };
const tmp = Q(), turn = Q(), vec = new THREE.Vector3(), foot = new THREE.Vector3(), offsets = info.bones.map(b => new THREE.Vector3().fromArray(b.at).sub(new THREE.Vector3().fromArray(b.parent < 0 ? [0, 0, 0] : info.bones[b.parent].at)));
const SETS = [0, 1].map(() => Array.from({ length: N }, Q)), [now, other] = SETS, root = new THREE.Vector3(), root2 = new THREE.Vector3();
const ankle = (q, s) => foot.copy(offsets[at[s + '_Calf']]).applyQuaternion(q[at[s + '_Thigh']]).y + vec.copy(offsets[at[s + '_Foot']]).applyQuaternion(q[at[s + '_Calf']]).y;
const add = (name, axis, angle) => { if (angle) now[at[name]].premultiply(turn.setFromAxisAngle(axis, angle)); };
// How each stance changes the resting clip. Angles in radians: hip, knee, legs apart, body forward, arms forward, arms out, elbows
const STANCE = { stand: null, ready: { hip: 0.5, knee: 0.42, apart: 0.12, bend: 0.38, arm: 0.12, out: 0.12, elbow: 0.95 }, keeper: { hip: 0.62, knee: 0.5, apart: 0.24, bend: 0.42, arm: 0.35, out: 0.42, elbow: 1.05 }, carry: { hip: 0.3, knee: 0.28, apart: 0.05, bend: 0.2, arm: 0.05, out: 0.22, elbow: 0.7, step: 0.24 } };

// A soft dark patch under each boot, so feet sit on the grass
const patch = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), dark = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; void main(){ float d = max(0., 1. - dot(u, u)); gl_FragColor = vec4(0., 0., 0., pow(d, 1.5) * .72); }' });

export class Athlete {
  constructor({ kit, seed = 0, number = 8 }) {
    const head = this.head = WHO[seed % 7]; ready();
    this.bones = info.bones.map(b => { const o = new THREE.Bone(); o.name = b.name; return o; }); info.bones.forEach((b, i) => { this.bones[i].position.copy(offsets[i]); if (b.parent >= 0) this.bones[b.parent].add(this.bones[i]); });
    this.group = new THREE.Group(); this.man = new THREE.Group(); this.group.add(this.man); this.man.add(this.bones[0]); this.material = material({ kit, seed, number, head }); this.man.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones); const m = this.mesh = new THREE.SkinnedMesh(geometry(head), this.material); m.bind(this.skeleton, new THREE.Matrix4()); m.customDepthMaterial = depth(head); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.man.add(m); this.under = ['L', 'R'].map(() => { const s = new THREE.Mesh(patch, dark); s.frustumCulled = false; s.renderOrder = 1; this.man.add(s); return s; });
    this.seed = seed; this.phase = seed * 0.37 % 1; const tall = 0.97 + (seed * 13 % 7) * 0.011, wide = tall * (0.97 + (seed * 5 % 4) * 0.02); this.man.scale.set(wide, tall, wide); this.pose({});
  }

  // speed in metres a second, stance when still, look = angle of the head from the body
  pose({ speed = 0, stance = 'stand', time = 0, look = 0, phase = this.phase, kick = null, reach = 0, joy = 0 }) {
    const going = clamp((speed - 0.1) / 0.6), run = clamp((speed - 1.7) / 1.5), idle = clips.idle;
    if (going < 1) { // still: breathing and shifting weight, plus the stance
      frame(idle, time / idle.seconds + this.seed * 0.173, now, root); const s = STANCE[stance];
      if (s) {
        const before = Math.min(ankle(now, 'L'), ankle(now, 'R')); let k = 1; const sway = Math.sin(time * 1.7 + this.seed) * 0.03, step = s.step ? (this.seed % 2 ? 1 : -1) * s.step : 0;
        for (const n of ['L', 'R']) { k = n === 'L' ? 1 : -1; add(n + '_Thigh', X, -s.hip - step * k + sway); add(n + '_Calf', X, s.knee - step * k * 0.3 - sway); for (const b of ['_Thigh', '_Calf']) add(n + b, Z, k * s.apart);
          add(n + '_Clavicle', X, s.bend); add(n + '_UpperArm', X, s.bend * 0.4 - s.arm + sway); add(n + '_UpperArm', Z, k * s.out); add(n + '_Forearm', X, -s.elbow + sway * 2); add(n + '_Hand', X, -s.elbow); add(n + '_Forearm', Y, -k * 0.25); add(n + '_Hand', Y, -k * 0.25); }
        [['Pelvis', 0.45], ['Spine', 0.7], ['Spine1', 0.9], ['Spine2', 1], ['Neck', 0.55], ['Head', 0.12]].forEach(([n, w]) => add(n, X, s.bend * w));
        for (let i = 0; i < 4; i++) { const l = ankle(now, 'L'), g = ankle(now, 'R'), up = l > g ? 'L' : 'R', d = Math.min(0.12, Math.abs(l - g) * 1.6); add(up + '_Thigh', X, d); add(up + '_Calf', X, -d); } // both feet on the ground
        root.y += before - Math.min(ankle(now, 'L'), ankle(now, 'R')); root.z -= s.bend * 0.12;
      }
    }
    if (going > 0) {
      const to = going < 1 ? other : now, r = going < 1 ? root2 : root; let base = to, at0 = r;
      if (run < 1) frame(clips.walk, phase, base, at0); if (run === 1) frame(clips.run, phase, base, at0); else if (run > 0) { frame(clips.run, phase, third, root3); for (let i = 0; i < N; i++) base[i].slerp(third[i], run); at0.lerp(root3, run); }
      if (going < 1) { for (let i = 0; i < N; i++) now[i].slerp(other[i], going); root.lerp(root2, going); }
      const fast = clamp((speed - 3) / 3.5) * going; if (fast) { [['Spine', 0.4], ['Spine1', 0.7], ['Spine2', 1], ['Neck', 0.6], ['Head', 0.3]].forEach(([n, w]) => add(n, X, fast * 0.2 * w)); for (const [n, c, k] of LIMBS) { vec.copy(offsets[at[c]]).applyQuaternion(now[at[n]]); add(n, X, -Math.atan2(vec.z, -vec.y) * k * fast); } } // a sprint has a longer stride than the recorded run
    }
    if (kick != null) { // right leg back, then through the ball. -1 to 1, with contact at 0
      const w = 1 - kick * kick, swing = kick < -0.25 ? 0.75 : 0.75 - 1.75 * clamp((kick + 0.25) / 0.6), bent = kick < -0.25 ? 1.5 : 1.5 - 2.2 * clamp((kick + 0.25) / 0.45); add('R_Thigh', X, swing * w); add('R_Calf', X, bent * w); add('R_Foot', X, bent * w * 0.8); add('L_UpperArm', Z, 0.7 * w); add('L_Forearm', Z, 0.7 * w);
    }
    const up = Math.max(reach * 2.6, joy * 1.35); if (up) for (const [n, k] of [['L', 1], ['R', -1]]) for (const b of ['_UpperArm', '_Forearm', '_Hand']) add(n + b, Z, k * up); // a keeper reaching, or arms out after a goal
    add('Spine2', Y, look * 0.12); add('Neck', Y, look * 0.5); add('Head', Y, look * 0.95);
    const B = this.bones; for (let i = N - 1; i >= 0; i--) { const p = info.bones[i].parent; B[i].quaternion.copy(now[i]); if (p >= 0) B[i].quaternion.premultiply(tmp.copy(now[p]).invert()); }
    B[0].position.copy(offsets[0]).add(root);
    this.under.forEach((s, i) => { const n = i ? 'R' : 'L'; foot.copy(B[0].position).add(vec.copy(offsets[at[n + '_Thigh']]).applyQuaternion(now[0])).add(vec.copy(offsets[at[n + '_Calf']]).applyQuaternion(now[at[n + '_Thigh']])).add(vec.copy(offsets[at[n + '_Foot']]).applyQuaternion(now[at[n + '_Calf']])); const lift = clamp((foot.y - 0.1) / 0.3), z = foot.z + 0.05; s.position.set(foot.x, 0.02, z); s.scale.set(0.42 + lift * 0.2, 1, 0.62); s.visible = lift < 0.7; });
  }
  // Legs turn over exactly as fast as the body moves forward, or the feet slide
  advance(speed, dt) { const run = clamp((speed - 1.7) / 1.5); this.phase = (this.phase + (speed < 0.25 ? 0 : dt * speed / mix(clips.walk.stride, clips.run.stride * (1 + clamp((speed - 3) / 3.5) * 0.4), run))) % 1; }
  dispose() { this.material.dispose(); this.skeleton.dispose(); }
}
const LIMBS = ['L', 'R'].flatMap(s => [[s + '_Thigh', s + '_Calf', 0.42], [s + '_Calf', s + '_Foot', 0.32], [s + '_UpperArm', s + '_Forearm', 0.4]]);
const third = Array.from({ length: N }, Q), root3 = new THREE.Vector3();
