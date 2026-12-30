// missions.js — the morning mail run: takeoff, ring run over the bay, a
// crate drop onto the raft, refuel at Gull Rock, slalom home through the
// strait, and land at Kestrel for a grade. Rings and the falling crate are
// real objects in the scene; scoring lives here with the stage chain.

import * as THREE from 'three';
import { DROP_RAFT, RUNWAYS, groundHeight } from './terrain.js';

const BAY_RINGS = [
  { x: 285, y: 98, z: -118 },
  { x: 432, y: 82, z: -232 },
  { x: 628, y: 124, z: -528 },
];
const SLALOM_RINGS = [
  { x: -712, y: 74, z: -952 },
  { x: -438, y: 58, z: -688 },
  { x: -186, y: 64, z: -452 },
  { x: 66, y: 86, z: -228 },
];
const RING_RADIUS = 14;

function buildRing(pos, nextPos) {
  const group = new THREE.Group();
  const torus = new THREE.Mesh(
    new THREE.TorusGeometry(RING_RADIUS, 0.8, 10, 40),
    new THREE.MeshStandardMaterial({
      color: 0xf2b04a, emissive: 0xe08a1a, emissiveIntensity: 1.35,
      roughness: 0.4,
    }));
  torus.castShadow = true;
  // Soft additive halo so the active ring glows against sea and sky.
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(RING_RADIUS, 2.1, 10, 40),
    new THREE.MeshBasicMaterial({
      color: 0xffb84d, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
  group.add(halo);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(RING_RADIUS - 0.6, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffd98a, transparent: true, opacity: 0.14,
      side: THREE.DoubleSide, depthWrite: false,
    }));
  // Small marker lights around the rim so the ring reads at distance.
  const bulbGeo = new THREE.SphereGeometry(0.55, 8, 6);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe6a8 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(Math.cos(a) * RING_RADIUS, Math.sin(a) * RING_RADIUS, 0);
    group.add(bulb);
  }
  group.add(torus, disc);
  group.position.set(pos.x, pos.y, pos.z);
  if (nextPos) group.lookAt(nextPos.x, nextPos.y, nextPos.z);
  return { group, torus, disc, centre: new THREE.Vector3(pos.x, pos.y, pos.z) };
}

function buildCrate() {
  const group = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 1.5, 1.5),
    new THREE.MeshStandardMaterial({ color: 0xb08a58, roughness: 0.9 }));
  box.castShadow = true;
  group.add(box);
  const band = new THREE.Mesh(
    new THREE.BoxGeometry(1.56, 0.3, 1.56),
    new THREE.MeshStandardMaterial({ color: 0xc8433a, roughness: 0.8 }));
  group.add(band);
  const chute = new THREE.Mesh(
    new THREE.ConeGeometry(2.6, 1.5, 12, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xe8732a, side: THREE.DoubleSide, roughness: 0.9,
    }));
  chute.position.y = 3.1;
  group.add(chute);
  for (const [x, z] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) {
    const line = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 2.6, 4),
      new THREE.MeshBasicMaterial({ color: 0x333333 }));
    line.position.set(x * 1.6, 1.9, z * 1.6);
    line.rotation.z = -x * 0.62;
    line.rotation.x = z * 0.62;
    group.add(line);
  }
  group.visible = false;
  return group;
}

