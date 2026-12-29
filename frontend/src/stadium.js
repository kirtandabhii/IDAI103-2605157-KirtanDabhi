// A floodlit night stadium in real metres: turf, goals, LED boards, stands with a crowd, roof and lights.
import * as THREE from 'three';
import { drawPitch, W, L } from './pitch.js';

const rand = (seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; })(77);
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
const texture = (c, colour = true) => { const t = new THREE.CanvasTexture(c); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

// Points around a rounded rectangle, with the outward direction and the distance travelled
function loop(hw, hl, r, step = 2) {
  const out = []; let run = 0, last = null;
  const push = (x, z, nx, nz) => { if (last) run += Math.hypot(x - last[0], z - last[1]); last = [x, z]; out.push({ x, z, nx, nz, run }); };
  const line = (x0, z0, x1, z1, nx, nz) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / step); for (let i = 0; i < n; i++) push(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n, nx, nz); };
  const turn = (cx, cz, a) => { for (let i = 0; i < 10; i++) { const t = a + i / 10 * Math.PI / 2; push(cx + Math.cos(t) * r, cz + Math.sin(t) * r, Math.cos(t), Math.sin(t)); } };
  line(hw, -hl + r, hw, hl - r, 1, 0); turn(hw - r, hl - r, 0); line(hw - r, hl, -hw + r, hl, 0, 1); turn(-hw + r, hl - r, Math.PI / 2);
  line(-hw, hl - r, -hw, -hl + r, -1, 0); turn(-hw + r, -hl + r, Math.PI); line(-hw + r, -hl, hw - r, -hl, 0, -1); turn(hw - r, -hl + r, Math.PI * 1.5); push(hw, -hl + r, 1, 0);
  return out;
}
// Sweep a profile of [outwards, up] points around the loop
function sweep(path, profile, uvScale = 1) {
  const pos = [], uv = [], idx = [], m = profile.length; let along = 0;
  const rise = profile.map((p, i) => i ? (along += Math.hypot(p[0] - profile[i - 1][0], p[1] - profile[i - 1][1])) : 0);
  for (const q of path) profile.forEach((p, i) => { pos.push(q.x + q.nx * p[0], p[1], q.z + q.nz * p[0]); uv.push(q.run * uvScale, rise[i] * uvScale); });
  for (let a = 0; a < path.length - 1; a++) for (let i = 0; i < m - 1; i++) { const k = a * m + i; idx.push(k, k + 1, k + m, k + 1, k + m + 1, k + m); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export class Stadium {
  constructor(scene, { kit, name, quality = 1 }) {
    this.scene = scene; this.items = []; this.uniforms = { uTime: { value: 0 } }; this.quality = quality;
    this.#sky(); this.#turf(); this.#goals(); this.#boards(name, kit); this.#stands(kit); this.#lights();
  }
  #add(o) { this.scene.add(o); this.items.push(o); return o; }

  #sky() {
    const c = canvas(8, 512, (g, w, h) => { const f = g.createLinearGradient(0, 0, 0, h); for (const [a, k] of [[0, '#05070b'], [0.32, '#0a0f17'], [0.47, '#1a2531'], [0.52, '#22303d'], [1, '#0b0f14']]) f.addColorStop(a, k); g.fillStyle = f; g.fillRect(0, 0, w, h); });
    this.#add(new THREE.Mesh(new THREE.SphereGeometry(420, 24, 24), new THREE.MeshBasicMaterial({ map: texture(c), side: THREE.BackSide, fog: false, depthWrite: false })));
  }

  #turf() {
    const s = 20, pad = 5, lines = canvas((W + pad * 2) * s, (L + pad * 2) * s, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); drawPitch(g, pad * s, pad * s, s, { stripes: false, a: '#000', b: '#000', line: '#fff', width: 0.12 }); });
    const map = texture(lines, false), material = new THREE.MeshStandardMaterial({ roughness: 0.93, color: '#ffffff' });
    material.onBeforeCompile = sh => {
      sh.uniforms.uLines = { value: map };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vW; uniform sampler2D uLines;
        float hh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float nn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hh(i), hh(i + vec2(1,0)), f.x), mix(hh(i + vec2(0,1)), hh(i + vec2(1,1)), f.x), f.y); }`)
        .replace('#include <color_fragment>', `
        vec2 q = vW.xz; float far = length(vW - cameraPosition), near = smoothstep(26., 3., far);
        float band = smoothstep(-.12, .12, sin((q.y + ${(L / 2).toFixed(2)}) * 3.14159 / 5.25)), cross_ = smoothstep(-.1, .1, sin((q.x + ${(W / 2).toFixed(2)}) * 3.14159 / 5.67));
        vec3 view = normalize(cameraPosition - vW); float sheen = mix(.5 + .5 * view.z, .5 + .5 * view.x, .35);
        float mow = mix(band, 1. - band, smoothstep(.35, .65, sheen)) * .72 + cross_ * .28;
        vec3 grass = mix(vec3(.017, .057, .021), vec3(.025, .079, .028), mow);
        grass *= .84 + .2 * nn(q * .22) + .16 * nn(q * 1.7) + .12 * nn(q * 9.);
        float blade = nn(q * vec2(150., 46.)) * .55 + nn(q * vec2(61., 170.)) * .45; grass *= mix(1., .45 + 1.15 * blade, near * .9);
        grass = mix(grass, vec3(.07, .085, .025), smoothstep(.72, .95, nn(q * .55 + 9.)) * .16);
        vec2 luv = vec2((q.x + ${(W / 2 + pad).toFixed(1)}) / ${(W + pad * 2).toFixed(1)}, 1. - (q.y + ${(L / 2 + pad).toFixed(1)}) / ${(L + pad * 2).toFixed(1)});
        float chalk = texture2D(uLines, luv).r * step(abs(q.x), ${(W / 2 + pad).toFixed(1)}) * step(abs(q.y), ${(L / 2 + pad).toFixed(1)});
        grass = mix(grass, vec3(.62, .66, .6), chalk * (.86 - .4 * near * step(.62, blade)));
        diffuseColor.rgb = grass;`);
    };
    const turf = this.#add(new THREE.Mesh(new THREE.PlaneGeometry(W + 26, L + 26), material)); turf.rotation.x = -Math.PI / 2; turf.receiveShadow = true;
    const floor = this.#add(new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: '#0b0e11', roughness: 1 }))); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.03;
  }

  // Real blades around a player standing on the pitch
  blades(x, z) {
    if (!this.grass) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.0055, 0, 0, 0.0055, 0, 0, 0.004, 0.04, 0.006, -0.0055, 0, 0, 0.004, 0.04, 0.006, -0.002, 0.04, 0.006], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(6).fill([0, 1, 0]).flat(), 3));
      const n = Math.round(26000 * this.quality), m = this.grass = this.#add(new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), n)), o = new THREE.Object3D(), c = new THREE.Color();
      for (let i = 0; i < n; i++) { const r = 0.4 + 11 * Math.pow(rand(), 0.8), a = rand() * Math.PI * 2; o.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); o.rotation.set((rand() - 0.5) * 0.7, rand() * 6.3, 0); const k = (0.7 + rand() * 0.7) * (1 - Math.pow(r / 11.6, 4)); o.scale.set(1 + r * 0.12, k, 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.setRGB(0.03 + rand() * 0.035, 0.12 + rand() * 0.11, 0.028)); }
      m.receiveShadow = true; m.frustumCulled = false;
    }
    this.grass.position.set(x, 0, z); this.grass.visible = true;
  }

  #goals() {
    const white = new THREE.MeshStandardMaterial({ color: '#f5f6f4', roughness: 0.35 }), net = texture(canvas(64, 64, g => { g.strokeStyle = 'rgba(235,240,240,.75)'; g.lineWidth = 3; g.strokeRect(0, 0, 64, 64); }));
    net.wrapS = net.wrapT = THREE.RepeatWrapping; const nets = new THREE.MeshBasicMaterial({ map: net, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
    for (const s of [-1, 1]) {
      const g = new THREE.Group(); g.position.z = s * L / 2; g.rotation.y = s > 0 ? 0 : Math.PI;
      const bar = (a, b, r = 0.06) => { const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length() + r, 12), white); m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); m.castShadow = true; g.add(m); };
      bar([-3.72, 0, 0], [-3.72, 2.5, 0]); bar([3.72, 0, 0], [3.72, 2.5, 0]); bar([-3.72, 2.5, 0], [3.72, 2.5, 0]); for (const x of [-3.72, 3.72]) { bar([x, 0, 2], [x, 0, 0], 0.03); bar([x, 2.5, 0], [x, 2.35, 1], 0.025); }
      const sheet = (pts, u, v) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap(i => pts[i]), 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2)); g.add(new THREE.Mesh(q, nets)); };
      sheet([[-3.7, 0, 2], [3.7, 0, 2], [3.7, 2.35, 1], [-3.7, 2.35, 1]], 60, 21); sheet([[-3.7, 2.35, 1], [3.7, 2.35, 1], [3.7, 2.5, 0], [-3.7, 2.5, 0]], 60, 8);
      for (const x of [-3.7, 3.7]) sheet([[x, 0, 0], [x, 0, 2], [x, 2.35, 1], [x, 2.5, 0]], 13, 20);
      this.#add(g);
    }
  }

  #boards(name, kit) {
    const c = canvas(4096, 128, (g, w, h) => {
      g.fillStyle = '#06080a'; g.fillRect(0, 0, w, h); g.textBaseline = 'middle'; let x = 40;
      for (const [text, back, ink] of [[name, kit.shirt, null], ['COACHBOT', '#0b0f13', '#ffffff'], ['COACHBOT', '#0b0f13', '#ffffff'], [name, kit.shirt, null], ['COACHBOT', '#0b0f13', '#ffffff'], [name, '#0b0f13', '#ffffff']]) {
        const wide = w / 6; g.fillStyle = back; g.fillRect(x - 40, 0, wide, h); const k = new THREE.Color(back); g.fillStyle = ink || (k.r * 0.3 + k.g * 0.6 + k.b * 0.1 > 0.35 ? '#0b0f13' : '#fff');
        g.fontStretch = 'extra-expanded'; g.font = '800 66px Archivo, Arial, sans-serif'; g.fillText(text.toUpperCase().slice(0, 20), x + 24, h / 2 + 6, wide - 90); x += wide; }
      g.fillStyle = 'rgba(0,0,0,.28)'; for (let i = 0; i < w; i += 4) g.fillRect(i, 0, 1, h); for (let i = 0; i < h; i += 4) g.fillRect(0, i, w, 1); });
    const t = this.ledMap = texture(c); t.wrapS = THREE.RepeatWrapping;
    const path = loop(W / 2 + 6.2, L / 2 + 6.8, 2.5), run = path.at(-1).run, g = sweep(path, [[0, 0.02], [0, 0.98]]), uv = g.attributes.uv, laps = Math.round(run / 38);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / run * laps, uv.getY(i) / 0.96);
    this.#add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide, color: '#b9b9b9' })));
    this.#add(new THREE.Mesh(sweep(path, [[0.05, 0], [0.05, 1.02], [0.35, 1.02], [0.35, 0]]), new THREE.MeshStandardMaterial({ color: '#0e1114', roughness: 0.8, side: THREE.DoubleSide })));
  }

  #stands(kit) {
    const inner = loop(W / 2 + 10.5, L / 2 + 11, 9, 2.4), concrete = new THREE.MeshStandardMaterial({ color: '#1b2026', roughness: 0.95, side: THREE.DoubleSide });
    // The crowd is drawn as rows of people, then wrapped around the steps
    const pw = 2048, ph = 80, tones = ['#1c222b', '#2a2f38', '#39332f', '#15181d', '#3c4450', '#54504a', kit.shirt, kit.shirt, kit.shorts];
    const crowd = texture(canvas(pw, ph * 6, g => { for (let row = 0; row < 6; row++) for (let i = 0; i < 74; i++) { if (rand() < 0.07) continue; const x = i * pw / 74 + 14 + rand() * 6 - 3, y = row * ph, up = rand() < 0.22 ? 12 : 0, body = new THREE.Color(tones[Math.floor(rand() * tones.length)]).multiplyScalar(0.4 + rand() * 0.4);
      g.fillStyle = `#${body.getHexString()}`; g.beginPath(); g.roundRect(x - 11.5, y + 34 - up, 23, 60, 8); g.save(); g.beginPath(); g.rect(x - 16, y, 32, ph); g.clip(); g.beginPath(); g.roundRect(x - 11.5, y + 34 - up, 23, 70, 8); g.fill();
      if (rand() < 0.1) { g.lineWidth = 6; g.strokeStyle = g.fillStyle; g.beginPath(); g.moveTo(x - 9, y + 42 - up); g.lineTo(x - 15, y + 14); g.moveTo(x + 9, y + 42 - up); g.lineTo(x + 15, y + 14); g.stroke(); }
      g.fillStyle = ['#a87a5c', '#7c5039', '#c79a7a', '#5a3a2b'][Math.floor(rand() * 4)]; g.beginPath(); g.ellipse(x, y + 24 - up, 7.2, 9, 0, 0, 7); g.fill(); g.fillStyle = ['#120d0b', '#2a1d15', '#4d3826', '#1a1a1e'][Math.floor(rand() * 4)]; g.beginPath(); g.ellipse(x, y + 18.5 - up, 7.4, 4.6, 0, Math.PI, 0); g.fill(); g.restore(); } }));
    crowd.wrapS = THREE.RepeatWrapping; crowd.generateMipmaps = true;
    const people = new THREE.MeshLambertMaterial({ map: crowd, alphaTest: 0.35, side: THREE.DoubleSide, color: '#8893a3', emissive: '#ffffff', emissiveMap: crowd, emissiveIntensity: 0.16 });
    const tier = (from, high, rows, run, rise) => {
      const steps = []; for (let i = 0; i < rows; i++) steps.push([from + i * run, high + i * rise], [from + (i + 1) * run, high + i * rise]); steps.unshift([from, high - 1.6]);
      this.#add(new THREE.Mesh(sweep(inner, steps), concrete)).receiveShadow = false;
      const pos = [], uv = [], nor = [], idx = [];
      for (let i = 0; i < rows; i++) { const y = high + i * rise, o = from + i * run + run * 0.55, band = Math.floor(rand() * 6), shift = rand(), base = pos.length / 3;
        for (const q of inner) { const s = 1 + o / 60 * 0; pos.push(q.x + q.nx * o, y, q.z + q.nz * o, q.x + q.nx * o, y + 1.32, q.z + q.nz * o); const u = q.run * s / 38 + shift; uv.push(u, 1 - (band + 1) / 6 + 0.002, u, 1 - band / 6 - 0.002); nor.push(-q.nx, 0.5, -q.nz, -q.nx, 0.5, -q.nz); }
        for (let a = 0; a < inner.length - 1; a++) { const k = base + a * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); this.#add(new THREE.Mesh(g, people));
      return [from + rows * run, high + rows * rise];
    };
    const [o1, y1] = tier(0, 1.7, 15, 0.86, 0.46);
    const band = this.#add(new THREE.Mesh(sweep(inner, [[o1 - 1.6, y1 + 2.6], [o1 - 1.6, y1 + 3.7]]), new THREE.MeshBasicMaterial({ map: this.ledMap, side: THREE.DoubleSide, color: '#6f6f6f' }))), uv = band.geometry.attributes.uv, end = inner.at(-1).run; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / end * 8, uv.getY(i) / 1.1);
    this.#add(new THREE.Mesh(sweep(inner, [[o1, y1 - 1], [o1, y1 + 6]]), new THREE.MeshStandardMaterial({ color: '#12161a', roughness: 1, side: THREE.DoubleSide })));
    const [o2, y2] = tier(o1 - 1.4, y1 + 4.6, 19, 0.82, 0.62);
    this.#add(new THREE.Mesh(sweep(inner, [[o2, y2 - 4], [o2 + 0.5, y2 + 7], [o2 - 1, y2 + 8.4], [o1 + 1.5, y2 + 10.4], [o1 + 1.5, y2 + 9.6], [o2 - 1, y2 + 7.6]]), new THREE.MeshStandardMaterial({ color: '#12161b', roughness: 0.85, side: THREE.DoubleSide })));
    this.roof = { out: o1 + 1.6, y: y2 + 9.5 };
    // Phone lights in the crowd
    const n = 260, p = new Float32Array(n * 3), t = new Float32Array(n); for (let i = 0; i < n; i++) { const q = inner[Math.floor(rand() * inner.length)], up = rand() < 0.5, k = rand(), o = up ? o1 + k * 14 : k * 12, y = up ? y1 + 5.6 + k * 11 : 2.6 + k * 6.2; p.set([q.x + q.nx * o, y, q.z + q.nz * o], i * 3); t[i] = rand() * 100; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('t', new THREE.BufferAttribute(t, 1));
    this.#add(new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute float t; uniform float uTime; varying float a; void main(){ a = pow(max(0., sin(uTime * .6 + t)), 24.); vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = (1. + a * 2.) * 180. / -m.z; }', fragmentShader: 'varying float a; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(1., .97, .9) * a * 1.4, smoothstep(.5, 0., d) * a); }' })));
  }

  #lights() {
    // A ring of lamps under the roof edge, as on a real match night
    const path = loop(W / 2 + 10.5, L / 2 + 11, 9, 2.4), o = this.roof.out, spots = []; let next = 0;
    for (const q of path) { if (q.run < next) continue; if (Math.abs(Math.abs(q.nx) - Math.abs(q.nz)) > 0.4) for (const r of [0, 1]) spots.push([q.x + q.nx * o, this.roof.y - 0.5 - r * 0.9, q.z + q.nz * o, Math.atan2(-q.nx, -q.nz)]); next = q.run + 2.6; }
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.52, 0.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(5.2, 5.4, 5.8), fog: false }), spots.length), k = new THREE.Object3D();
    spots.forEach(([x, y, z, a], i) => { k.position.set(x, y, z); k.rotation.set(0.5, a, 0, 'YXZ'); k.updateMatrix(); m.setMatrixAt(i, k.matrix); }); m.frustumCulled = false; this.#add(m);
    this.#add(new THREE.HemisphereLight('#c4d6ee', '#1f3a26', 0.95)); this.keys = [];
    for (const [x, z, power, shadow] of [[-50, 46, 2.3, 1], [52, -40, 1.75, 1], [48, 52, 0.9, 0], [-46, -54, 0.8, 0]]) {
      const l = this.#add(new THREE.DirectionalLight('#f4f7ff', power)); l.position.set(x, 62, z); this.scene.add(l.target); this.items.push(l.target);
      if (shadow) { l.castShadow = true; l.shadow.mapSize.setScalar(this.quality < 1 ? 1024 : 2048); l.shadow.radius = 2.2; l.shadow.bias = -0.0002; l.shadow.normalBias = 0.015; Object.assign(l.shadow.camera, { near: 10, far: 190 }); this.keys.push({ l, x, z }); }
    }
    this.focus(0, 0, 55);
  }
  // Spend the shadow detail where the camera is looking
  focus(x, z, size) { for (const k of this.keys) { k.l.position.set(x + k.x, 62, z + k.z); k.l.target.position.set(x, 0, z); Object.assign(k.l.shadow.camera, { left: -size, right: size, top: size, bottom: -size }); k.l.shadow.camera.updateProjectionMatrix(); } }
  frame(time) { this.uniforms.uTime.value = time; this.ledMap.offset.x = time * 0.012; }
  dispose() { for (const o of this.items) o.traverse?.(m => { m.geometry?.dispose(); if (m.material) { m.material.map?.dispose(); m.material.dispose(); } }); }
}
