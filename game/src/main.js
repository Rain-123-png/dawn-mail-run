// main.js — boots Dawn Mail Run: renderer, world, plane, missions, HUD,
// cameras (chase and cockpit), particles, and the game-state flow from
// title screen to final grade. Also handles ?pose= screenshot framings.
import * as THREE from '../vendor/three.module.min.js';
import { buildWorld, RUNWAYS, DROP_RAFT, groundHeight } from './terrain.js';
import { buildSky } from './sky.js';
import { buildAircraft } from './aircraft.js';
import { createFlight } from './flight-model.js';
import { createMissions } from './missions.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 9000);

const world = buildWorld(scene);
const sky = buildSky(scene);
const aircraft = buildAircraft();
scene.add(aircraft.group);
const flight = createFlight();
const hud = createHud(document.getElementById('hud'));
const audio = createAudio();

const titleEl = document.getElementById('title');
const bannerEl = document.getElementById('banner');
const bannerTitle = document.getElementById('bannerTitle');
const bannerSub = document.getElementById('bannerSub');
const endEl = document.getElementById('endcard');
const pausedEl = document.getElementById('paused');
let bannerTimer = 0;

function showBanner(title, sub) {
  bannerTitle.textContent = title;
  bannerSub.textContent = sub ?? '';
  bannerEl.classList.remove('hidden');
  bannerEl.style.animation = 'none';
  void bannerEl.offsetWidth; // restart the entrance animation
  bannerEl.style.animation = '';
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => bannerEl.classList.add('hidden'), 3400);
}

// --- particles: one small pool for dust, spray and ring sparkle ------------
const PARTICLE_MAX = 900;
const particleGeo = new THREE.BufferGeometry();
const particlePos = new Float32Array(PARTICLE_MAX * 3);
const particleCol = new Float32Array(PARTICLE_MAX * 3);
particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePos, 3));
particleGeo.setAttribute('color', new THREE.BufferAttribute(particleCol, 3));
const particles = new THREE.Points(particleGeo, new THREE.PointsMaterial({
  size: 1.15, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false,
}));
particles.frustumCulled = false;
scene.add(particles);
const particlePool = [];

function burst(origin, count, colorHex, spread, up, life = 1.1) {
  const color = new THREE.Color(colorHex);
  for (let i = 0; i < count; i++) {
    if (particlePool.length >= PARTICLE_MAX) particlePool.shift();
    particlePool.push({
      pos: origin.clone(),
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * spread, Math.random() * up, (Math.random() - 0.5) * spread,
      ),
      color, age: 0, life: life * (0.6 + Math.random() * 0.7),
    });
  }
}

function updateParticles(dt) {
  for (let i = particlePool.length - 1; i >= 0; i--) {
    const p = particlePool[i];
    p.age += dt;
    if (p.age > p.life) { particlePool.splice(i, 1); continue; }
    p.vel.y -= 3.4 * dt;
    p.vel.multiplyScalar(1 - dt * 1.1);
    p.pos.addScaledVector(p.vel, dt);
  }
  particlePool.forEach((p, i) => {
    particlePos.set([p.pos.x, p.pos.y, p.pos.z], i * 3);
    const fade = 1 - p.age / p.life;
    particleCol.set([p.color.r * fade, p.color.g * fade, p.color.b * fade], i * 3);
  });
  particleGeo.setDrawRange(0, particlePool.length);
  particleGeo.attributes.position.needsUpdate = true;
  particleGeo.attributes.color.needsUpdate = true;
}

// --- game state --------------------------------------------------------------
let mode = 'title'; // title | flying | paused | finished | crashed
let cameraMode = 'chase';
let stallHornAt = 0;
let panelAt = 0;

