// The opening shot: your player in the dark of the tunnel, looking out at the lit pitch.
import * as THREE from 'three';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { W, L } from './pitch.js';

const at = ([x, y], h = 0) => new THREE.Vector3(x - W / 2, h, L / 2 - y);
const paint = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const fade = (g, line, stops, w, h) => { const f = g.createLinearGradient(...line); for (const [a, k] of stops) f.addColorStop(a, k); g.fillStyle = f; g.fillRect(0, 0, w, h); };
// Where the camera stands on wide and tall screens
const WIDE = { hero: [34.75, 10.4], half: 1.9, high: 2.75, cam: [33.5, 5.5], eye: 0.95, to: [33.05, 14], aim: 1.6, fov: 36, focus: [4.95, 0.00018, 0.01] };
const TALL = { hero: [34, 10.6], half: 2.2, high: 3.7, cam: [33.7, 4.2], eye: 1.15, to: [33.9, 12], aim: 0.62, fov: 47, focus: [6.4, 0.0003, 0.012] };

export class Tunnel {
  constructor(stage) { this.stage = stage; this.sets = new Map(); this.blur = null; }
  get shape() { return this.stage.camera.aspect < 1 ? TALL : WIDE; }

  enter(shirt) {
    const { stage } = this, far = [[30, 66], [41, 63], [22, 70], [50, 71]].map(p => ['them', p]); this.shirt = shirt; stage.resize(true); const o = this.o = this.shape;
    const man = (team, p, x) => ({ team, hero: false, keeper: false, at: p, start: p, ...x });
    stage.load({ shirt, ours: true, ball: [60, 60], ball_start: [60, 60], hero: o.hero, facing: [60, 60], options: [], figures: [man('us', [2, 2]), man('us', [2, 4]), man('us', o.hero, { hero: true }), ...far.map(([t, p]) => man(t, p)), man('them', [34, 101], { keeper: true })] });
    stage.view = 'cover'; stage.tween = null; stage.size = 1; stage.pose(1); if (stage.stadium.grass) stage.stadium.grass.visible = false;
    const { body } = stage.hero; body.mesh.receiveShadow = false; body.group.rotation.y = Math.PI;
    this.walking = 0; this.#frame(); this.#light(); this.#set(o).visible = true;
  }
  #frame() { const { o } = this; this.home = { pos: at(o.cam, o.eye), look: at(o.to, o.aim) }; this.stage.base = { pos: this.home.pos.clone(), look: this.home.look.clone(), fov: o.fov, near: 0.12 }; }

