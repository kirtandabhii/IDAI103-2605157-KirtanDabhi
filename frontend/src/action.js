// Plays a moment for one person: run with the ball, slow time down to decide, then watch the choice happen.
import * as THREE from 'three';
import { W, L } from './pitch.js';
import { PLAYS, LATE } from './plays.js';

const at = ([x, y], h = 0) => new THREE.Vector3(x - W / 2, h, L / 2 - y);
const mix = (a, b, k) => a + (b - a) * k, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const CRAWL = 0.012; // while you decide, time almost stops

export const playable = scene => !!PLAYS[scene.moment];
// The choices from left to right as the camera sees them, so the buttons match the players
export function inOrder({ moment, hero, options }, { flat, camera }) {
  const v = !flat && PLAYS[moment]?.lead.view, sin = Math.sin(v?.yaw), cos = Math.cos(v?.yaw), tall = camera?.aspect < 0.9;
  const across = ({ at: [x, y] }) => { if (!v) return x; const dx = x - hero[0], dy = y - hero[1]; return Math.atan2(dx * cos - dy * sin - v.side * (tall ? 0.3 : 1), dx * sin + dy * cos + v.back * (tall ? 1.3 : 1)); };
  return [...options].sort((a, b) => across(a) - across(b));
}

// A smooth line through [second, x, y, ...]. v is the speed to start with. Past the end it carries on, or stops.
function track(keys, { v, onward } = {}) {
  const n = keys.length, size = keys[0].length - 1, slope = keys.map((k, i) => { const a = keys[Math.max(0, i - 1)], b = keys[Math.min(n - 1, i + 1)], d = b[0] - a[0] || 1; return Array.from({ length: size }, (_, j) => (b[j + 1] - a[j + 1]) / d); });
  if (v) slope[0] = v; if (!onward) slope[n - 1] = slope[n - 1].map(() => 0);
  return t => {
    if (n === 1 || t >= keys[n - 1][0]) { const k = keys[n - 1], d = onward ? t - k[0] : 0; return slope[n - 1].map((s, j) => k[j + 1] + s * d); }
    const i = Math.max(0, keys.findIndex(k => k[0] > t) - 1), a = keys[i], b = keys[i + 1], d = b[0] - a[0], u = clamp((t - a[0]) / d), u2 = u * u, u3 = u2 * u;
    return slope[i].map((s, j) => (2 * u3 - 3 * u2 + 1) * a[j + 1] + (u3 - 2 * u2 + u) * d * s + (-2 * u3 + 3 * u2) * b[j + 1] + (u3 - u2) * d * slope[i + 1][j]);
  };
}

export class Action {
  constructor(stage, scene, hear = () => {}, ends = {}) {
    Object.assign(this, { stage, scene, hear, ends, play: PLAYS[scene.moment] });
    if (stage.view === 'cover') stage.tunnel.leave(); stage.leave(0); stage.size = 1; stage.load(scene); stage.view = 'action'; stage.action = this; stage.tween = stage.lead = null; stage.yaw = stage.tilt = 0;
    const cast = { ...this.play.cast, hero: ['us', ...scene.hero] }; this.who = {};
    for (const [name, [team, x, y]] of Object.entries(cast)) { const d = f => f.data.team === team ? Math.hypot(f.data.at[0] - x, f.data.at[1] - y) : 99; this.who[name] = stage.figures.filter(f => !Object.values(this.who).includes(f)).reduce((a, b) => d(b) < d(a) ? b : a); }
    for (const f of stage.figures) { f.name = Object.keys(this.who).find(k => this.who[k] === f); f.body.group.scale.setScalar(1); }
    const turns = scene.options.map(o => Math.atan2(o.at[0] - scene.hero[0], o.at[1] - scene.hero[1])); this.left = Math.min(...turns); this.right = Math.max(...turns);
    this.ran = this.rewind(true);
  }
  arrived() { return this.ran; } // when the run-up is over

  // Back to the run-up, or straight back to the decision
  rewind(full) {
    const { seconds, moves, backwards } = this.play.lead; this.act = null; this.end = seconds; this.t = full ? 0 : seconds; this.rate = 1; this.told = 0; this.stage.yaw = this.stage.tilt = 0; this.legs = this.#legs(this.play.lead.ball || [[0, { carry: 'hero', reach: 1.7 }]]); this.last = this.lens = this.lead = null;
    for (const f of this.stage.figures) { const home = f.data.at, keys = [...(moves[f.name] || [[0, ...f.data.start]]), [seconds, ...home]]; f.path = track(keys, { onward: true }); f.back = backwards.includes(f.name); f.heading = null; f.body.man.rotation.z = 0; f.body.man.position.y = 0; }
    this.stage.stadium.blades(...(({ x, z }) => [x, z])(at(this.scene.hero))); this.#light(this.scene.hero, 34); this.#players(0.001); return new Promise(done => { this.arrive = done; });
  }

