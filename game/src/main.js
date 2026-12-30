// main.js — boot, cameras, particles and the game-state flow for
// Dawn Mail Run: title attract orbit -> flying -> paused / finished /
// crashed. Also composes the ?pose= screenshot framings, which freeze real
// gameplay (same renderer, same HUD) at a chosen moment.

import * as THREE from 'three';
import { buildWorld, groundHeight, surfaceAt, RUNWAYS } from './terrain.js';
import { buildSky } from './sky.js';
import { buildAircraft } from './aircraft.js';
import { createMissions } from './missions.js';
import { createFlightState, stepFlight, GEAR_HEIGHT } from './flight-model.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';

const container = document.getElementById('scene');
const hudCanvas = document.getElementById('hud');
const titleCard = document.getElementById('title-card');
const pauseCard = document.getElementById('pause-card');
const endCard = document.getElementById('end-card');
const banner = document.getElementById('banner');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 14000);
const sky = buildSky(scene);
const world = buildWorld(scene);
const aircraft = buildAircraft(scene);
const missions = createMissions(scene);
const hud = createHud(hudCanvas);
const input = createInput(window);
const audio = createAudio();

const START = {
  x: RUNWAYS[0].x - 105,
  y: RUNWAYS[0].elev + GEAR_HEIGHT,
  z: RUNWAYS[0].z,
  heading: Math.PI / 2,
};
let flight = createFlightState(START);
let mode = 'title'; // title | flying | paused | finished | crashed
let cameraMode = 'chase'; // chase | cockpit
let bannerUntil = 0;
const poseName = new URLSearchParams(location.search).get('pose');
const poseMode = ['cover', 'cockpit', 'harbour', 'landing'].includes(poseName);

// ------------------------------------------------------------- particles
const PARTICLE_MAX = 700;
const particleGeo = new THREE.BufferGeometry();
const particlePos = new Float32Array(PARTICLE_MAX * 3);
const particleCol = new Float32Array(PARTICLE_MAX * 3);
particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePos, 3));
particleGeo.setAttribute('color', new THREE.BufferAttribute(particleCol, 3));
const particlePoints = new THREE.Points(particleGeo, new THREE.PointsMaterial({
  size: 1.5, vertexColors: true, transparent: true, opacity: 0.85,
  depthWrite: false, sizeAttenuation: true,
}));
particlePoints.frustumCulled = false;
scene.add(particlePoints);
const particles = [];
function spawnParticles(x, y, z, count, colour, spread, up, life) {
  const c = new THREE.Color(colour);
  for (let i = 0; i < count && particles.length < PARTICLE_MAX; i++) {
    particles.push({
      x, y, z,
      vx: (Math.random() - 0.5) * spread,
      vy: Math.random() * up,
      vz: (Math.random() - 0.5) * spread,
      life: life * (0.6 + Math.random() * 0.7),
      age: 0,
      r: c.r, g: c.g, b: c.b,
    });
  }
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.age += dt;
    if (p.age >= p.life) { particles.splice(i, 1); continue; }
    p.vy -= dt * 2.2;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
  }
  particles.forEach((p, i) => {
    particlePos[i * 3] = p.x;
    particlePos[i * 3 + 1] = p.y;
    particlePos[i * 3 + 2] = p.z;
    const fade = 1 - p.age / p.life;
    particleCol[i * 3] = p.r * fade;
    particleCol[i * 3 + 1] = p.g * fade;
    particleCol[i * 3 + 2] = p.b * fade;
  });
  particleGeo.setDrawRange(0, particles.length);
  particleGeo.attributes.position.needsUpdate = true;
  particleGeo.attributes.color.needsUpdate = true;
}

// ------------------------------------------------------------- flow
function showBanner(title, objective) {
  banner.querySelector('.banner-title').textContent = title;
  banner.querySelector('.banner-objective').textContent = objective;
  banner.classList.add('visible');
  bannerUntil = performance.now() + 3600;
}