const missions = createMissions(scene, {
  banner: showBanner,
  toast: (text) => hud.toast(text),
  sound(name, arg) {
    if (name === 'ringChime') {
      audio.ringChime();
      const ring = missions.objective();
      if (ring) burst(new THREE.Vector3(ring.x, ring.y, ring.z), 26, 0xffc978, 9, 4, 0.9);
    } else if (name === 'touchdown') audio.touchdown(arg);
    else if (name === 'dropWhistle') audio.dropWhistle();
    else if (name === 'splash') audio.splash();
  },
  finish(result) {
    mode = 'finished';
    audio.fanfare();
    const mins = Math.floor(result.elapsed / 60);
    const secs = String(Math.floor(result.elapsed % 60)).padStart(2, '0');
    document.getElementById('endTitle').textContent = 'Sortie complete';
    document.getElementById('endText').textContent =
      'Every letter delivered and the kettle is already on. ' + missions.grade() + '.';
    document.getElementById('endStats').innerHTML = [
      ['Final score', result.score],
      ['Sortie time', `${mins}:${secs}`],
      ['Time bonus', `+${result.timeBonus}`],
      ['Landings', result.landings.join(', ') || '—'],
      ['Fuel remaining', `${Math.round(flight.state.fuel * 100)}%`],
      ['Airframe', `${Math.round((1 - flight.state.damage) * 100)}%`],
    ].map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('');
    endEl.classList.remove('hidden');
  },
});

function startSortie() {
  flight.spawnAt(RUNWAYS[0]);
  missions.reset();
  mode = 'flying';
  titleEl.classList.add('hidden');
  endEl.classList.add('hidden');
  pausedEl.classList.add('hidden');
  audio.ensureStarted();
}

function crashSortie(reason) {
  mode = 'crashed';
  audio.crash();
  burst(flight.state.position.clone(), 70, 0x9a8f80, 13, 8, 1.6);
  burst(flight.state.position.clone(), 30, 0xff8a4d, 8, 6, 1.1);
  const lines = {
    ditched: 'She ditched in the bay. The mail is soggy and the harbour crew are rowing out.',
    crash: 'A heavy arrival. She will fly again after some panel-beating and strong tea.',
    terrain: 'The hillside won that argument. She will fly again after some repairs.',
  };
  document.getElementById('endTitle').textContent = 'She\'s down';
  document.getElementById('endText').textContent = lines[reason] ?? lines.crash;
  document.getElementById('endStats').innerHTML = [
    ['Score so far', missions.score],
    ['Mission reached', missions.stage?.title ?? '—'],
  ].map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('');
  setTimeout(() => endEl.classList.remove('hidden'), 900);
}

const input = createInput(canvas, (action) => {
  if (action === 'confirm' || action === 'pointer') {
    if (mode === 'title' || mode === 'finished' || mode === 'crashed') startSortie();
  }
  if (mode !== 'flying' && action !== 'pause') return;
  if (action === 'drop') {
    if (!missions.dropCrate(flight) && missions.mailAboard) {
      hud.toast('Too low or too slow to drop — get airborne first');
    }
  }
  if (action === 'camera') {
    cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase';
    aircraft.setCockpitMode(cameraMode === 'cockpit');
    hud.toast(cameraMode === 'cockpit' ? 'Cockpit view' : 'Chase view');
  }
  if (action === 'restart') startSortie();
  if (action === 'mute') hud.toast(audio.toggleMute() ? 'Sound off' : 'Sound on');
  if (action === 'pause') {
    if (mode === 'flying') { mode = 'paused'; pausedEl.classList.remove('hidden'); }
    else if (mode === 'paused') { mode = 'flying'; pausedEl.classList.add('hidden'); }
  }
});

document.getElementById('startBtn').addEventListener('click', startSortie);
document.getElementById('againBtn').addEventListener('click', startSortie);
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- cameras -----------------------------------------------------------------
const camPos = new THREE.Vector3(-40, 30, 60);
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q1 = new THREE.Quaternion();
const _e1 = new THREE.Euler();