  #legs(ball) { return ball.map(([t, how], i) => ({ t, how, until: ball[i + 1]?.[0] ?? 99 })); }

  // Watch what this choice leads to. It depends on whether it suits this opponent. No choice at all is the slowest ending.
  choose(option, suits) {
    const [way, title] = (option && this.ends[option.key]) || [suits ? '+' : '-'], now = this.t, act = this.act = this.play[option ? option.key + way : LATE[this.scene.moment]]; this.title = option ? title || act.end : 'Too slow.';
    this.sounds = act.sounds || [...act.kicks.map(([t]) => [t, 'kick']), ...(act.rise ? [[act.rise, 'rise']] : []), ...(act.lost ? [[act.lost, 'lost']] : []), ...(act.goal ? [[act.goal, 'goal']] : [])].sort((a, b) => a[0] - b[0]); this.t = 0; this.told = 0; this.ballAt = [this.ball.x + W / 2, L / 2 - this.ball.z, this.ball.y]; this.from = { pos: this.stage.camera.position.clone(), look: this.stage.look.clone(), fov: this.stage.camera.fov }; this.aim = this.stage.look.clone();
    for (const f of this.stage.figures) {
      const p = f.path(now), q = f.path(now - 0.05), v = [(p[0] - q[0]) / 0.05, (p[1] - q[1]) / 0.05], us = f.data.team === 'us', flow = act.flow ?? 1, far = f.data.keeper ? 0 : act.seconds * flow * ((us ? 1 : -1) * flow > 0 ? 2.3 : 3.1), y = Math.max(Math.min(p[1], 16), Math.min(Math.max(p[1], us ? 80 : 86), p[1] + far));
      f.path = track([[0, ...p], ...(act.moves[f.name] || [[act.seconds, p[0], y]])], { v }); f.back = false;
    }
    this.legs = this.#legs(act.ball); this.lens = act.eye && track([[0, this.from.pos.x + W / 2, L / 2 - this.from.pos.z, this.from.pos.y], ...act.eye], {}); this.spot = this.from.pos.clone(); this.zoom = 0; this.end = act.seconds;
    if (this.stage.stadium.grass) this.stage.stadium.grass.visible = false; if (this.stage.reduced) { this.t = act.seconds; this.#players(0.001); this.#watch(9); this.told = this.sounds.length; if (this.sounds.some(s => s[1] === 'goal')) this.hear('goal'); return Promise.resolve(); }
    return new Promise(done => { this.arrive = done; });
  }

  #light([x, y], size) { const p = at([x, y]); if (!this.lit || Math.hypot(this.lit.x - p.x, this.lit.z - p.z) > 5 || this.lit.size !== size) { this.stage.stadium.focus(p.x, p.z, size); this.lit = { x: p.x, z: p.z, size }; } }

  // The ball runs a little ahead of whoever has it
  #carry(f, t, reach) { const p = f.path(t), q = f.path(t + 0.06), d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, u = ((t - this.end) / 0.72 + 0.5) % 1, k = reach * (0.62 + 0.38 * Math.sin(Math.PI * (u < 0 ? u + 1 : u))); return [p[0] + (q[0] - p[0]) / d * k, p[1] + (q[1] - p[1]) / d * k, 0.11]; }
  #where(t) {
    const leg = this.legs.findLast(l => l.t <= t), { how } = leg;
    if (how.held) { const p = this.who[how.held].path(t); return [p[0], p[1] - 0.35, mix(2.2, 1.25, smooth((t - leg.t) / 0.5))]; }
    if (how.carry) { const p = this.#carry(this.who[how.carry], t, how.reach || 1.25), k = this.last ? smooth((t - leg.t) / 0.3) : 1; leg.from ??= this.last || p; return p.map((v, i) => mix(leg.from[i], v, k)); }
    const a = leg.from ??= (leg.t ? this.last : this.ballAt) || how.to, b = how.roll ? [a[0] + how.to[0], a[1] + how.to[1], 0.11] : how.to, u = clamp((t - leg.t) / (how.by - leg.t)), s = how.drop ? u : 1 - Math.pow(1 - u, 1.25), side = (how.bend || 0) * Math.sin(Math.PI * s), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [mix(a[0], b[0], s) + (b[1] - a[1]) / d * side, mix(a[1], b[1], s) - (b[0] - a[0]) / d * side, mix(a[2], b[2], how.drop ? u * u : s) + (how.peak || 0) * Math.sin(Math.PI * s)];
  }

  #players(dt) {
    const { stage, t, act } = this, b = this.last = this.#where(t), ball = this.ball = at(b, Math.max(0.11, b[2])), gone = this.shown ? this.shown.distanceTo(ball) : 0; this.shown = ball.clone();
    stage.ball.position.copy(ball); stage.ball.scale.setScalar(1); if (gone) stage.ball.rotation.x -= gone / 0.11 * 0.35; const during = (k, a, len) => k && k[1] === a && t >= k[0] ? clamp((t - k[0]) / len) : 0;
    for (const f of stage.figures) {
      const p = f.path(t), n = f.path(t + 0.03), v = [(n[0] - p[0]) / 0.03, (n[1] - p[1]) / 0.03], speed = Math.hypot(...v), here = at(p), moving = speed > 0.7, { body } = f, toBall = Math.atan2(ball.x - here.x, ball.z - here.z);
      const goal = moving && !f.back ? Math.atan2(v[0], -v[1]) : toBall; f.heading = f.heading == null ? goal : f.heading + turnTo(f.heading, goal) * Math.min(1, dt * 8); body.group.position.copy(here); body.group.rotation.y = f.heading;
      if (moving) { if (f.back) { const was = body.phase; body.advance(speed, dt); body.phase = (was - (body.phase - was) + 2) % 1; } else body.advance(speed, dt); } // backing away while watching the ball
      const strike = (act || this.play.lead).kicks?.find(k => k[1] === f.name && Math.abs(t - k[0]) < 0.3), dive = act && during(act.dive, f.name, 0.45), claim = act?.claim && act.claim[1] === f.name ? smooth((t - act.claim[0] + 0.45) / 0.35) * (1 - 0.72 * smooth((t - act.claim[0]) / 0.5)) : 0;
      body.man.rotation.z = -1.32 * (act?.dive?.[2] || 1) * smooth(dive); body.man.position.y = dive ? 0.22 + Math.sin(Math.PI * dive) * 0.55 : claim > 0.5 && t < act.claim[0] + 0.3 ? 0.25 * claim : 0; if (dive) body.group.position.x += smooth(dive) * 0.5 * act.dive[2];
      body.pose({ speed: moving ? speed : 0, stance: f.data.keeper ? 'keeper' : here.distanceTo(ball) < 2.4 ? 'carry' : f.data.team === 'them' ? 'ready' : 'stand', time: this.clock || 0, look: clamp(turnTo(f.heading, toBall), -1.15, 1.15), kick: strike ? (t - strike[0]) / 0.3 : null, reach: Math.max(claim, smooth(dive * 1.6)), joy: act && moving ? smooth((t - (act.joy && act.joy[1] === f.name ? act.joy[0] : 99)) / 0.4) : 0 });
    }
    const h = stage.hero.body.group.position; stage.ring.position.set(h.x, 0.03, h.z); stage.ring.scale.setScalar(0.85);
  }

