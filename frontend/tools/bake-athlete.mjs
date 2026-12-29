// Turns Microsoft Rocketbox avatars (MIT licence, see static/THIRD_PARTY.txt) into the small files the app uses.
// Run with 'npm run athlete -- <folder with the original files>'. Then run bake-textures.py on the same folder.
import fs from 'node:fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

const RAW = process.argv[2], OUT = new URL('../src/', import.meta.url);
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(v) {}, style: {} }) };
THREE.TextureLoader.prototype.load = () => new THREE.Texture(); console.warn = () => {};
const load = f => { const b = fs.readFileSync(`${RAW}/${f}.fbx`), o = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); o.updateMatrixWorld(true); return o; };

// The app moves 22 bones. Fingers and the face follow the hand and the head.
const SIDES = ['L', 'R'], BONES = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...SIDES.flatMap(s => ['Clavicle', 'UpperArm', 'Forearm', 'Hand'].map(n => `${s}_${n}`)), ...SIDES.flatMap(s => ['Thigh', 'Calf', 'Foot', 'Toe0'].map(n => `${s}_${n}`))];
const short = n => n.replace(/^Bip01_?/, ''), named = o => { const m = {}; o.traverse(b => { if (b.isBone) m[short(b.name)] ??= b; }); return m; };
const body = load('Sports_Male_03'), bind = named(body), q = o => o.getWorldQuaternion(new THREE.Quaternion()), p = o => o.getWorldPosition(new THREE.Vector3());
const parent = n => { let b = bind[n].parent; while (b && !BONES.includes(short(b.name))) b = b.parent; return b ? BONES.indexOf(short(b.name)) : -1; };
const bones = BONES.map(n => ({ name: n, parent: parent(n), at: p(bind[n]).toArray().map(v => +(v / 100).toFixed(4)) })), rest = Object.fromEntries(BONES.map(n => [n, q(bind[n])]));

// ---- movement: how far each bone has turned from the rest pose, in world directions ----
function clip(file, n, cycle) {
  const o = load(file), b = named(o), a = o.animations.reduce((x, y) => y.tracks.length > x.tracks.length ? y : x), mix = new THREE.AnimationMixer(o); mix.clipAction(a).play();
  const at = t => { mix.setTime(Math.min(a.duration - 1e-4, t)); o.updateMatrixWorld(true); }; at(0); const s0 = p(b.Pelvis); at(a.duration); const go = p(b.Pelvis).sub(s0); go.y = 0;
  let start = 0; if (cycle) { let best = -1e9; for (let i = 0; i < 120; i++) { const t = i / 120 * a.duration; at(t); const d = p(b.L_Foot).z - p(b.Pelvis).z; if (d > best) { best = d; start = t; } } }
  const quats = [], pos = [];
  for (let i = 0; i < n; i++) { const t = (start + i / n * a.duration) % a.duration; at(t); const c = p(b.Pelvis).sub(s0).addScaledVector(go, -t / a.duration); pos.push(c.x / 100, (p(b.Pelvis).y - p(bind.Pelvis).y) / 100, cycle ? c.z / 100 : c.z / 100);
    for (const k of BONES) quats.push(...q(b[k]).multiply(rest[k].clone().invert()).normalize().toArray()); }
  console.log(file, a.duration.toFixed(2), 's, moves', (go.z / 100).toFixed(2), 'm', go.x.toFixed(1)); if (!cycle) { at(0); fingers = b; }
  return { frames: n, seconds: +a.duration.toFixed(3), stride: +(go.z / 100).toFixed(3), quats, pos };
}
let fingers; const clips = { walk: clip('m_walk_neutral.max', 32, true), run: clip('m_run_neutral.max', 28, true), idle: clip('m_idle_neutral_01.max', 140, false) };

