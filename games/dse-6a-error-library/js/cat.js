import * as THREE from 'three';
import { Cat } from './michi/cat.js';

/* The guide cat of the corridor and the bookshelf: where it goes, how it jumps, and what it does with itself.
   The body, fur and gait come from michi/. At yaw 0 it faces -z. */

const SIZE = 0.8; // world units per cat unit
const CHEST = 0.33; // a leaping body tips about this height
const GATHER = 130; // ms of crouch before a leap
const TO_VIEWER = 2.7; // turned round to the camera that follows behind it

// A natural coat for every colour in fur.js
const COATS = {
  '#1e1a21': { fur: '#1b181c', belly: '#242026', stripe: '#0d0b0e', eye: '#d6a92c', stripes: 0.5 },
  '#e8d4b0': { fur: '#e3c793', belly: '#fbf2de', stripe: '#b98d52', eye: '#c08a2e', stripes: 0.8 },
  '#d4834a': { fur: '#d4834a', belly: '#f8e6c8', stripe: '#964a20', eye: '#cf9a2a', stripes: 0.9 },
  '#8a858c': { fur: '#8a858c', belly: '#e9e6e6', stripe: '#3f3b42', eye: '#9db04a', stripes: 0.95 },
  '#f2efe8': { fur: '#f2efe8', belly: '#fffdf8', stripe: '#dfd6c6', eye: '#69a5c9', stripes: 0.4 },
  '#5c3a2e': { fur: '#5c3a2e', belly: '#8a6248', stripe: '#2e1a14', eye: '#c98f2c', stripes: 0.8 },
  '#e8a882': { fur: '#e8a882', belly: '#fff2e4', stripe: '#c0714c', eye: '#8fae58', stripes: 0.7 },
  '#7a9e8e': { fur: '#7a9e8e', belly: '#e2eee6', stripe: '#436457', eye: '#d0a83c', stripes: 0.8 },
  '#9a8ab8': { fur: '#9a8ab8', belly: '#ece6f5', stripe: '#5d4e80', eye: '#d8b048', stripes: 0.7 },
  '#2a3a5c': { fur: '#2a3a5c', belly: '#53658c', stripe: '#141d33', eye: '#d9b24a', stripes: 0.8 },
};
export const DEFAULT_FUR = '#1e1a21';
const coatOf = (hex) => COATS[hex] || COATS[DEFAULT_FUR];