  // Close behind your shoulder until you choose
  #behind() {
    const { stage, t, end } = this, cam = stage.camera, p = this.who.hero.path(t), q = this.who.hero.path(t + 0.06), wide = cam.aspect, tall = wide < 0.9, u = t / end, near = smooth((u - 0.55) / 0.45), settle = smooth((t - end + 0.6) / 0.6);
    const fov = tall ? 64 : clamp(2 * Math.atan(0.98 / wide) * 180 / Math.PI, 50, 72), half = Math.atan(Math.tan(fov * Math.PI / 360) * wide), mid = (this.left + this.right) / 2 * (tall ? 0.2 : 0.8), dash = Math.atan2(q[0] - p[0], q[1] - p[1]);
    const need = a => Math.sign(a - mid) * Math.max(0, Math.abs(a - mid) * 0.8 - half * 0.7), glance = (a, b, c) => smooth((t - a) / 0.35) * (1 - smooth((t - b) / c)); // on a narrow screen, look at one runner and then the other
    const view = this.play.lead.view; if (view) return this.#wide(view, p, near, tall, fov);
    const yaw = mix(dash, mid, near) + need(this.left) * glance(end * 0.2, end * 0.42, 0.4) + need(this.right) * glance(end * 0.53, end * 0.76, 0.5) - stage.yaw, back = tall ? mix(6, 9, near) : mix(4.2, 5, near), shake = Math.sin(stage.hero.body.phase * Math.PI * 4) * 0.025 * (1 - settle), dir = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw)), side = new THREE.Vector3(-dir.z, 0, dir.x);
    cam.position.copy(at(p, (tall ? mix(2.6, 4.2, near) : mix(1.75, 2.35, near)) + shake)).addScaledVector(dir, -back).addScaledVector(side, tall ? 0.2 : 0.95); stage.look.copy(cam.position).addScaledVector(dir, 10).add(new THREE.Vector3(0, (tall ? -2.7 : -0.95) + stage.tilt * 10, 0)); cam.fov = fov + 5 * (1 - settle); cam.near = 0.12; stage.hero.body.group.visible = true;
  }
  // Some moments need more of the pitch: a higher camera that turns to the choices
  #wide({ yaw, back, high, side }, p, near, tall, fov) {
    const { stage } = this, cam = stage.camera, turn = yaw - stage.yaw, far = back * mix(0.72, 1, near) * (tall ? 1.3 : 1), up = high * mix(0.75, 1, near) * (tall ? 1.35 : 1), dir = new THREE.Vector3(Math.sin(turn), 0, -Math.cos(turn)), right = new THREE.Vector3(-dir.z, 0, dir.x);
    cam.position.copy(at(p, up)).addScaledVector(dir, -far).addScaledVector(right, tall ? side * 0.3 : side); stage.look.copy(cam.position).addScaledVector(dir, 10).add(new THREE.Vector3(0, -10 * (up - 1) / (far + 7) + stage.tilt * 10, 0)); cam.fov = fov; cam.near = 0.12; stage.hero.body.group.visible = true;
  }
  // Then a television camera behind the play
  #watch(dt) {
    const { stage, t, act } = this, cam = stage.camera, k = smooth(t / 1.15), target = act.watch?.findLast(w => w[0] <= t), focus = target ? this.who[target[1]].body.group.position.clone().setY(1.2) : this.ball.clone().setY(clamp(this.ball.y, 0.9, 3));
    if (!target) focus.z -= 1.5; else if (cam.aspect > 1) { const d = focus.clone().sub(cam.position).setY(0).normalize(); focus.x += d.z * target[2]; focus.z -= d.x * target[2]; } // leave the left side free for the words
    this.aim.lerp(focus, 1 - Math.exp(-dt * 5)); if (this.lens) { const [x, y, h] = this.lens(t); cam.position.copy(at([x, y], h)); } else { // follow the ball, then move in on one player
      const [dx, dy, h] = target?.[3] || act.off || [0, -13, 4], base = target ? this.who[target[1]].body.group.position : this.ball, spot = new THREE.Vector3(clamp(base.x + dx, -W / 2 - 3, W / 2 + 3), h, clamp(base.z - dy, -L / 2 - 2, L / 2 + 2)); this.spot.lerp(spot, this.stage.reduced ? 1 : 1 - Math.exp(-dt * (target ? 2.6 : 2) * k)); cam.position.copy(this.spot); }
    stage.look.lerpVectors(this.from.look, this.aim, k); this.zoom = mix(this.zoom ?? 0, target ? 1 : 0, Math.min(1, dt * 1.6)); cam.fov = mix(this.from.fov, cam.aspect < 0.9 ? 54 : 36 - 8 * smooth(this.zoom), k); cam.near = 0.12;
    stage.hero.body.group.visible = cam.position.distanceTo(stage.hero.body.group.position) > 2.6; this.#light([stage.look.x + W / 2, L / 2 - stage.look.z], 30);
  }

  frame(dt, time) {
    const { act } = this; this.clock = act ? (this.clock || 0) + dt * this.rate : time; const arrived = this.t >= this.end;
    const pace = act ? (act.slow && this.t > act.slow[0] && this.t < act.slow[1] ? 0.38 : 1) : arrived ? CRAWL : 1; this.rate = mix(this.rate, pace, Math.min(1, dt * 9)); const step = act && arrived ? 0 : dt * (arrived && !act ? CRAWL : this.rate); this.t += step;
    if (act) while (this.told < this.sounds.length && this.sounds[this.told][0] <= this.t) this.hear(this.sounds[this.told++][1]);
    this.#players(step || (act ? dt * 0.0001 : 0)); act ? this.#watch(dt) : this.#behind(); this.stage.ring.visible = !!act && this.t < 2.2 && this.stage.hero.body.group.visible;
    if (this.t >= this.end && this.arrive) { const done = this.arrive; this.arrive = null; done(); }
  }
}