function updateCamera(dt, snap = false) {
  const pos = flight.state.position;
  if (cameraMode === 'cockpit') {
    _v1.set(-0.42, 0.95, -0.3).applyQuaternion(flight.state.quaternion).add(pos);
    camera.position.copy(_v1);
    camera.quaternion.copy(flight.state.quaternion);
    camera.rotateX(0.045); // look a touch over the panel, like a pilot does
    camera.fov += ((68) - camera.fov) * Math.min(1, dt * 4);
  } else {
    // Chase: behind and above, following heading fully but bank only a
    // little, so the horizon stays readable while the plane dances.
    const heading = flight.derive().heading;
    const bank = flight.derive().bank;
    _e1.set(0.16, -heading, -bank * 0.32, 'YXZ');
    _q1.setFromEuler(_e1);
    const dist = 17.5 + flight.state.speed * 0.055;
    _v1.set(0, 3.4, dist).applyQuaternion(_q1).add(pos);
    // Never let the camera bury itself in a hillside.
    _v1.y = Math.max(_v1.y, groundHeight(_v1.x, _v1.z) + 2.2, 2.2);
    if (snap) camPos.copy(_v1);
    else camPos.lerp(_v1, 1 - Math.exp(-dt * 3.4));
    camera.position.copy(camPos);
    _v2.set(0, 0, -1).applyQuaternion(flight.state.quaternion);
    _v2.multiplyScalar(20).add(pos);
    _v2.y += 1.2;
    camera.lookAt(_v2);
    const targetFov = 62 + Math.max(0, flight.state.speed - 42) * 0.22;
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 3);
  }
  camera.updateProjectionMatrix();
}

// --- screenshot poses ----------------------------------------------------------
// ?pose=cover|cockpit|harbour|landing freezes a composed moment of real
// gameplay (same renderer, same HUD) so screenshots show the game itself.
const POSES = {
  cover: {
    stage: 'rings', camera: 'chase',
    pos: [118, 112, 42], headingDeg: 58, pitchDeg: 4, bankDeg: 27,
    speed: 49, throttle: 0.72, fuel: 0.84, score: 320, elapsed: 96, vsi: 2.2,
  },
  cockpit: {
    stage: 'land-home', camera: 'cockpit',
    pos: [-320, 60, 34], headingDeg: 94, pitchDeg: -4, bankDeg: -7,
    speed: 35, throttle: 0.34, fuel: 0.46, score: 1870, elapsed: 402, vsi: -1.8,
  },
  harbour: {
    stage: 'drop', camera: 'chase',
    pos: [298, 68, -208], headingDeg: 44, pitchDeg: -2, bankDeg: -19,
    speed: 44, throttle: 0.58, fuel: 0.66, score: 640, elapsed: 188, vsi: -0.6,
  },
  landing: {
    stage: 'land-home', camera: 'chase',
    pos: [58, RUNWAYS[0].elev + 5.2, 2], headingDeg: 90, pitchDeg: 5, bankDeg: 0,
    speed: 31, throttle: 0.12, fuel: 0.31, score: 2140, elapsed: 512, vsi: -0.9,
    toast: 'Smooth landing +200',
  },
};

const poseName = new URLSearchParams(location.search).get('pose');
const pose = poseName ? POSES[poseName] : null;
if (pose) {
  mode = 'flying';
  titleEl.classList.add('hidden');
  flight.spawnAt(RUNWAYS[0]);
  flight.state.position.set(...pose.pos);
  _e1.set(
    -THREE.MathUtils.degToRad(pose.pitchDeg),
    -THREE.MathUtils.degToRad(pose.headingDeg),
    -THREE.MathUtils.degToRad(pose.bankDeg),
    'YXZ',
  );
  flight.state.quaternion.setFromEuler(_e1);
  flight.state.speed = pose.speed;
  flight.state.throttle = pose.throttle;
  flight.state.fuel = pose.fuel;
  flight.state.onGround = false;
  missions.reset();
  missions.poseStage(pose.stage);
  missions.poseStats(pose.score ?? 0, pose.elapsed ?? 0);
  flight.state.verticalSpeed = pose.vsi ?? 0;
  cameraMode = pose.camera;
  aircraft.setCockpitMode(cameraMode === 'cockpit');
  if (pose.toast) hud.toast(pose.toast, true);
  updateCamera(1, true);
}

// --- main loop -----------------------------------------------------------------
window.__flight = flight; // handy for debugging in the console
window.__missions = missions;
const clock = new THREE.Clock();
let elapsed = 0;
let frames = 0;

