import * as THREE from 'three';
import { createCat } from './cat.js';

/* The corridor's 3D cat, living on the 2D shelf.
   Its small canvas rides along with it, so only the cat is ever rendered, however tall the page is. */

const VIEW = 1.5; // world units across the canvas
const FEET = 0.8; // how far down the canvas its feet are
const TO_CAMERA = Math.PI;
const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** Throws when WebGL is unavailable; the page then keeps its drawn cat. */
export function createShelfCat(fur) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#fff4e4', '#7fa58f', 2.2));
  const sun = new THREE.DirectionalLight('#ffe7c0', 3);
  sun.position.set(-2, 4, 5);
  scene.add(sun);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.2, 32), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.28 }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  const cat = createCat(scene, STILL, fur);
  const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 20);

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pet';
  button.setAttribute('aria-label', '摸摸貓');
  button.append(renderer.domElement);
  button.addEventListener('click', () => { cat.pet(1); cat.jiggle(); });

  let stage = null; // element the cat moves across
  let scale = 1; // CSS px per world unit
  let seat = '.perch';
  let trip = null; // { seat, arrived } while travelling
  let run = null;
  let idle = 0;
  let nextStroll = 7;

  const seatOf = (el) => (el.dataset.year ? `.slot[data-year="${el.dataset.year}"]` : '.perch');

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
      pos: at(Math.max(room, Math.min(innerWidth - room, x)), el.querySelector('.lip').getBoundingClientRect().top + 9),
      yaw: TO_CAMERA + (fromLeft ? 0.5 : -0.5),
    };
  }

  const faceAlong = (from, to) => cat.face(Math.atan2(from.x - to.x, to.y > from.y + 0.1 ? 0.4 : -0.4));

  function runTo(to, seconds) {
    if (STILL) { cat.pos.copy(to); return Promise.resolve(); }
    faceAlong(cat.pos, to);
    return new Promise((done) => { run = { from: cat.pos.clone(), to, t: 0, seconds, done }; });
  }

  async function travel(to, stroll) {
    const from = cat.pos.clone();
    const dx = to.x - from.x;
    const dy = Math.abs(to.y - from.y);
    if (dy < 0.1) {
      if (stroll) return runTo(to, Math.abs(dx) / 0.6);
      // Dash most of the way, then pounce.
      const pounce = Math.min(Math.abs(dx), 0.9);
      if (Math.abs(dx) > pounce) await runTo(to.clone().setX(to.x - Math.sign(dx) * pounce), Math.min(0.45, (Math.abs(dx) - pounce) / 6));
      faceAlong(cat.pos, to);
      return cat.hop(to, 380);
    }
    const hops = Math.max(1, Math.round(dy / 1.25));
    for (let i = 1; i <= hops; i++) {
      const next = from.clone().lerp(to, i / hops);
      faceAlong(cat.pos, next);
      await cat.hop(next, Math.max(190, Math.min(430, 950 / hops)));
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
    const mine = { seat: target };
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
    cat.hopState = null;
    cat.moving = false;
    const el = stage.querySelector(seat) || stage.querySelector('.perch');
    seat = seatOf(el);
    idle = 0;
    const book = stage.querySelector('.book');
    scale = book ? book.offsetHeight * 1.1 : el.offsetHeight / 0.66;
    button.style.width = `${scale * 0.36}px`;
    button.style.height = `${scale * 0.56}px`;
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

  let last = 0;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!button.isConnected || document.body.classList.contains('reading')) return;
    if (run) {
      run.t = Math.min(1, run.t + dt / run.seconds);
      cat.pos.lerpVectors(run.from, run.to, run.t);
      cat.moving = run.t < 1;
      cat.phase += (run.from.distanceTo(run.to) / run.seconds) * dt / 0.16;
      if (run.t === 1) { const { done } = run; run = null; done(); }
    }
    cat.update(dt, now / 1000);
    if (!trip && !STILL) { idle += dt; wander(); }

    shadow.visible = !cat.hopState;
    shadow.position.copy(cat.pos);
    const middle = cat.pos.y + VIEW * (FEET - 0.5);
    const far = VIEW / 2 / Math.tan(THREE.MathUtils.degToRad(10));
    camera.position.set(cat.pos.x, middle + far * 0.16, far);
    camera.lookAt(cat.pos.x, middle, 0);
    renderer.render(scene, camera);
    button.style.transform = `translate(${cat.pos.x * scale}px, ${-cat.pos.y * scale}px) translate(-50%, -100%)`;
  });

  return { mount, goTo, setFur: (hex) => cat.setFur(hex), cheer: async () => { cat.jiggle(); await wait(STILL ? 0 : 160); } };
}