function resetSortie() {
  flight = createFlightState(START);
  missions.reset();
  hud.clearSticky();
  endCard.classList.remove('visible');
  pauseCard.classList.remove('visible');
}

function startFlying() {
  resetSortie();
  mode = 'flying';
  titleCard.classList.remove('visible');
  audio.unlock();
  const info = missions.stageInfo;
  showBanner(info.title, info.objective);
}

function endSortie(kind) {
  mode = kind;
  const title = endCard.querySelector('.end-title');
  const body = endCard.querySelector('.end-body');
  if (kind === 'finished') {
    title.textContent = 'Mail delivered!';
    body.innerHTML =
      `The archipelago wakes to letters, parcels and one very smug pilot.<br>` +
      `Score <strong>${missions.state.score}</strong> ` +
      `(time bonus ${missions.state.timeBonus}) · ` +
      `Grade <strong class="grade">${missions.state.grade}</strong>`;
    audio.fanfare();
  } else {
    title.textContent = 'Sortie over';
    body.innerHTML =
      `${flight.crashed || 'The morning run ends early.'}<br>` +
      `Score <strong>${missions.state.score}</strong> — ` +
      `the harbour master will fish out the mail.`;
    audio.sadTrombone();
  }
  audio.silence();
  endCard.classList.add('visible');
}

function handleEvents(events) {
  for (const e of events) {
    if (e.type === 'toast') hud.toast(e.text);
    else if (e.type === 'banner') showBanner(e.title, e.objective);
    else if (e.type === 'ring') {
      audio.chime(e.centre);
      spawnParticles(e.x, e.y, e.z, 42, 0xffd98a, 16, 5, 1.1);
    } else if (e.type === 'ring-clip') {
      audio.thud(true);
      spawnParticles(flight.pos.x, flight.pos.y, flight.pos.z, 24, 0xff9a5c, 10, 3, 0.8);
    } else if (e.type === 'crate-dropped') audio.whistle();
    else if (e.type === 'crate-landed') {
      audio.chime(e.points >= 300);
      if (e.dist > 16) audio.splash();
    } else if (e.type === 'touchdown') {
      audio.thud(e.quality === 'hard' || e.quality === 'rough');
      spawnParticles(flight.pos.x, flight.pos.y - 1, flight.pos.z,
        e.quality === 'smooth' ? 14 : 30, 0xd8c49a, 7, 2.5, 0.9);
    } else if (e.type === 'refuel') audio.chime(true);
    else if (e.type === 'finished') endSortie('finished');
  }
}

// ------------------------------------------------------------- cameras
const chasePos = new THREE.Vector3(START.x - 20, START.y + 6, START.z);
function updateCamera(dt, t, snap = false) {
  const p = flight.pos;
  if (mode === 'title') {
    const a = t * 0.14;
    camera.position.set(p.x + Math.cos(a) * 25, p.y + 6.5, p.z + Math.sin(a) * 25);
    camera.lookAt(p.x, p.y + 1.2, p.z);
    if (camera.fov !== 55) { camera.fov = 55; camera.updateProjectionMatrix(); }
    return;
  }
  if (cameraMode === 'cockpit') {
    if (camera.fov !== 68) { camera.fov = 68; camera.updateProjectionMatrix(); }
    aircraft.group.updateMatrixWorld();
    // Left seat, high enough to read the panel and see over the cowling.
    const eye = aircraft.group.localToWorld(new THREE.Vector3(-0.38, 1.04, -0.02));
    const look = aircraft.group.localToWorld(new THREE.Vector3(-0.02, 0.32, -12));
    camera.position.copy(eye);
    camera.up.set(0, 1, 0).applyQuaternion(aircraft.group.quaternion);
    camera.lookAt(look);
    return;
  }
  if (camera.fov !== 62) { camera.fov = 62; camera.updateProjectionMatrix(); }
  camera.up.set(0, 1, 0);
  // The cover pose flies a tighter chase so the plane and ring read large.
  const cover = poseName === 'cover';
  const back = cover ? 12.5 : 17.5;
  const desired = new THREE.Vector3(
    p.x - Math.sin(flight.heading) * back,
    p.y + (cover ? 3.4 : 5.4) - flight.pitch * 6,
    p.z + Math.cos(flight.heading) * back,
  );
  // Never let the chase camera sink into a hillside.
  desired.y = Math.max(desired.y, groundHeight(desired.x, desired.z) + 2.2);
  if (snap) chasePos.copy(desired);
  else chasePos.lerp(desired, 1 - Math.exp(-dt * 3.4));
  camera.position.copy(chasePos);
  const ahead = cover ? 15 : 24;
  camera.lookAt(
    p.x + Math.sin(flight.heading) * ahead,
    p.y + (cover ? 1.1 : 1.6) + flight.pitch * 10,
    p.z - Math.cos(flight.heading) * ahead,
  );
}