export function createMissions(scene) {
  const bayRings = BAY_RINGS.map((p, i) =>
    buildRing(p, BAY_RINGS[i + 1] || { x: DROP_RAFT.x, y: 30, z: DROP_RAFT.z }));
  const slalomRings = SLALOM_RINGS.map((p, i) =>
    buildRing(p, SLALOM_RINGS[i + 1] || { x: 0, y: 40, z: 0 }));
  for (const ring of [...bayRings, ...slalomRings]) scene.add(ring.group);
  const crate = buildCrate();
  scene.add(crate);

  const state = {
    stage: 0,
    score: 0,
    elapsed: 0,
    ringIndex: 0,
    mailAboard: true,
    crateFalling: null, // { pos, vel }
    finished: false,
    grade: null,
    timeBonus: 0,
    prevSide: null,     // signed distance to the active ring plane
  };

  const STAGES = [
    {
      title: 'Wheels up',
      objective: 'Take off from Kestrel Field',
      target: () => ({ x: 220, y: 60, z: 0, label: 'Climb out' }),
    },
    {
      title: 'Ring run over the bay',
      objective: 'Thread the glowing rings',
      target: () => {
        const r = bayRings[state.ringIndex].centre;
        return { x: r.x, y: r.y, z: r.z, label: `Ring ${state.ringIndex + 1}/3` };
      },
    },
    {
      title: 'Mail drop',
      objective: 'Drop the crate on the raft — Space',
      target: () => ({ x: DROP_RAFT.x, y: 4, z: DROP_RAFT.z, label: 'Mail raft' }),
    },
    {
      title: 'Refuel at Gull Rock',
      objective: 'Land at Gull Rock and stop',
      target: () => ({ x: RUNWAYS[1].x, y: RUNWAYS[1].elev, z: RUNWAYS[1].z, label: 'Gull Rock' }),
    },
    {
      title: 'Slalom home',
      objective: 'Thread the low rings through the strait',
      target: () => {
        const r = slalomRings[state.ringIndex].centre;
        return { x: r.x, y: r.y, z: r.z, label: `Ring ${state.ringIndex + 1}/4` };
      },
    },
    {
      title: 'Bring her home',
      objective: 'Land at Kestrel Field and stop',
      target: () => ({ x: RUNWAYS[0].x, y: RUNWAYS[0].elev, z: RUNWAYS[0].z, label: 'Kestrel Field' }),
    },
  ];

  function activeRings() {
    if (state.stage === 1) return bayRings;
    if (state.stage === 4) return slalomRings;
    return [];
  }

  function refreshRingLooks(t) {
    const rings = activeRings();
    [...bayRings, ...slalomRings].forEach((ring) => {
      const idx = rings.indexOf(ring);
      const isNext = idx === state.ringIndex;
      const done = idx >= 0 && idx < state.ringIndex;
      ring.group.visible = idx >= 0 && !done;
      if (isNext) {
        const pulse = 0.85 + Math.sin(t * 5) * 0.35;
        ring.torus.material.emissiveIntensity = pulse;
        ring.disc.material.opacity = 0.13 + Math.sin(t * 5) * 0.05;
        const s = 1 + Math.sin(t * 5) * 0.015;
        ring.group.scale.setScalar(s);
      } else {
        ring.torus.material.emissiveIntensity = 0.35;
        ring.disc.material.opacity = 0.05;
        ring.group.scale.setScalar(1);
      }
    });
  }

  function advance(events, banner) {
    state.stage++;
    state.ringIndex = 0;
    state.prevSide = null;
    if (state.stage === 2 && !state.mailAboard) {
      // Dropped early? The harbour master keeps a spare crate aboard.
      state.mailAboard = true;
      events.push({ type: 'toast', text: 'Spare crate aboard — mind the raft this time' });
    }
    if (banner && STAGES[state.stage]) {
      events.push({
        type: 'banner',
        title: STAGES[state.stage].title,
        objective: STAGES[state.stage].objective,
      });
    }
  }

  function checkRing(s, events) {
    const rings = activeRings();
    const ring = rings[state.ringIndex];
    if (!ring) return;
    const normal = new THREE.Vector3(0, 0, 1)
      .applyQuaternion(ring.group.quaternion);
    const toPlane = new THREE.Vector3(
      s.pos.x - ring.centre.x, s.pos.y - ring.centre.y, s.pos.z - ring.centre.z);
    const side = toPlane.dot(normal);
    const radial = toPlane.clone().addScaledVector(normal, -side).length();
    if (state.prevSide !== null && Math.sign(side) !== Math.sign(state.prevSide)
        && Math.abs(side) < 30) {
      if (radial <= RING_RADIUS) {
        const centre = radial <= 5;
        const points = centre ? 220 : 150;
        state.score += points;
        events.push({
          type: 'ring', centre, points,
          x: ring.centre.x, y: ring.centre.y, z: ring.centre.z,
        });
        events.push({
          type: 'toast',
          text: centre ? `Dead centre! +${points}` : `Through the ring +${points}`,
        });
        state.ringIndex++;
        state.prevSide = null;
        if (state.ringIndex >= rings.length) advance(events, true);
        return;
      }
      if (radial <= RING_RADIUS + 3.2) {
        // Clipped the rim: points, but the airframe remembers it.
        state.score += 60;
        s.airframe = Math.max(0, s.airframe - 0.08);
        events.push({ type: 'ring-clip', points: 60 });
        events.push({ type: 'toast', text: 'Clipped the rim! +60, and a dent' });
        state.ringIndex++;
        state.prevSide = null;
        if (state.ringIndex >= rings.length) advance(events, true);
        return;
      }
    }
    state.prevSide = side;
  }

  function updateCrate(dt, events) {
    const c = state.crateFalling;
    if (!c) return;
    c.vel.y = Math.max(c.vel.y - 9.81 * dt, -7.5); // parachute terminal sink
    c.vel.x *= 1 - dt * 0.7;
    c.vel.z *= 1 - dt * 0.7;
    c.pos.x += c.vel.x * dt;
    c.pos.y += c.vel.y * dt;
    c.pos.z += c.vel.z * dt;
    crate.position.set(c.pos.x, c.pos.y, c.pos.z);
    crate.rotation.y += dt * 0.4;
    crate.rotation.z = Math.sin(state.elapsed * 2.2) * 0.14;
    const deckY = 2.4;
    const groundY = Math.max(groundHeight(c.pos.x, c.pos.z), 0.6);
    const distToRaft = Math.hypot(c.pos.x - DROP_RAFT.x, c.pos.z - DROP_RAFT.z);
    const landingY = distToRaft < 16 ? deckY : groundY;
    if (c.pos.y <= landingY + 0.8) {
      c.pos.y = landingY + 0.8;
      crate.position.y = c.pos.y;
      let points = 20;
      if (distToRaft <= 5) points = 400;
      else if (distToRaft <= 10) points = 300;
      else if (distToRaft <= 16) points = 180;
      else if (distToRaft <= 30) points = 80;
      state.score += points;
      events.push({ type: 'crate-landed', points, dist: distToRaft });
      events.push({
        type: 'toast',
        text: points >= 300
          ? `Bullseye delivery! +${points}`
          : `Mail delivered, ${distToRaft.toFixed(0)} m off. +${points}`,
      });
      state.crateFalling = null;
      if (state.stage === 2) advance(events, true);
    }
  }

  return {
    state,
    stages: STAGES,
    get stageInfo() { return STAGES[state.stage] || null; },
    target() {
      const info = STAGES[state.stage];
      return info ? info.target() : null;
    },
    reset() {
      state.stage = 0;
      state.score = 0;
      state.elapsed = 0;
      state.ringIndex = 0;
      state.mailAboard = true;
      state.crateFalling = null;
      state.finished = false;
      state.grade = null;
      state.timeBonus = 0;
      state.prevSide = null;
      crate.visible = false;
    },
    dropCrate(s, events) {
      if (!state.mailAboard || state.crateFalling || s.onGround) return false;
      state.mailAboard = false;
      const forward = {
        x: Math.sin(s.heading) * s.speed,
        z: -Math.cos(s.heading) * s.speed,
      };
      state.crateFalling = {
        pos: { x: s.pos.x, y: s.pos.y - 1.6, z: s.pos.z },
        vel: { x: forward.x * 0.92, y: s.vy - 1, z: forward.z * 0.92 },
      };
      crate.visible = true;
      crate.position.set(s.pos.x, s.pos.y - 1.6, s.pos.z);
      events.push({ type: 'crate-dropped' });
      return true;
    },
    // Feed flight-model events + state each frame; returns mission events.
    update(s, flightEvents, dt, t) {
      const events = [];
      if (!state.finished) state.elapsed += dt;
      refreshRingLooks(t);
      updateCrate(dt, events);
      for (const e of flightEvents) {
        if (e.type === 'liftoff' && state.stage === 0) {
          state.score += 100;
          events.push({ type: 'toast', text: 'Wheels up! +100' });
          advance(events, true);
        }
        if (e.type === 'touchdown' && e.onRunway) {
          const bonus = e.quality === 'smooth' ? 200
            : e.quality === 'firm' ? 110 : 40;
          state.score += bonus;
          events.push({
            type: 'toast',
            text: `${e.quality[0].toUpperCase() + e.quality.slice(1)} landing +${bonus}`,
          });
        }
      }
      if (state.stage === 1 || state.stage === 4) checkRing(s, events);
      // Arrival stages complete once stopped on the right strip.
      if (s.onGround && s.speed < 1.5 && !s.crashed) {
        if (state.stage === 3) {
          const rw = RUNWAYS[1];
          if (Math.hypot(s.pos.x - rw.x, s.pos.z - rw.z) < rw.length / 2 + 20) {
            state.score += 300;
            s.fuel = 1;
            s.airframe = Math.min(1, s.airframe + 0.45);
            s.engineOn = true;
            state.mailAboard = true;
            events.push({ type: 'refuel' });
            events.push({
              type: 'toast',
              text: 'Gull Rock: refuelled, patched, fresh mail aboard +300',
            });
            advance(events, true);
          }
        } else if (state.stage === 5) {
          const rw = RUNWAYS[0];
          if (Math.hypot(s.pos.x - rw.x, s.pos.z - rw.z) < rw.length / 2 + 20) {
            state.timeBonus = Math.max(0, Math.round((540 - state.elapsed) * 2));
            state.timeBonus = Math.min(state.timeBonus, 600);
            state.score += state.timeBonus;
            state.finished = true;
            state.grade = state.score >= 2600 ? 'S'
              : state.score >= 2200 ? 'A'
              : state.score >= 1700 ? 'B'
              : state.score >= 1200 ? 'C' : 'D';
            events.push({ type: 'finished' });
          }
        }
      }
      return events;
    },
  };
}