const turnTo = (from, to) => (((to - from) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
const clamp = THREE.MathUtils.clamp;
const between = (a, b) => a + Math.random() * (b - a);

// What a cat left sitting gets up to: [action, seconds, how often]
const PASTIMES = [['groom', 6.2, 4], ['yawn', 2, 2], ['loaf', 9, 2], ['stretch', 2.2, 1]];
function pastime() {
  let n = Math.random() * PASTIMES.reduce((sum, p) => sum + p[2], 0);
  return PASTIMES.find((p) => (n -= p[2]) < 0);
}

export function createCat(scene, still = false, furHex = DEFAULT_FUR) {
  const root = new THREE.Group();
  const tip = new THREE.Group();
  const body = new Cat(coatOf(furHex));
  root.add(tip);
  tip.add(body.group);
  tip.position.y = CHEST;
  body.group.scale.setScalar(SIZE);
  body.group.position.y = -CHEST - 0.01;
  body.group.rotation.y = Math.PI;
  scene.add(root);

  const last = new THREE.Vector3();
  let shown = 0; // the way the body really points, easing after yaw
  let speed = 0;
  let idle = 0;
  let change = 0; // when the current idle action gives way to the next
  let settled = '';
  let frame = 16; // ms per frame, averaged
  let seen = 0;
  let thin = 1;

  const cat = {
    root, yaw: 0, yawTarget: 0, look: 1, sit: 0, sitTarget: 0, moving: false, path: null, hopState: null, purr: 0,
    get pos() { return root.position; },
    get busy() { return this.moving || !!this.path || !!this.hopState; },
    setFur(hex) { body.setCoat(coatOf(hex)); },
    pet(amount) { this.purr = Math.min(1, this.purr + amount); },
    meow() { body.triggerMeow(); },
    /** Dab at a world position with the paw on that side. */
    tap(at) {
      root.updateMatrixWorld(true);
      body.reach.copy(at);
      body.group.worldToLocal(body.reach);
      body.reachPaw = body.reach.x > 0 ? 1 : 0;
      body.reach.clampLength(0, 0.5);
      body.startIdleAction('tap');
      change = 0.5;
    },
    watch(at) { body.setLookTarget(at); },
    /** look: 1 turns it round to whoever is following it. */
    set({ pos, yaw, sit, look }) {
      if (pos) root.position.copy(pos);
      if (look != null) this.look = look;
      if (yaw != null) { this.yaw = this.yawTarget = yaw; shown = yaw + this.look * TO_VIEWER; }
      if (sit != null) this.sit = this.sitTarget = sit;
      this.path = this.hopState = null;
      this.moving = false;
      last.copy(root.position);
      settle();
    },
    // 점들을 지나는 길을 따라 걷는다 (속도 m/s)
    walk(points, pace = 1.1) {
      const pts = points.map((p) => p.clone().setY(0));
      const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.3);
      this.sitTarget = 0;
      if (still) {
        const t = c.getTangentAt(1);
        this.set({ pos: pts[pts.length - 1], yaw: Math.atan2(-t.x, -t.z) });
        return Promise.resolve();
      }
      return new Promise((res) => { this.path = { c, len: c.getLength(), s: 0, v: 0, pace, res }; this.moving = true; });
    },
    stop() { if (this.path) { const r = this.path.res; this.path = null; r(); } this.moving = false; },
    face(yaw) { this.yawTarget = yaw; if (still) this.set({ yaw }); },
    /** Crouch, spring, land. `ms` is the time in the air; a running cat skips the crouch. */
    hop(to, ms = 650) {
      if (still) { root.position.copy(to); return Promise.resolve(); }
      const gather = speed > 1 ? 0 : GATHER;
      if (gather) body.startIdleAction('crouch');
      return new Promise((res) => { this.hopState = { from: root.position.clone(), to: to.clone(), t: -gather / ms, ms, res }; });
    },

    update(dt) {
      if (still) { settle(); return; }
      keepUp();
      if (this.path) {
        const p = this.path;
        p.v = Math.min(p.pace, p.v + 9 * dt, 0.35 + Math.sqrt(10 * (p.len - p.s)));
        p.s = Math.min(p.len, p.s + p.v * dt);
        const u = p.s / p.len;
        root.position.copy(p.c.getPointAt(u));
        const tg = p.c.getTangentAt(Math.min(u, 0.999));
        this.yawTarget = Math.atan2(-tg.x, -tg.z);
        if (p.s >= p.len) { this.path = null; this.moving = false; p.res(); }
      }

      let airborne = false;
      let pitch = 0;
      if (this.hopState) {
        const h = this.hopState;
        h.t = Math.min(1, h.t + (dt * 1000) / h.ms);
        if (h.t > 0) {
          const up = h.to.y - h.from.y;
          const arc = 0.13 + Math.abs(up) * 0.25;
          root.position.lerpVectors(h.from, h.to, h.t);
          root.position.y += 4 * arc * h.t * (1 - h.t);
          const along = Math.hypot(h.to.x - h.from.x, h.to.z - h.from.z) + 0.25;
          const climb = Math.atan2(up + 4 * arc * (1 - 2 * h.t), along);
          pitch = clamp(climb * 0.8, -0.6, 0.95) * (1 - THREE.MathUtils.smoothstep(h.t, 0.8, 1));
          airborne = h.t < 1;
          body.leap = h.t;
        }
        if (h.t >= 1) { this.hopState = null; body.onLand(); h.res(); }
      }
      tip.rotation.x += (pitch - tip.rotation.x) * (1 - Math.exp(-dt * 22));

      // Real ground speed drives the gait, so the paws never skate
      const moved = Math.hypot(root.position.x - last.x, root.position.z - last.z) / Math.max(dt, 1e-3);
      last.copy(root.position);
      speed = this.moving ? moved / SIZE : 0;

      this.yaw += turnTo(this.yaw, this.yawTarget) * (1 - Math.exp(-dt * 9));
      const free = !this.busy;
      idle = free && Math.abs(turnTo(this.yaw, this.yawTarget)) < 0.3 ? idle + dt : 0;
      this.sit += (this.sitTarget - this.sit) * (1 - Math.exp(-dt * 6));
      const facing = this.yaw + (this.look && (idle > 1.2 || this.sitTarget) ? TO_VIEWER : 0);
      const turn = turnTo(shown, facing);
      const step = clamp(turn * (1 - Math.exp(-dt * (free ? 7 : 14))), -7 * dt, 7 * dt);
      shown += free ? step : turn * (1 - Math.exp(-dt * 14));
      root.rotation.y = shown;
      body.bend += (clamp(turn * 0.9, -0.7, 0.7) - body.bend) * (1 - Math.exp(-dt * 10));

      const turning = free && Math.abs(turn) > 0.12;
      if (!free || turning) change = 0;
      else if ((this.sitTarget || idle > 4) && body.idleAction !== 'tap' || body.idleAction === 'tap') {
        change -= dt;
        if (change <= 0) {
          const next = body.idleAction === 'sit' && !this.purr ? pastime() : ['sit', between(4, 9)];
          body.startIdleAction(next[0]);
          change = next[1];
        }
        if (this.purr > 0.2 && body.idleAction !== 'sit' && body.idleAction !== 'tap') change = 0;
      }
      if (this.purr > 0) this.purr = Math.max(0, this.purr - dt * 0.35);
      body.purr += (this.purr - body.purr) * (1 - Math.exp(-dt * 8));
      body.update(dt, speed, !airborne, speed > 4, turning);
    },
  };

  /** Give up layers of fur on a device that draws too slowly. */
  function keepUp() {
    const now = performance.now();
    const ms = now - seen;
    seen = now;
    if (ms > 400 || thin > 8) return; // the tab was away, or nothing is left to drop
    frame += (Math.min(ms, 70) - frame) * 0.04; // one long hiccup is not a slow device
    if (frame < 30) return;
    thin = thin < 4 ? thin * 2 : 9;
    body.thinFur(thin);
    frame = 16;
  }

  /** Jump straight to the resting pose: for a cat put somewhere, and for reduced motion. */
  function settle() {
    const pose = `${cat.sitTarget}|${cat.purr > 0}|${cat.yawTarget}|${cat.look}`;
    if (still) {
      cat.yaw = cat.yawTarget;
      cat.sit = cat.sitTarget;
      shown = cat.yaw + (cat.moving ? 0 : cat.look * TO_VIEWER);
      cat.purr = Math.max(0, cat.purr - 0.006);
      if (pose === settled) { root.rotation.y = shown; return; }
      settled = pose;
      body.purr = cat.purr;
    }
    root.rotation.y = shown;
    tip.rotation.x = body.bend = speed = idle = 0;
    body.endIdleAction();
    if (cat.sitTarget) { body.startIdleAction('sit'); change = between(3, 6); }
    for (let i = 0; i < 40; i++) body.update(0.05);
  }
  return cat;
}