function objectiveScreen() {
  const obj = missions.objective();
  if (!obj) return { screen: null, bearing: null };
  const target = new THREE.Vector3(obj.x, obj.y, obj.z);
  const dist = target.distanceTo(flight.state.position);
  const bearing = (THREE.MathUtils.radToDeg(Math.atan2(
    obj.x - flight.state.position.x, -(obj.z - flight.state.position.z),
  )) + 360) % 360;
  _v1.copy(target).project(camera);
  const behind = _v1.z > 1;
  let x = (_v1.x * 0.5 + 0.5) * window.innerWidth;
  let y = (-_v1.y * 0.5 + 0.5) * window.innerHeight;
  if (behind) { x = window.innerWidth - x; y = window.innerHeight - 120; }
  return { screen: { x, y, dist, label: obj.label }, bearing };
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 1 / 30);
  elapsed += dt;
  frames++;

  let controls = { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0, brake: false };
  if (mode === 'flying' && !pose) {
    controls = input.read(dt);
    const events = [];
    const subSteps = 2;
    for (let i = 0; i < subSteps; i++) {
      events.push(...flight.step(dt / subSteps, controls));
    }
    for (const ev of events) {
      if (ev.type === 'touchdown') {
        audio.touchdown(ev.quality);
        const dustAt = flight.state.position.clone();
        dustAt.y = groundHeight(dustAt.x, dustAt.z) + 0.6;
        burst(dustAt, ev.quality === 'smooth' ? 14 : 30, 0xd8c49a, 7, 2.6, 1.2);
      }
      if (ev.type === 'stall') hud.toast('Stall! Nose down, add power');
      if (ev.type === 'fuel-empty') hud.toast('Tank dry — glide to a strip');
      if (ev.type === 'crash') crashSortie(ev.reason);
    }
    missions.update(dt, flight, events);
    if (flight.state.stalled && elapsed - stallHornAt > 0.85) {
      stallHornAt = elapsed;
      audio.stallHorn();
    }
  } else if (mode === 'title') {
    // Attract mode: slow orbit around the parked plane at dawn.
    flight.spawnAt(RUNWAYS[0]);
    flight.state.throttle = 0.16;
    const a = elapsed * 0.11;
    camera.position.set(
      flight.state.position.x + Math.cos(a) * 26,
      flight.state.position.y + 7.5,
      flight.state.position.z + Math.sin(a) * 26,
    );
    camera.lookAt(flight.state.position.x, flight.state.position.y + 1, flight.state.position.z);
  }

  aircraft.group.position.copy(flight.state.position);
  aircraft.group.quaternion.copy(flight.state.quaternion);
  const rpm = flight.state.fuel > 0 ? 0.14 + flight.state.throttle * 0.86 : 0.05;
  aircraft.animate(dt, elapsed, { ...controls, throttle: flight.state.throttle }, pose ? 0.75 : rpm);
  if (cameraMode === 'cockpit' && elapsed - panelAt > 0.05) {
    panelAt = elapsed;
    aircraft.updatePanel({
      speedKt: flight.speedKt, altFt: flight.altFt, headingDeg: flight.headingDeg,
      pitch: flight.pitch, bank: flight.bank, vsiFpm: flight.vsiFpm,
      turnRate: flight.state.turnRate, stalled: flight.state.stalled,
      fuel01: flight.state.fuel, mailAboard: missions.mailAboard,
    });
  }

  if (mode !== 'title') updateCamera(dt);
  world.update(elapsed, dt);
  sky.update(elapsed, dt, flight.state.position);
  updateParticles(dt);
  audio.update(pose ? 0 : rpm, flight.state.speed, !flight.state.onGround);

  if (mode !== 'title') {
    const { screen, bearing } = objectiveScreen();
    const stage = missions.stage;
    hud.draw({
      headingDeg: flight.headingDeg,
      objectiveBearingDeg: bearing,
      objective: screen,
      stageTitle: stage?.title ?? 'Dawn Mail Run',
      stageHint: stage?.hint ?? '',
      score: missions.score,
      elapsed: missions.elapsed,
      speedKt: flight.speedKt,
      altFt: flight.altFt,
      pitch: flight.pitch,
      bank: flight.bank,
      vsiFpm: flight.vsiFpm,
      throttle: flight.state.throttle,
      fuel01: flight.state.fuel,
      damage01: flight.state.damage,
      stalled: flight.state.stalled,
      pullUp: !flight.state.onGround && flight.aglFt < 130 && flight.state.verticalSpeed < -6,
      mailAboard: missions.mailAboard,
      cockpit: cameraMode === 'cockpit',
    });
  }

  renderer.render(scene, camera);
  if (pose && frames === 30) window.__poseReady = true;
}

frame();