  // Light only from the stadium, so the player is nearly a silhouette
  #light() {
    const { stage, o } = this, S = stage.scene, r = stage.renderer, b = stage.bloom, dirs = [], h = at(o.hero); S.traverse(l => { if (l.isHemisphereLight) this.sky = l; if (l.isDirectionalLight) dirs.push(l); });
    this.saved ??= { fill: this.sky.intensity, keys: dirs.map(l => [l, l.intensity]), fog: S.fog.color.clone(), density: S.fog.density, exposure: r.toneMappingExposure, bloom: [b.strength, b.radius, b.threshold] };
    stage.stadium.focus(h.x, h.z, 14); this.sky.intensity = 0.55; dirs.forEach((l, i) => { l.intensity = [0, 3.3, 0, 3][i] ?? 0; }); dirs[1].position.set(h.x + 13, 24, h.z - 44); dirs[3].position.set(h.x - 15, 22, h.z - 44);
    S.fog.color.set('#2c4460'); S.fog.density = 0.0036; r.toneMappingExposure = 1.35; [b.strength, b.radius, b.threshold] = [0.55, 0.9, 0.8];
    if (!this.blur) { this.blur = new BokehPass(S, stage.camera, { focus: 5, aperture: 0.0002, maxblur: 0.01 }); stage.composer.insertPass(this.blur, 1); }
    const u = this.blur.uniforms; [u.focus.value, u.aperture.value, u.maxblur.value] = o.focus; u.aspect.value = stage.camera.aspect; this.blur.enabled = !stage.light;
  }
  leave() { // put the match lighting back
    const { stage, saved } = this; if (!saved) return; for (const g of this.sets.values()) g.visible = false; if (this.blur) this.blur.enabled = false; this.done?.(); this.done = null;
    this.sky.intensity = saved.fill; for (const [l, k] of saved.keys) l.intensity = k; stage.scene.fog.color.copy(saved.fog); stage.scene.fog.density = saved.density; stage.renderer.toneMappingExposure = saved.exposure; [stage.bloom.strength, stage.bloom.radius, stage.bloom.threshold] = saved.bloom;
    stage.stadium.keys.forEach(k => k.l.position.set(k.x, 62, k.z)); const [, , c, d] = saved.keys.map(k => k[0]); c?.position.set(48, 62, 52); d?.position.set(-46, 62, -54);
  }

  // Walls, floor and ceiling around the camera, built once for each screen shape
  #set(o) {
    for (const g of this.sets.values()) g.visible = false; if (this.sets.has(o)) return this.sets.get(o);
    const g = new THREE.Group(), z0 = 1, z1 = 12, long = z1 - z0, { half, high } = o, mid = at([34, (z0 + z1) / 2]), wall = new THREE.MeshStandardMaterial({ color: '#060709', roughness: 0.9 }), black = new THREE.MeshBasicMaterial({ color: '#020304', fog: false });
    const box = (size, x, y, z, m, casts) => { const b = new THREE.Mesh(new THREE.BoxGeometry(...size), m); b.position.set(mid.x + x, y, mid.z + z); b.receiveShadow = true; b.castShadow = casts; g.add(b); };
    for (const s of [-1, 1]) { box([0.4, high + 0.4, long + 6], s * (half + 0.2), high / 2, 3, wall, false); box([60, 30, 0.3], s * (30 + half), 15, -long / 2 + 0.2, black, true); }
    box([half * 2 + 0.8, 0.4, long + 6], 0, high + 0.2, 3, wall, true); box([half * 2 + 1, 30, 0.3], 0, 15 + high, -long / 2 + 0.2, black, true);
    const flat = (w, h, map, x = {}) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, fog: false, ...x }));
    const floor = flat(half * 2, long, paint(256, 512, (c, w, h) => { c.fillStyle = '#030405'; c.fillRect(0, 0, w, h); fade(c, [0, 0, 0, h], [[0, 'rgba(205,224,250,.62)'], [0.1, 'rgba(120,146,182,.26)'], [0.4, 'rgba(50,66,90,.09)'], [1, 'rgba(0,0,0,0)']], w, h); })); floor.rotation.x = -Math.PI / 2; floor.position.set(mid.x, 0.035, mid.z); g.add(floor);
    for (const s of [-1, 1]) { const m = flat(long, high, paint(512, 64, (c, w, h) => fade(c, s < 0 ? [w, 0, 0, 0] : [0, 0, w, 0], [[0, 'rgba(150,176,210,.3)'], [0.08, 'rgba(90,112,142,.12)'], [0.4, 'rgba(0,0,0,0)']], w, h)), { transparent: true }); m.rotation.y = -s * Math.PI / 2; m.position.set(mid.x + s * (half - 0.01), high / 2, mid.z); g.add(m); }
    const shade = flat(0.9, 2.6, paint(64, 256, (c, w, h) => { c.filter = 'blur(9px)'; const f = c.createLinearGradient(0, 0, 0, h); f.addColorStop(0, 'rgba(0,0,0,.9)'); f.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = f; c.fillRect(14, 0, 14, 236); c.fillRect(36, 0, 14, 236); }), { transparent: true, depthWrite: false }), p = at([o.hero[0], o.hero[1] - 0.1]); shade.rotation.x = -Math.PI / 2; shade.position.set(p.x, 0.045, p.z + 1.25); g.add(shade);
    const haze = paint(256, 256, (c, w, h) => { const f = c.createRadialGradient(128, 128, 0, 128, 128, 128); for (const [a, k] of [[0, 1], [0.25, 0.35], [1, 0]]) f.addColorStop(a, `rgba(255,255,255,${k})`); c.fillStyle = f; c.fillRect(0, 0, w, h); });
    for (const x of [4, 64]) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: haze, color: '#dbe8ff', opacity: 0.42, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); s.position.copy(at([x, 108], 22)); s.scale.set(70, 40, 1); g.add(s); }
    this.stage.scene.add(g); this.sets.set(o, g); return g;
  }

  resized() { if (this.shape !== this.o && !this.walking) this.enter(this.shirt); else if (!this.walking) this.#frame(); if (this.blur) this.blur.uniforms.aspect.value = this.stage.camera.aspect; }
  walk(seconds) { return new Promise(done => { this.walking = 0.001; this.left = seconds; this.done = done; }); }
  frame(dt, time) {
    const { stage } = this, { body } = stage.hero, { base } = stage;
    if (this.walking) { this.walking += dt; this.left -= dt; const v = Math.min(1.7, this.walking * 1.6); body.group.position.z -= v * dt; body.advance(v, dt); body.pose({ speed: v, time }); base.pos.z -= v * dt * 1.25; base.look.z -= v * dt; if (this.left <= 0 && this.done) { const { done } = this; this.done = null; done(); } return; }
    const calm = stage.reduced; body.pose({ stance: 'stand', time: calm ? 1 : time, look: calm ? 0 : Math.sin(time * 0.35) * 0.16 }); base.pos.copy(this.home.pos); if (!calm) { base.pos.x += Math.sin(time * 0.3) * 0.1; base.pos.y += Math.sin(time * 0.23) * 0.03; }
  }
  dispose() { this.blur?.dispose(); for (const g of this.sets.values()) g.traverse(m => { m.geometry?.dispose(); m.material?.map?.dispose(); m.material?.dispose(); }); }
}