function objectiveView(w, h) {
  const target = missions.target();
  if (!target) return { objectiveScreen: null, objectiveBearing: null };
  const dx = target.x - flight.pos.x;
  const dz = target.z - flight.pos.z;
  const dist = Math.hypot(dx, target.y - flight.pos.y, dz);
  const bearing = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  const projected = new THREE.Vector3(target.x, target.y, target.z).project(camera);
  return {
    objectiveBearing: bearing,
    objectiveScreen: {
      x: (projected.x * 0.5 + 0.5) * w,
      y: (-projected.y * 0.5 + 0.5) * h,
      behind: projected.z > 1,
      dist,
      label: target.label,
    },
  };
}

// ------------------------------------------------------------- poses
function applyPose(name) {
  resetSortie();
  mode = 'flying';
  titleCard.classList.remove('visible');
  const s = flight;
  const ms = missions.state;
  if (name === 'cover') {
    ms.stage = 1; ms.score = 320; ms.elapsed = 96;
    // ~110 m short of ring 1 (285, 98, -118), banked toward it, harbour
    // town and lighthouse beyond.
    Object.assign(s.pos, { x: 208, y: 93, z: -40 });
    s.heading = 0.79; s.pitch = 0.055; s.bank = 0.52;
    s.speed = 49; s.throttle = 0.72; s.vy = 2.3; s.onGround = false;
    s.fuel = 0.88;
    cameraMode = 'chase';
  } else if (name === 'cockpit') {
    ms.stage = 0; ms.score = 0; ms.elapsed = 4;
    Object.assign(s.pos, { x: -34, y: RUNWAYS[0].elev + GEAR_HEIGHT, z: 0 });
    s.heading = Math.PI / 2; s.pitch = 0; s.bank = 0;
    s.speed = 24; s.throttle = 0.85; s.vy = 0; s.onGround = true;
    cameraMode = 'cockpit';
  } else if (name === 'harbour') {
    ms.stage = 2; ms.score = 980; ms.elapsed = 252;
    Object.assign(s.pos, { x: 292, y: 118, z: -168 });
    s.heading = 0.56; s.pitch = -0.02; s.bank = -0.46;
    s.speed = 44; s.throttle = 0.6; s.vy = -0.9; s.onGround = false;
    s.fuel = 0.74;
    cameraMode = 'chase';
  } else if (name === 'landing') {
    ms.stage = 5; ms.score = 2140; ms.elapsed = 512;
    Object.assign(s.pos, { x: -34, y: RUNWAYS[0].elev + GEAR_HEIGHT + 0.35, z: 0 });
    s.heading = Math.PI / 2; s.pitch = 0.03; s.bank = 0;
    s.speed = 31; s.throttle = 0.12; s.vy = -1.02; s.onGround = false;
    s.fuel = 0.41; s.airframe = 0.92;
    cameraMode = 'chase';
    hud.toast('Smooth landing +200', true);
  }
  aircraft.update(s, input, 0, 0, cameraMode === 'cockpit');
  missions.update(s, [], 0, 0); // ring visibility for this stage
  updateCamera(0, 0, true);
}

