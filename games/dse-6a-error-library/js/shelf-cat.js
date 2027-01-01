import * as THREE from 'three';
import { createCat } from './cat.js';

/* The corridor's 3D cat, living on the 2D shelf.
   Its small canvas rides along with it, so only the cat is ever rendered, however tall the page is. */

const VIEW = 1.5; // world units across the canvas
const FEET = 0.8; // how far down the canvas its feet are
const TO_CAMERA = Math.PI;
const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

function softDisc() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const fade = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  fade.addColorStop(0, '#0009');
  fade.addColorStop(1, '#0000');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Throws when WebGL is unavailable; the page then keeps its drawn cat. */
export function createShelfCat(fur) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#fff4e4', '#7fa58f', 2.2));
  const sun = new THREE.DirectionalLight('#ffe7c0', 3);
  sun.position.set(-2, 4, 5);
  scene.add(sun);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.42), new THREE.MeshBasicMaterial({ map: softDisc(), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  const cat = createCat(scene, STILL, fur);
  const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 20);

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pet';
  button.setAttribute('aria-label', '摸摸貓');
  button.append(renderer.domElement);
  button.addEventListener('click', () => { cat.pet(1); cat.meow(); });

  let stage = null; // element the cat moves across
  let scale = 1; // CSS px per world unit
  let seat = '.perch';
  let trip = null; // { seat, arrived } while travelling
  let run = null; // { to, top speed, delay, v, done } while on foot
  let mouse = null; // { x, y, at }: what it watches when sitting
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') mouse = { x: e.clientX, y: e.clientY, at: performance.now() }; });
  let idle = 0;
  let nextStroll = 7;

  const seatOf = (el) => (el.dataset.year ? `.slot[data-year="${el.dataset.year}"]` : '.perch');

  const plankY = (lip) => Math.round(stage.getBoundingClientRect().top - lip.getBoundingClientRect().top - 9) / scale;

  function spotOn(el) {
    const origin = stage.getBoundingClientRect();
    const at = (x, y) => new THREE.Vector3((x - origin.left) / scale, (origin.top - y) / scale, 0);
    const book = el.querySelector('.book');
    if (!book) {
      const r = el.getBoundingClientRect();
      return { pos: at(r.left + r.width / 2, r.bottom), yaw: TO_CAMERA + 0.35 };
    }
    // Stand beside the book on the side it came from, so the cover stays visible.
    const slot = el.getBoundingClientRect();
    const middle = slot.left + slot.width / 2;
    const fromLeft = cat.pos.x * scale + origin.left < middle;
    const room = scale * 0.24;
    const x = middle + (fromLeft ? -1 : 1) * book.offsetWidth * 0.5;
    return {
      pos: at(Math.max(room, Math.min(innerWidth - room, x)), 0).setY(plankY(el.querySelector('.lip'))),
      yaw: TO_CAMERA + (fromLeft ? 0.5 : -0.5),
    };
  }

  const faceAlong = (from, to) => cat.face(Math.atan2(from.x - to.x, to.y > from.y + 0.1 ? 0.4 : -0.4));

  function runTo(to, top, delay = 0) {
    if (STILL) { cat.pos.copy(to); return Promise.resolve(); }
    faceAlong(cat.pos, to);
    return new Promise((done) => { run = { to, top, delay, v: 0, done }; });
  }

  async function travel(to, stroll) {
    const from = cat.pos.clone();
    const dx = to.x - from.x;
    const dy = Math.abs(to.y - from.y);
    if (dy < 0.1) {
      faceAlong(from, to);
      if (stroll) return runTo(to, 0.62, 0.45); // gets up and turns first
      // Dash most of the way, then pounce.
      const pounce = Math.min(Math.abs(dx), 0.95);
      if (Math.abs(dx) > pounce + 0.3) await runTo(to.clone().setX(to.x - Math.sign(dx) * pounce), 6);
      return cat.hop(to, 260 + pounce * 180);
    }
    // One leap per shelf, landing on each plank on the way
    const between = (y) => (y - from.y) * (y - to.y) < -0.1;
    const planks = new Set([...stage.querySelectorAll('.lip')].map(plankY).filter(between));
    const stops = [...planks].map((y) => from.clone().lerp(to, (y - from.y) / (to.y - from.y)));
    stops.sort((a, b) => Math.abs(a.y - from.y) - Math.abs(b.y - from.y)).push(to);
    for (const next of stops) {
      faceAlong(cat.pos, next);
      await cat.hop(next, Math.max(190, Math.min(460, 1000 / stops.length)));
    }
  }

  /** Resolves on arrival. A later trip replaces this one, and the replaced promise never resolves. */
  function goTo(el, { stroll = false } = {}) {
    const target = seatOf(el);
    idle = 0;
    if (trip?.seat === target) return trip.arrived;
    if (seat === target && !trip) return Promise.resolve();
    run = null;
    cat.hopState = null;
    cat.moving = false;
    cat.sitTarget = 0;
    const { pos, yaw } = spotOn(el);
    const mine = { seat: target, pos };
    trip = mine;
    mine.arrived = new Promise((done) => {
      travel(pos, stroll).then(() => {
        if (trip !== mine) return;
        trip = null;
        seat = target;
        cat.face(yaw);
        cat.sitTarget = 1;
        done();
      });
    });
    return mine.arrived;
  }

  /** Put the cat into a freshly drawn page, where it last sat if that place still exists. */
  function mount(element) {
    stage = element;
    trip = null;
    run = null;
    const el = stage.querySelector(seat) || stage.querySelector('.perch');
    seat = seatOf(el);
    idle = 0;
    const book = stage.querySelector('.book');
    scale = book ? book.offsetHeight * 1.1 : el.offsetHeight / 0.66;
    button.style.width = `${scale * 0.4}px`;
    button.style.height = `${scale * 0.62}px`;
    renderer.setSize(VIEW * scale, VIEW * scale);
    stage.append(button);
    const { pos, yaw } = spotOn(el);
    cat.set({ pos, yaw, sit: 1, look: 0 });
  }

  /** When left alone it strolls to another book, and it catches up when the page scrolls away from it. */
  function wander() {
    const inView = (el) => { const r = el.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; };
    const me = button.getBoundingClientRect();
    const middle = (me.top + me.bottom) / 2;
    const lost = middle < 0 || middle > innerHeight;
    if (idle < (lost ? 0.5 : nextStroll)) return;
    idle = 0;
    nextStroll = 6 + Math.random() * 6;
    const places = [...stage.querySelectorAll('.slot')].filter((el) => inView(el) && seatOf(el) !== seat);
    const beside = places.filter((el) => Math.abs(spotOn(el).pos.y - cat.pos.y) < 0.1);
    const choice = beside.length && !lost && Math.random() < 0.7 ? beside : places;
    if (choice.length) goTo(choice[Math.floor(Math.random() * choice.length)], { stroll: true });
  }

  /** Its destination on the way there; once seated, the mouse, until that rests and it looks about again. */
  const eye = new THREE.Vector3();
  function gaze(now) {
    if (trip) return eye.copy(trip.pos).setZ(0.1);
    if (!mouse || now - mouse.at > 2500) return null;
    const origin = stage.getBoundingClientRect();
    return eye.set((mouse.x - origin.left) / scale, (origin.top - mouse.y) / scale, 0.9);
  }

  /** Dab the book open. */
  async function cheer() {
    const book = stage.querySelector(seat)?.querySelector('.book');
    if (STILL || !book) return;
    const r = book.getBoundingClientRect();
    const origin = stage.getBoundingClientRect();
    cat.tap(eye.set((r.left + r.width / 2 - origin.left) / scale, (origin.top - r.top - r.height * 0.55) / scale, 0.1));
    await wait(210);
  }

  let last = 0;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!button.isConnected || document.body.classList.contains('reading')) return;
    if (run?.delay > 0) run.delay -= dt;
    else if (run) {
      // Speed up, then ease into the stop
      const left = run.to.x - cat.pos.x;
      run.v = Math.min(run.top, run.v + run.top * 7 * dt, 0.25 + Math.sqrt(2 * run.top * 5 * Math.abs(left)));
      const step = run.v * dt;
      cat.moving = true;
      if (step < Math.abs(left)) cat.pos.x += Math.sign(left) * step;
      else { cat.pos.copy(run.to); cat.moving = false; const { done } = run; run = null; done(); }
    }
    cat.watch(gaze(now));
    cat.update(dt);
    if (!trip && !STILL) { idle += dt; wander(); }

    shadow.visible = !cat.hopState || cat.hopState.t < 0;
    shadow.position.copy(cat.pos);
    shadow.rotation.z = cat.root.rotation.y + Math.PI / 2;
    const middle = cat.pos.y + VIEW * (FEET - 0.5);
    const far = VIEW / 2 / Math.tan(THREE.MathUtils.degToRad(10));
    camera.position.set(cat.pos.x, middle + far * 0.16, far);
    camera.lookAt(cat.pos.x, middle, 0);
    renderer.render(scene, camera);
    button.style.transform = `translate(${cat.pos.x * scale}px, ${-cat.pos.y * scale}px) translate(-50%, -100%)`;
  });

  return { mount, goTo, setFur: (hex) => cat.setFur(hex), cheer };
}