// ---- shape ----
const PART = { skin: 0, shirt: 1, sleeve: 2, shorts: 3, socks: 4, boots: 5, head: 6, eye: 7, hair: 8 };
const kitPart = (u, y) => u.y < 0.31 && (u.x < 0.32 || u.x > 0.68) ? (u.y > 0.205 && y < 65 && (u.x < 0.28 || u.x > 0.72) ? 'skin' : 'shorts') : null;
function shape(o, wanted) { // one welded mesh of the wanted materials, with the fingers relaxed
  let mesh; o.traverse(m => { if (m.isMesh) mesh = m; }); const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), { position: P, normal: N, uv: U, skinIndex: I, skinWeight: W } = g.attributes, mats = [].concat(mesh.material), B = mesh.skeleton.bones, mine = named(o);
  const move = B.map(b => { const n = short(b.name); if (!/Finger/.test(n)) return null; const chain = []; for (let k = b; /Finger/.test(k.name); k = k.parent) chain.unshift(k); // turn each finger joint as in the resting clip
    let m = chain[0].parent.matrixWorld.clone(); for (const k of chain) m.multiply(new THREE.Matrix4().compose(k.position, fingers[short(k.name)].quaternion, k.scale)); return m.multiply(b.matrixWorld.clone().invert()); });
  const to = B.map(b => { let k = b; while (k && !BONES.includes(short(k.name))) k = k.parent; return k?.isBone ? BONES.indexOf(short(k.name)) : 0; });
  // cloth islands by where they sit in the texture and on the body
  const out = { pos: [], nor: [], uv: [], part: [], bone: [], weight: [], idx: [] }, seen = new Map(), v = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3();
  for (const gr of g.groups) { const mat = mats[gr.materialIndex].name.split('_')[1]; if (!wanted.includes(mat)) continue;
    for (let i = gr.start; i < gr.start + gr.count; i += 3) {
      const c = new THREE.Vector2(), at = new THREE.Vector3(); for (let j = 0; j < 3; j++) { c.x += U.getX(i + j) / 3; c.y += (1 - U.getY(i + j)) / 3; at.add(v.fromBufferAttribute(P, i + j).divideScalar(3)); }
      let part; if (mat === 'opacity') part = 'hair'; else if (mat === 'head') part = c.x > 0.2 && c.x < 0.325 && c.y > 0.87 ? 'eye' : 'head';
      else if (at.y < 15.5 && c.y > 0.7) part = 'boots'; else if (at.y < 45 && c.y > 0.3) part = 'socks'; else if (c.y > 0.61 && Math.abs(at.x) > 28) part = 'skin'; else if (Math.abs(at.x) > 29 || ((c.x < 0.396 || c.x > 0.604) && c.y > 0.3 && at.y > 118)) part = 'sleeve'; else part = kitPart(c, at.y) || 'shirt';
      for (let j = 0; j < 3; j++) { const k = i + j, key = [P.getX(k).toFixed(2), P.getY(k).toFixed(2), P.getZ(k).toFixed(2), U.getX(k).toFixed(4), U.getY(k).toFixed(4), N.getX(k).toFixed(1), N.getY(k).toFixed(1), N.getZ(k).toFixed(1), part].join(); let id = seen.get(key);
        if (id === undefined) { seen.set(key, id = out.part.length); v.set(0, 0, 0); n.set(0, 0, 0); const sum = new Map(); let total = 0; for (let w = 0; w < 4; w++) total += W.getComponent(k, w);
          for (let w = 0; w < 4; w++) { const x = W.getComponent(k, w) / total; if (!x) continue; const b = I.getComponent(k, w), m = move[b]; t.fromBufferAttribute(P, k); if (m) t.applyMatrix4(m); v.addScaledVector(t, x); t.fromBufferAttribute(N, k); if (m) t.transformDirection(m); n.addScaledVector(t, x); sum.set(to[b], (sum.get(to[b]) || 0) + x); }
          n.normalize(); out.pos.push(v.x / 100, v.y / 100, v.z / 100); out.nor.push(n.x, n.y, n.z); out.uv.push(U.getX(k), 1 - U.getY(k)); out.part.push(PART[part]);
          const L = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), s = L.reduce((a, b) => a + b[1], 0); while (L.length < 4) L.push([0, 0]); const w = L.map(x => Math.round(x[1] / s * 255)); w[0] += 255 - w.reduce((a, b) => a + b); out.bone.push(...L.map(x => x[0])); out.weight.push(...w); }
        out.idx.push(id); } } }
  if (wanted.includes('head')) neck(out); return out;
}
// These heads were made for other collars, so carry the bottom edge of each neck down inside the football shirt
function neck(m) {
  const key = i => [0, 1, 2].map(a => Math.round(m.pos[i * 3 + a] * 4000)).join(), uses = new Map(), edges = []; for (let i = 0; i < m.idx.length; i += 3) for (let j = 0; j < 3; j++) { const a = m.idx[i + j], b = m.idx[i + (j + 1) % 3], k = [key(a), key(b)].sort().join('|'); uses.set(k, (uses.get(k) || 0) + 1); edges.push([a, b, k]); }
  const low = new Map(), copy = i => { if (!low.has(i)) { low.set(i, m.part.length); const [x, y, z] = m.pos.slice(i * 3, i * 3 + 3), r = Math.hypot(x, z + 0.02) || 1; m.pos.push(x + x / r * 0.012, y - 0.06, z + (z + 0.02) / r * 0.012); m.nor.push(...m.nor.slice(i * 3, i * 3 + 3)); m.uv.push(...m.uv.slice(i * 2, i * 2 + 2)); m.part.push(m.part[i]); m.bone.push(...m.bone.slice(i * 4, i * 4 + 4)); m.weight.push(...m.weight.slice(i * 4, i * 4 + 4)); } return low.get(i); };
  let n = 0; for (const [a, b, k] of edges) if (uses.get(k) === 1 && m.part[a] === PART.head && m.pos[a * 3 + 1] < 1.575 && m.pos[b * 3 + 1] < 1.575) { m.idx.push(b, a, copy(a), b, copy(a), copy(b)); n++; } console.log('neck edges', n);
}
// Soft contact shadow for each point: the share of the sky it can see, tested with rays against the whole figure
function shade(m, solid, rays = 56) {
  const T = solid.flatMap(s => { const L = []; for (let i = 0; i < s.idx.length; i += 3) { if (s.part[s.idx[i]] === PART.hair) continue; L.push([0, 1, 2].map(j => s.pos.slice(s.idx[i + j] * 3, s.idx[i + j] * 3 + 3))); } return L; });
  const size = 0.05, grid = new Map(), cell = (x, y, z) => (Math.floor(x / size) + 64) * 65536 + (Math.floor(y / size) + 64) * 256 + Math.floor(z / size) + 64, far = 0.4;
  T.forEach((t, i) => { const lo = [0, 1, 2].map(a => Math.floor(Math.min(t[0][a], t[1][a], t[2][a]) / size)), hi = [0, 1, 2].map(a => Math.floor(Math.max(t[0][a], t[1][a], t[2][a]) / size)); for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = cell((x + 0.5) * size, (y + 0.5) * size, (z + 0.5) * size); grid.has(k) ? grid.get(k).push(i) : grid.set(k, [i]); } });
  const hit = (o, d, t) => { const [A, B, C] = t, e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], a = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2]; if (Math.abs(a) < 1e-12) return false; const f = 1 / a, s = [o[0] - A[0], o[1] - A[1], o[2] - A[2]], u = f * (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]); if (u < 0 || u > 1) return false; const c = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = f * (d[0] * c[0] + d[1] * c[1] + d[2] * c[2]); if (v < 0 || u + v > 1) return false; const r = f * (e2[0] * c[0] + e2[1] * c[1] + e2[2] * c[2]); return r > 0.002 && r < far; };
  const dirs = [...Array(rays)].map((_, i) => { const z = 1 - 2 * (i + 0.5) / rays, a = i * 2.399963, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), z, r * Math.sin(a)]; });
  return m.part.map((_, i) => { const nn = m.nor.slice(i * 3, i * 3 + 3), o = m.pos.slice(i * 3, i * 3 + 3).map((x, a) => x + nn[a] * 0.004); let open = 0, all = 0;
    for (const d of dirs) { const c = d[0] * nn[0] + d[1] * nn[1] + d[2] * nn[2]; if (c < 0.05) continue; all += c; let blocked = false; const tried = new Set(); for (let s = 0; s < far && !blocked; s += size * 0.45) { const L = grid.get(cell(o[0] + d[0] * s, o[1] + d[1] * s, o[2] + d[2] * s)); if (L) for (const k of L) { if (tried.has(k)) continue; tried.add(k); if (hit(o, d, T[k])) { blocked = true; break; } } } if (!blocked) open += c; }
    return Math.round(255 * open / all); });
}