// ------------------------------------------------------------- main loop
let lastTime = performance.now();
let elapsed = 0;
let poseFrames = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  elapsed += dt;
  const w = window.innerWidth;
  const h = window.innerHeight;
  input.update();

  if (bannerUntil && now > bannerUntil) {
    banner.classList.remove('visible');
    bannerUntil = 0;
  }

  if (!poseMode) {
    if (mode === 'title' && (input.startPressed || input.anyGesture && input.startPressed)) {
      startFlying();
    } else if ((mode === 'finished' || mode === 'crashed')
        && (input.restartPressed || input.startPressed)) {
      startFlying();
    } else if (mode === 'flying' && input.pausePressed) {
      mode = 'paused';
      pauseCard.classList.add('visible');
      audio.silence();
    } else if (mode === 'paused' && input.pausePressed) {
      mode = 'flying';
      pauseCard.classList.remove('visible');
    }
    if (mode === 'flying' && input.cameraPressed) {
      cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase';
      hud.toast(cameraMode === 'cockpit' ? 'Cockpit view' : 'Chase view');
    }
    if (input.mutePressed) {
      hud.toast(audio.toggleMute() ? 'Sound off' : 'Sound on');
    }
    if (mode === 'flying' && input.restartPressed) startFlying();
  }

  if (mode === 'flying' && !poseMode) {
    if (input.anyGesture) audio.unlock();
    const env = { groundHeight, surfaceAt };
    const events = [];
    const subSteps = 2;
    for (let i = 0; i < subSteps; i++) {
      events.push(...stepFlight(flight, input, dt / subSteps, env));
    }
    if (input.dropPressed) {
      const dropEvents = [];
      if (missions.dropCrate(flight, dropEvents)) handleEvents(dropEvents);
      else if (!missions.state.mailAboard) hud.toast('No mail aboard');
    }
    handleEvents(events);
    handleEvents(missions.update(flight, events, dt, elapsed));
    if (flight.crashed && mode === 'flying') {
      spawnParticles(flight.pos.x, flight.pos.y, flight.pos.z, 60, 0x9fd4e8, 14, 7, 1.4);
      endSortie('crashed');
    }
    // Ground-roll dust and low-over-water spray.
    if (flight.onGround && flight.speed > 9) {
      spawnParticles(flight.pos.x, flight.pos.y - 1, flight.pos.z,
        2, 0xd8c49a, 4, 1.6, 0.8);
    } else if (!flight.onGround && flight.pos.y < 9
        && surfaceAt(flight.pos.x, flight.pos.z) === 'water') {
      spawnParticles(flight.pos.x, 0.6, flight.pos.z, 2, 0xcfeaf2, 5, 2.4, 0.7);
    }
    audio.update(flight.throttle, flight.speed, flight.stalled, flight.engineOn);
  }

  world.update(elapsed);
  sky.update(elapsed, dt, new THREE.Vector3(flight.pos.x, flight.pos.y, flight.pos.z));
  aircraft.update(flight, input, poseMode ? 0.016 : dt, elapsed,
    cameraMode === 'cockpit' && mode !== 'title');
  updateParticles(poseMode ? 0 : dt);
  updateCamera(dt, elapsed, poseMode);

  hudCanvas.style.display = mode === 'title' ? 'none' : 'block';
  if (mode !== 'title') {
    const view = objectiveView(w, h);
    view.groundAlt = groundHeight(flight.pos.x, flight.pos.z);
    hud.draw(w, h, flight, missions, view, elapsed);
  }

  renderer.render(scene, camera);
  input.consume();
  if (poseMode && ++poseFrames === 4) window.__poseReady = true;
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  hud.resize(w, h, Math.min(window.devicePixelRatio, 2));
}
window.addEventListener('resize', resize);
resize();

document.getElementById('start-button').addEventListener('click', startFlying);
document.getElementById('again-button').addEventListener('click', startFlying);

if (poseMode) applyPose(poseName);
else titleCard.classList.add('visible');

window.__flight = () => flight;
window.__missions = missions;
requestAnimationFrame(frame);
