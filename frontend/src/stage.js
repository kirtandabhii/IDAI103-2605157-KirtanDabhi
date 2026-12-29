// The match on a night pitch: 22 athletes, the ball, the cameras and the decision lines. One unit is one metre.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Athlete } from './athlete.js';
import { Stadium } from './stadium.js';
import { Tunnel } from './tunnel.js';
import { W, L } from './pitch.js';
import { COLOURS } from './palette.js';

const world = ([x, y], h = 0) => new THREE.Vector3(x - W / 2, h, L / 2 - y);
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const EYE = 1.7, BIG = 1.42; // seen from above, players are drawn larger so they can be read
const KEEPERS = { us: { shirt: '#f0c419', shorts: '#1b1d20', socks: '#f0c419', trim: '#1b1d20', pattern: 'plain' }, them: { shirt: '#3fa66b', shorts: '#101214', socks: '#3fa66b', trim: '#101214', pattern: 'plain' } };
export const KITS = { us: { shirt: '#f4f4f0', shorts: '#14213d', socks: '#f4f4f0', trim: '#14213d', pattern: 'plain' }, them: { shirt: '#b3202a', shorts: '#16181b', socks: '#b3202a', trim: '#16181b', pattern: 'stripes' } };

export class Stage {
  constructor(canvas, reduced, { kits = KITS, name = 'Our club' } = {}) {
    this.canvas = canvas; this.reduced = reduced; this.kits = kits;
    const phone = this.phone = Math.min(screen.width, screen.height) < 600;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.ratio = Math.min(devicePixelRatio || 1, phone ? 1.5 : 1.75); r.setPixelRatio(this.ratio);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.12;
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.FogExp2('#0d141c', 0.0034);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.12, 700); this.look = new THREE.Vector3();
    this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: phone ? 2 : 4 }));
    this.composer.addPass(new RenderPass(this.scene, this.camera)); this.composer.addPass(this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.2, 0.6, 1.0)); this.composer.addPass(new OutputPass());
    this.stadium = new Stadium(this.scene, { kit: kits.us, name, quality: phone ? 0.5 : 1 });
    Object.assign(this, { tween: null, view: 'idle', yaw: 0, tilt: 0, figures: [], temp: [], drawing: [], lead: null, size: BIG, speed: 0, room: 0 });
    this.#ball(); this.#ring(); this.#dragging(); this.tunnel = new Tunnel(this);
  }

  #ball() {
    const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.38 }), g = new THREE.IcosahedronGeometry(0.11, 6), v = new THREE.IcosahedronGeometry(1, 0).attributes.position, spots = [];
    for (let i = 0; i < v.count; i++) { const p = new THREE.Vector3().fromBufferAttribute(v, i); if (!spots.some(s => s.distanceTo(p) < 0.1)) spots.push(p); }
    m.onBeforeCompile = s => { s.uniforms.uSpots = { value: spots }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = normalize(position);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; uniform vec3 uSpots[12];').replace('#include <color_fragment>', 'float near = 0.; for (int i = 0; i < 12; i++) near = max(near, dot(normalize(vP), uSpots[i])); diffuseColor.rgb = mix(vec3(.9), vec3(.03), smoothstep(.925, .935, near));'); };
    this.ball = new THREE.Mesh(g, m); this.ball.castShadow = true; this.scene.add(this.ball);
  }
  #ring() {
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: new THREE.Color(COLOURS.player) }, t: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 u; uniform vec3 c; uniform float t; void main(){ float d = length(u), a = atan(u.y, u.x); float ring = smoothstep(.70, .73, d) * smoothstep(.83, .80, d); float fill = smoothstep(.72, .70, d) * .16; gl_FragColor = vec4(c, max(ring, fill)); }' });
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.9), m); this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.03; this.ring.visible = false; this.scene.add(this.ring);
  }

  dress(kits) { this.kits = kits; if (this.scene3) this.load(this.scene3); }

  load(scene) {
    this.action = null; this.clearLines(); for (const f of this.figures) { this.scene.remove(f.body.group); f.body.dispose(); }
    this.scene3 = scene; const count = { us: 1, them: 1 };
    this.figures = scene.figures.map((data, i) => {
      const n = data.keeper ? 1 : data.hero && scene.shirt ? scene.shirt : (++count[data.team] === scene.shirt && data.team === 'us' ? ++count.us : count[data.team]), kit = data.keeper ? KEEPERS[data.team] : this.kits[data.team];
      const body = new Athlete({ kit, seed: n * 11 + (data.team === 'us' ? 3 : 11), // the shirt number decides who a player is, so nobody changes face
         number: n }); this.scene.add(body.group);
      return { data, body, heading: null, a: world(data.start), b: world(data.at) }; });
    this.hero = this.figures.find(f => f.data.hero); this.progress = 0; this.speed = 0; this.pose(0);
  }

  // t = 0 is a moment before, t = 1 is the freeze. Everyone keeps moving until the instant play stops.
  pose(t, dt = 0) {
    const s = this.scene3; this.progress = t; if (!s) return;
    const from = world(s.ball_start), to = world(s.ball), hop = from.distanceTo(to), ball = from.clone().lerp(to, t), size = this.size, r = 0.11 * (size > 1.2 ? size * 1.5 : 1);
    ball.y = r + Math.sin(Math.PI * t) * Math.min(1.6, hop * 0.05); this.ball.position.copy(ball); this.ball.scale.setScalar(r / 0.11); this.ball.rotation.set(-t * hop * 1.4, 0, t * 2);
    for (const f of this.figures) {
      const { body, a, b, data } = f, p = a.clone().lerp(b, t), gone = a.distanceTo(b), speed = this.seconds ? gone / this.seconds : gone / 2.7, moving = speed > 0.9;
      const toBall = Math.atan2(ball.x - p.x, ball.z - p.z), travel = Math.atan2(b.x - a.x, b.z - a.z);
      const goal = moving ? travel : data.hero && s.facing && t > 0.5 ? toBall : toBall; f.heading = f.heading == null || !dt ? goal : f.heading + turnTo(f.heading, goal) * Math.min(1, dt * 7);
      body.group.position.copy(p); body.group.rotation.y = f.heading; body.group.scale.setScalar(size);
      if (dt && moving) body.advance(speed / Math.max(1, size * 0.8), dt);
      const close = p.distanceTo(ball) < 2.4, theirs = (data.team === 'us') !== s.ours;
      body.pose({ speed: moving ? speed : 0, stance: data.keeper ? 'keeper' : close ? 'carry' : theirs ? 'ready' : f.data.hero ? 'ready' : body.seed % 3 ? 'stand' : 'ready', time: this.clock || 0, look: Math.max(-1.15, Math.min(1.15, turnTo(f.heading, toBall))) });
    }
    if (this.hero) { const p = this.hero.body.group.position; this.ring.position.set(p.x, 0.03, p.z); this.ring.scale.setScalar(size / BIG * 1.35); }
  }

  play(seconds) { if (this.reduced) { this.pose(1); return Promise.resolve(); } this.seconds = seconds; this.pose(0); return new Promise(done => { this.lead = { t: 0, seconds, done }; }); }

  // ---- cameras ----
  #box() { const r = this.canvas.getBoundingClientRect(); return [Math.max(1, r.width), Math.max(1, r.height)]; }
  #above() { // an analyst's camera: rise until the ball, the player and all three options fit
    const s = this.scene3, pts = [s.ball, s.hero, ...s.options.map(o => o.at)].map(p => world(p)), mid = new THREE.Box3().setFromPoints(pts).getCenter(new THREE.Vector3());
    const probe = this.camera.clone(); probe.fov = 30; probe.aspect = this.camera.aspect; probe.updateProjectionMatrix();
    for (let h = 26; h < 150; h += 2) { probe.position.set(mid.x, h, mid.z + h * 0.92); probe.lookAt(mid); probe.updateMatrixWorld(); if (pts.every(p => { const q = p.clone().project(probe); return Math.abs(q.x) < 0.7 && Math.abs(q.y) < 0.62 * (1 - this.room); })) break; }
    return { pos: probe.position.clone(), look: mid, fov: 30, size: BIG, near: probe.position.distanceTo(mid) * 0.7 }; // near: see past a stand that is in the way
  }
  #eyes() {
    const s = this.scene3, from = world(s.hero, EYE), dir = new THREE.Vector3(), others = [s.ball, s.ball, ...s.options.map(o => o.at)].filter(p => Math.hypot(p[0] - s.hero[0], p[1] - s.hero[1]) > 2.5);
    for (const p of others) dir.add(world(p).sub(world(s.hero)).normalize()); if (s.facing) dir.copy(world(s.facing).sub(world(s.hero))); if (dir.length() < 0.4) dir.set(0, 0, -1); dir.setY(0).normalize();
    const half = Math.atan(Math.tan((this.camera.aspect < 0.9 ? 39 : 29) * Math.PI / 180) * this.camera.aspect) * 0.8, yaw = Math.atan2(dir.x, dir.z); // turn just enough to see one choice
    const turns = s.options.filter(o => Math.hypot(o.at[0] - s.hero[0], o.at[1] - s.hero[1]) > 2).map(o => { const p = world(o.at).sub(world(s.hero)); return turnTo(yaw, Math.atan2(p.x, p.z)); }).sort((a, b) => Math.abs(a) - Math.abs(b));
    if (turns.length && Math.abs(turns[0]) > half) dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), turns[0] - Math.sign(turns[0]) * half);
    return { pos: from, look: from.clone().add(dir.multiplyScalar(20)).setY(0.6), fov: this.camera.aspect < 0.9 ? 78 : 58, size: 1, near: 0.12 };
  }
  #orbit(time) { // a slow move along the touchline
    const narrow = this.camera.aspect < 0.9, a = this.reduced ? 0.7 : 0.7 + Math.sin(time * 0.045) * 0.55, r = narrow ? 62 : 46, c = this.centre || { x: 0, z: 0 };
    return { pos: new THREE.Vector3(c.x + Math.sin(a) * r, narrow ? 17 : 10.5, c.z + Math.cos(a) * r), look: new THREE.Vector3(c.x, narrow ? 1 : 2.2, c.z), fov: narrow ? 36 : 27, size: 1.12 };
  }

  cover(shirt) { this.leave(0); this.clearLines(); this.tunnel.enter(shirt); }
  walk(seconds) { return this.reduced ? Promise.resolve() : this.tunnel.walk(seconds); }
  go(view, seconds = 1.9) {
    this.action = null; if (this.view === 'cover') this.tunnel.leave();
    if (view === 'eyes' && this.view !== 'eyes') this.pose(this.progress); this.view = view; this.yaw = this.tilt = 0; if (this.hero) this.hero.body.group.visible = true;
    if (view === 'eyes') this.leave(0); const to = view === 'eyes' ? this.#eyes() : this.#above(), from = { pos: this.camera.position.clone(), look: this.look.clone(), fov: this.camera.fov, size: this.size, near: this.camera.near };
    this.stadium.focus(to.look.x, view === 'eyes' ? to.pos.z : to.look.z, view === 'eyes' ? 34 : Math.max(32, to.pos.y * 0.75)); if (view === 'eyes') this.stadium.focus(to.pos.x, to.pos.z, 30);
    if (view === 'eyes') this.stadium.blades(to.pos.x, to.pos.z); else if (this.stadium.grass) this.stadium.grass.visible = false;
    return new Promise(done => { this.tween = { from, to, t: 0, seconds: this.reduced ? 0 : seconds, done, drop: view === 'eyes' }; });
  }
  idle() { if (this.view === 'cover') this.tunnel.leave(); this.view = 'idle'; this.tween = null; this.base = null; if (this.hero) this.hero.body.group.visible = true; if (this.stadium.grass) this.stadium.grass.visible = false; this.stadium.focus(0, 0, 48); }

  #dragging() {
    let last = null; const down = e => { if (this.view === 'eyes' || (this.view === 'action' && !this.action?.act)) { last = [e.clientX, e.clientY]; this.canvas.setPointerCapture(e.pointerId); } };
    const move = e => { if (!last) return; this.turn((e.clientX - last[0]) * 0.0045, (e.clientY - last[1]) * 0.002); last = [e.clientX, e.clientY]; };
    this.canvas.addEventListener('pointerdown', down); this.canvas.addEventListener('pointermove', move); for (const n of ['pointerup', 'pointercancel']) this.canvas.addEventListener(n, () => { last = null; });
  }
  turn(x, y = 0) { this.yaw = Math.max(-2.9, Math.min(2.9, this.yaw + x)); this.tilt = Math.max(-0.3, Math.min(0.3, this.tilt + y)); }

  // ---- decision lines, painted on the grass like a TV analyst's pen ----
  line(to, who, lane = 0) {
    const a = world(this.scene3.hero), b = world(to), d = b.clone().sub(a), dist = d.length(), dir = d.clone().normalize(), side = new THREE.Vector3(-dir.z, 0, dir.x), start = a.clone().addScaledVector(dir, Math.min(1.7, dist * 0.3)).addScaledVector(side, lane * 0.75), end = b.clone().addScaledVector(side, lane * 0.75);
    const bend = Math.min(1.6, dist * 0.06) * (lane || 1), curve = new THREE.QuadraticBezierCurve3(start, start.clone().lerp(end, 0.5).addScaledVector(side, bend), end), n = 64, half = who === 'bot' ? 0.13 : 0.2, pos = [], uv = [], idx = [];
    for (let i = 0; i <= n; i++) { const t = i / n, p = curve.getPoint(t), g = curve.getTangent(t), s = new THREE.Vector3(-g.z, 0, g.x), head = Math.max(0, 1 - (1 - t) * dist / 1.7), w = t * dist > dist - 1.7 ? half * 3.4 * (1 - head) + 0.01 : half; for (const k of [-1, 1]) { pos.push(p.x + s.x * w * k, 0.05 + lane * 0.004, p.z + s.z * w * k); uv.push(t * dist, k); } if (i < n) { const m = i * 2; idx.push(m, m + 1, m + 2, m + 1, m + 3, m + 2); } }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { c: { value: new THREE.Color(COLOURS[who]) }, t: { value: 0 }, grow: { value: this.reduced ? 1 : 0 }, len: { value: dist }, o: { value: who === 'bot' ? 0.7 : 1 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 u; uniform vec3 c; uniform float t, grow, len, o; void main(){ if (u.x > grow * len) discard; float edge = smoothstep(1., .8, abs(u.y)); gl_FragColor = vec4(c, edge * o * smoothstep(0., 1.4, u.x)); }' });
    const ribbon = new THREE.Mesh(geo, mat), ring = this.ring.clone(); ring.material = this.ring.material.clone(); ring.material.uniforms.c.value = new THREE.Color(COLOURS[who]); ring.scale.setScalar(who === 'bot' ? 0.75 : 0.95); ring.position.copy(end).setY(0.04); ring.visible = this.reduced;
    this.scene.add(ribbon, ring); this.temp.push(ribbon, ring); this.drawing.push({ mat, ring, t: this.reduced ? 1 : 0 });
  }
  clearLines() { for (const m of this.temp) { this.scene.remove(m); if (m.geometry !== this.ring.geometry) m.geometry.dispose(); m.material.dispose(); } this.temp = []; this.drawing = []; }

  project(point, h = 0.4) { // where a point on the pitch appears on screen, in CSS pixels
    const [w, hgt] = this.#box(), v = world(point, h), local = v.clone().applyMatrix4(this.camera.matrixWorldInverse), p = v.project(this.camera), behind = local.z > 0; let x = (p.x + 1) / 2 * w, y = (1 - p.y) / 2 * hgt; const m = 34;
    const off = behind || x < m || x > w - m || y < m || y > hgt - m; if (behind) x = local.x > 0 ? w - m : m; if (behind || (this.view === 'eyes' && (x < m || x > w - m))) y = hgt * 0.5; return { x: Math.max(m, Math.min(w - m, x)), y: Math.max(m, Math.min(hgt - m, y)), off };
  }
  // Text covers this share of the top of the screen, so the picture moves down and keeps clear of it
  leave(share) { this.room = share; this.#shift(); }
  #shift() { const [w, h] = this.#box(); if (this.room) this.camera.setViewOffset(w, h, 0, -this.room * h / 2, w, h); else this.camera.clearViewOffset(); }
  resize(quiet) { const [w, h] = this.#box(); this.#shift(); this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h, false); this.composer.setPixelRatio(this.ratio); this.composer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); if (this.view === 'cover') { if (!quiet) this.tunnel.resized(); } else if (this.scene3 && this.view !== 'idle' && this.view !== 'action' && !this.tween) this.base = this.view === 'eyes' ? this.#eyes() : this.#above(); }

  frame(dt, time, visible = true) {
    this.clock = time; const cam = this.camera; let resized = false, step = 0;
    if (this.lead) { const l = this.lead; step = dt; l.t = Math.min(1, l.t + dt / l.seconds); if (l.t === 1) { this.lead = null; this.pose(1, dt); l.done(); step = 0; } }
    for (const d of this.drawing) { d.mat.uniforms.t.value = this.reduced ? 0 : time; d.ring.material.uniforms.t.value = this.reduced ? 0 : time; if (d.t < 1) { d.t = Math.min(1, d.t + dt / 0.75); d.mat.uniforms.grow.value = ease(d.t); if (d.t === 1) d.ring.visible = true; } }
    if (this.view === 'cover') this.tunnel.frame(dt, time);
    const setSize = s => { if (Math.abs(s - this.size) > 0.001) { this.size = s; resized = true; } };
    if (this.view === 'action') this.action?.frame(dt, time);
    else if (this.view === 'idle') { const o = this.#orbit(time); cam.position.copy(o.pos); this.look.copy(o.look); cam.fov = o.fov; cam.near = 0.12; setSize(o.size); }
    else if (this.tween) {
      const w = this.tween; w.t = w.seconds ? Math.min(1, w.t + dt / w.seconds) : 1; const e = ease(w.t), low = w.drop ? Math.sin(Math.PI * e) * 2 : 0;
      cam.position.lerpVectors(w.from.pos, w.to.pos, e); cam.position.y += low; this.look.lerpVectors(w.from.look, w.to.look, e); cam.fov = w.from.fov + (w.to.fov - w.from.fov) * e; cam.near = Math.min(w.from.near + (w.to.near - w.from.near) * e, Math.max(0.12, cam.position.y * 0.9)); setSize(w.from.size + (w.to.size - w.from.size) * e);
      if (w.drop && w.t > 0.72) this.hero.body.group.visible = false; if (w.t === 1) { this.tween = null; this.base = w.to; w.done(); }
    } else if (this.base) {
      cam.position.copy(this.base.pos); cam.fov = this.base.fov; cam.near = this.base.near;
      if (this.view === 'eyes') { const d = this.base.look.clone().sub(this.base.pos).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw); d.y += this.tilt * 20; this.look.copy(this.base.pos).add(d); if (!this.reduced) cam.position.y += this.lead ? Math.abs(Math.sin(time * 5)) * 0.022 : Math.sin(time * 1.7) * 0.008; }
      else { this.look.copy(this.base.look); if (!this.reduced) cam.position.x += Math.sin(time * 0.22) * cam.position.y * 0.02; }
    }
    cam.updateProjectionMatrix(); cam.lookAt(this.look); cam.updateMatrixWorld();
    if (this.view !== 'action') this.ring.visible = !!this.hero && this.view === 'above'; this.ring.material.uniforms.t.value = this.reduced ? 0 : time;
    if (step || resized || (this.view === 'idle' && !this.reduced)) this.pose(this.lead ? this.lead.t : this.progress, step);
    this.stadium.frame(this.reduced ? 0 : time); if (visible) this.composer.render(dt);
  }

  dispose() { this.clearLines(); this.tunnel.dispose(); for (const f of this.figures) f.body.dispose(); this.stadium.dispose(); this.composer.dispose(); this.bloom.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); }
}