const HEADS = ['Sports_Male_02', 'Sports_Male_03', 'Male_Adult_10', 'Male_Adult_12'], kit = shape(body, ['body']), heads = HEADS.map(f => shape(load(f), ['head', 'opacity']));
const meshes = [kit, ...heads]; meshes.forEach((m, i) => { m.ao = shade(m, i ? [kit, m] : [kit, heads[0]]); console.log(i ? HEADS[i - 1] : 'body', m.part.length, 'points', m.idx.length / 3, 'triangles', Object.entries(PART).map(([n, k]) => [n, m.part.filter(x => x === k).length]).filter(x => x[1]).join(' ')); });

const chunks = []; let offset = 0; const put = a => { const pad = (4 - offset % 4) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; } const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), at = offset; chunks.push(b); offset += b.length; return at; };
const short16 = a => Int16Array.from(a, v => Math.round(Math.max(-1, Math.min(1, v)) * 32767));
const info = { bones, meshes: meshes.map(m => ({ points: m.part.length, corners: m.idx.length, pos: put(Int16Array.from(m.pos, v => Math.round(v * 16000))), nor: put(Int8Array.from(m.nor.flatMap((v, i) => i % 3 === 2 ? [Math.round(v * 127), 0] : [Math.round(v * 127)]))), uv: put(Uint16Array.from(m.uv, v => Math.round(Math.max(0, Math.min(1, v)) * 65535))), part: put(Uint8Array.from(m.part.flatMap((v, i) => [v, m.ao[i]]))), bone: put(Uint8Array.from(m.bone)), weight: put(Uint8Array.from(m.weight)), idx: put(Uint16Array.from(m.idx)) })),
  clips: Object.fromEntries(Object.entries(clips).map(([n, c]) => [n, { frames: c.frames, seconds: c.seconds, stride: c.stride, quats: put(short16(c.quats)), pos: put(short16(c.pos)) }])) };
fs.writeFileSync(new URL('athlete.bin', OUT), Buffer.concat(chunks)); fs.writeFileSync(new URL('athlete.json', OUT), JSON.stringify(info)); console.log(Math.round(offset / 1024), 'KB');
