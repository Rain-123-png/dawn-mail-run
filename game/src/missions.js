// missions.js — the morning's work, in order: take off, thread three rings
// over the bay, drop the mail crate on the raft, land at Gull Rock to
// refuel, slalom home low through the strait, and put her down at Kestrel
// Field. Owns the rings, the falling crate, the score and the objective
// marker the HUD points at.
import * as THREE from '../vendor/three.module.min.js';
import { DROP_RAFT, RUNWAYS, WATER_LEVEL } from './terrain.js';

const RING_RUN = [
  { x: 285, y: 98, z: -118, r: 17 },
  { x: 432, y: 82, z: -232, r: 16 },
  { x: 628, y: 124, z: -528, r: 17 },
];
const SLALOM = [
  { x: -712, y: 74, z: -952, r: 14 },
  { x: -438, y: 58, z: -688, r: 13 },
  { x: -186, y: 64, z: -452, r: 13 },
  { x: 66, y: 86, z: -228, r: 14 },
];

function ringNormal(from, to) {
  const dir = new THREE.Vector3(to.x - from.x, 0, to.z - from.z).normalize();
  return dir;
}

function buildRing(def, normal) {
  const group = new THREE.Group();
  group.position.set(def.x, def.y, def.z);
  group.lookAt(def.x + normal.x, def.y, def.z + normal.z);
  const torus = new THREE.Mesh(
    new THREE.TorusGeometry(def.r, 0.55, 12, 48),
    new THREE.MeshStandardMaterial({
      color: 0xffa64d, emissive: 0xff8a2a, emissiveIntensity: 1.6, roughness: 0.4,
    }),
  );
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(def.r, 40),
    new THREE.MeshBasicMaterial({
      color: 0xffc978, transparent: true, opacity: 0.1,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
    }),
  );
  // Light pillar so the next objective can be found from across the bay.
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(1.6, 3.2, def.y, 10, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffc978, transparent: true, opacity: 0.07,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }),
  );
  pillar.position.y = -def.y / 2;
  pillar.rotation.x = 0;
  const pillarHolder = new THREE.Group();
  pillarHolder.add(pillar);
  group.add(torus, disc);
  return { group, torus, disc, pillarHolder, def, normal, passed: false, prevSide: 0 };
}

function buildCrate() {
  const group = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.9, 1.15),
    new THREE.MeshStandardMaterial({ color: 0xa9835a, roughness: 0.95 }),
  );
  box.castShadow = true;
  const band = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.24, 1.2),
    new THREE.MeshStandardMaterial({ color: 0xc33f31, roughness: 0.8 }),
  );
  const chute = new THREE.Mesh(
    new THREE.SphereGeometry(1.7, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.4),
    new THREE.MeshStandardMaterial({ color: 0xf4ead6, side: THREE.DoubleSide, roughness: 0.9 }),
  );
  chute.position.y = 2.1;
  chute.scale.y = 0.55;
  chute.visible = false;
  group.add(box, band, chute);
  group.visible = false;
  return { group, chute };
}

export function createMissions(scene, hooks) {
  // hooks: { banner(title, sub), sound(name, arg), toast(text) }
  const ringsGroup = new THREE.Group();
  scene.add(ringsGroup);
  const crate = buildCrate();
  scene.add(crate.group);

  let stage = 0;         // index into STAGES
  let ringIndex = 0;
  let rings = [];
  let score = 0;
  let mailAboard = true;
  let crateState = null; // {pos, vel, chuteOut, settled}
  let finished = false;
  let elapsed = 0;
  let landings = [];

  const STAGES = [
    { id: 'takeoff', title: 'Wheels up', hint: 'Full throttle (W), pull back (↓) at 55 knots' },
    { id: 'rings', title: 'Ring run over the bay', hint: 'Thread the glowing rings' },
    { id: 'drop', title: 'Drop the mail', hint: 'Line up on the raft and press Space' },
    { id: 'land-far', title: 'Land at Gull Rock', hint: 'Touch down and roll to a stop to refuel' },
    { id: 'slalom', title: 'Low through the strait', hint: 'Four tight rings on the way home' },
    { id: 'land-home', title: 'Bring her home', hint: 'Land at Kestrel Field and stop' },
  ];

  function layRings(defs, startFrom) {
    for (const ring of rings) {
      ringsGroup.remove(ring.group);
      scene.remove(ring.pillarHolder);
    }
    rings = [];
    let from = startFrom;
    for (const def of defs) {
      const normal = ringNormal(from, def);
      const ring = buildRing(def, normal);
      ring.pillarHolder.position.set(def.x, def.y, def.z);
      ringsGroup.add(ring.group);
      scene.add(ring.pillarHolder);
      rings.push(ring);
      from = def;
    }
    ringIndex = 0;
    paintRings();
  }

  function paintRings() {
    rings.forEach((ring, i) => {
      const isNext = i === ringIndex;
      ring.torus.material.emissiveIntensity = ring.passed ? 0.25 : isNext ? 1.9 : 0.55;
      ring.torus.material.color.set(ring.passed ? 0x7fd08a : 0xffa64d);
      ring.torus.material.emissive.set(ring.passed ? 0x3f9e4d : 0xff8a2a);
      ring.disc.material.opacity = ring.passed ? 0.03 : isNext ? 0.13 : 0.05;
      ring.pillarHolder.visible = isNext && !ring.passed;
    });
  }

  function setStage(next, bannerSub) {
    stage = next;
    const def = STAGES[stage];
    if (def) hooks.banner(def.title, bannerSub ?? def.hint);
    if (def?.id === 'rings') layRings(RING_RUN, { x: 0, z: 0 });
    if (def?.id === 'slalom') layRings(SLALOM, { x: RUNWAYS[1].x, z: RUNWAYS[1].z });
    if (def?.id === 'drop' || def?.id === 'land-far' || def?.id === 'land-home') {
      layRings([], { x: 0, z: 0 });
    }
    if (def?.id === 'drop' && !mailAboard) {
      mailAboard = true; // a spare crate was strapped in, just in case
      hooks.toast('A spare mail crate is aboard');
    }
  }

  function reset() {
    score = 0;
    mailAboard = true;
    crateState = null;
    crate.group.visible = false;
    finished = false;
    elapsed = 0;
    landings = [];
    setStage(0);
  }

  function objective() {
    const def = STAGES[stage];
    if (!def || finished) return null;
    switch (def.id) {
      case 'takeoff': return { x: 240, y: 60, z: 0, label: 'Take off east' };
      case 'rings':
      case 'slalom': {
        const ring = rings[ringIndex];
        return ring ? { x: ring.def.x, y: ring.def.y, z: ring.def.z, label: `Ring ${ringIndex + 1}/${rings.length}` } : null;
      }
      case 'drop': return { x: DROP_RAFT.x, y: 4, z: DROP_RAFT.z, label: 'Mail raft' };
      case 'land-far': return { x: RUNWAYS[1].x, y: RUNWAYS[1].elev + 4, z: RUNWAYS[1].z, label: 'Gull Rock strip' };
      case 'land-home': return { x: RUNWAYS[0].x, y: RUNWAYS[0].elev + 4, z: RUNWAYS[0].z, label: 'Kestrel Field' };
      default: return null;
    }
  }

  function dropCrate(flight) {
    if (!mailAboard || flight.state.onGround) return false;
    mailAboard = false;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(flight.state.quaternion);
    crateState = {
      pos: flight.state.position.clone().add(new THREE.Vector3(0, -2.6, 0)),
      vel: forward.multiplyScalar(flight.state.speed),
      chuteOut: false,
      age: 0,
      settled: false,
    };
    crate.group.visible = true;
    crate.chute.visible = false;
    crate.group.position.copy(crateState.pos);
    hooks.sound('dropWhistle');
    return true;
  }

  function settleCrate() {
    const dx = crateState.pos.x - DROP_RAFT.x;
    const dz = crateState.pos.z - DROP_RAFT.z;
    const dist = Math.hypot(dx, dz);
    let points, verdict;
    if (dist < 7) { points = 400; verdict = 'Bullseye! The raft crew are cheering.'; }
    else if (dist < 14) { points = 300; verdict = 'On the raft. Letters dry, mostly.'; }
    else if (dist < 28) { points = 180; verdict = 'Close enough to fish out.'; }
    else if (dist < 50) { points = 80; verdict = 'A wet delivery, but a delivery.'; }
    else { points = 20; verdict = 'Somewhere in the bay. The fish get postcards.'; }
    score += points;
    hooks.banner(`Mail away — ${Math.round(dist)} m`, `${verdict} +${points}`);
    hooks.sound(dist < 28 ? 'ringChime' : 'splash');
    if (STAGES[stage]?.id === 'drop') {
      setTimeout(() => { if (!finished) setStage(stage + 1); }, 2600);
    }
  }

  function updateCrate(dt) {
    if (!crateState || crateState.settled) return;
    crateState.age += dt;
    if (crateState.age > 0.55 && !crateState.chuteOut) {
      crateState.chuteOut = true;
      crate.chute.visible = true;
    }
    const vel = crateState.vel;
    vel.y -= 9.81 * dt;
    if (crateState.chuteOut) {
      vel.y = Math.max(vel.y, -6.2);
      vel.x += (2.2 - vel.x) * dt * 0.7; // drift with the breeze
      vel.z += (0.9 - vel.z) * dt * 0.7;
    } else {
      vel.multiplyScalar(1 - dt * 0.12);
    }
    crateState.pos.addScaledVector(vel, dt);
    crate.group.position.copy(crateState.pos);
    crate.group.rotation.y += dt * (crateState.chuteOut ? 0.5 : 2.4);
    crate.group.rotation.z = Math.sin(crateState.age * 2.2) * (crateState.chuteOut ? 0.16 : 0.5);
    if (crateState.pos.y <= WATER_LEVEL + 0.8) {
      crateState.pos.y = WATER_LEVEL + 0.45;
      crate.group.position.y = crateState.pos.y;
      crateState.settled = true;
      settleCrate();
    }
  }

  function checkRings(flight) {
    const ring = rings[ringIndex];
    if (!ring || ring.passed) return;
    const pos = flight.state.position;
    const centre = new THREE.Vector3(ring.def.x, ring.def.y, ring.def.z);
    const toPlane = pos.clone().sub(centre);
    const side = Math.sign(toPlane.dot(ring.normal)) || ring.prevSide;
    if (ring.prevSide !== 0 && side !== ring.prevSide) {
      const inPlane = toPlane.clone().addScaledVector(ring.normal, -toPlane.dot(ring.normal));
      const dist = inPlane.length();
      if (dist <= ring.def.r) {
        ring.passed = true;
        const centreBonus = dist < ring.def.r * 0.38;
        const points = centreBonus ? 220 : 150;
        score += points;
        hooks.sound('ringChime');
        hooks.toast(centreBonus ? `Dead centre! +${points}` : `Through the ring +${points}`);
        ringIndex++;
        paintRings();
        if (ringIndex >= rings.length) {
          setTimeout(() => { if (!finished) setStage(stage + 1); }, 1400);
        }
      } else if (dist <= ring.def.r + 3.6) {
        ring.passed = true;
        flight.state.damage = Math.min(1, flight.state.damage + 0.06);
        score += 60;
        hooks.sound('touchdown', 'hard');
        hooks.toast('Clipped the ring! +60, and a dent to show for it');
        ringIndex++;
        paintRings();
        if (ringIndex >= rings.length) {
          setTimeout(() => { if (!finished) setStage(stage + 1); }, 1400);
        }
      }
    }
    ring.prevSide = side;
  }

  // flightEvents come from the flight model step: liftoff, touchdown, crash.
  function update(dt, flight, flightEvents) {
    if (finished) return;
    elapsed += dt;
    const t = performance.now() / 1000;
    rings.forEach((ring, i) => {
      if (i === ringIndex && !ring.passed) {
        const pulse = 1 + Math.sin(t * 3.2) * 0.035;
        ring.group.scale.setScalar(pulse);
      } else {
        ring.group.scale.setScalar(1);
      }
    });
    updateCrate(dt);
    const def = STAGES[stage];
    if (!def) return;

    for (const ev of flightEvents) {
      if (ev.type === 'liftoff' && def.id === 'takeoff') {
        score += 100;
        hooks.toast('Airborne! +100');
        setTimeout(() => { if (!finished) setStage(1); }, 1200);
      }
      if (ev.type === 'touchdown') {
        landings.push(ev.quality);
        const bonus = { smooth: 200, firm: 110, hard: 40 }[ev.quality] ?? 0;
        if (bonus && ev.runway) {
          score += bonus;
          hooks.toast(`${ev.quality[0].toUpperCase() + ev.quality.slice(1)} landing +${bonus}`);
        }
      }
    }

    if (def.id === 'rings' || def.id === 'slalom') checkRings(flight);

    // Landing stages complete once she has rolled to a near stop on the strip.
    const wantRunway = def.id === 'land-far' ? RUNWAYS[1] : def.id === 'land-home' ? RUNWAYS[0] : null;
    if (wantRunway && flight.state.onGround && flight.state.speed < 4
        && flight.runwayUnder() === wantRunway) {
      if (def.id === 'land-far') {
        flight.state.fuel = 1;
        flight.state.damage = Math.max(0, flight.state.damage - 0.55);
        mailAboard = true;
        score += 300;
        hooks.banner('Gull Rock', 'Refuelled, patched up, fresh mail aboard. +300');
        hooks.sound('ringChime');
        setTimeout(() => { if (!finished) setStage(stage + 1); }, 2800);
        stage = -1; // hold while the banner shows; setStage resumes the chain
        setTimeout(() => { if (stage === -1) stage = 4; }, 2900);
      } else {
        finished = true;
        const timeBonus = Math.max(0, Math.round(900 - elapsed * 1.6));
        score += 300 + timeBonus;
        hooks.finish({ score, elapsed, landings, timeBonus });
      }
    }
  }

  function grade() {
    if (score >= 2600) return 'S — Postmaster of the dawn';
    if (score >= 2150) return 'A — First-class flying';
    if (score >= 1650) return 'B — The letters all arrived';
    if (score >= 1100) return 'C — A morning\'s work, done';
    return 'D — The kettle\'s on, try again';
  }

  return {
    reset, update, dropCrate, objective, grade,
    get score() { return score; },
    get stage() { return STAGES[stage] ?? null; },
    get stageIndex() { return stage; },
    get mailAboard() { return mailAboard; },
    get finished() { return finished; },
    get elapsed() { return elapsed; },
    // For screenshot poses: jump the chain without playing it.
    poseStage(id) {
      const idx = STAGES.findIndex((s) => s.id === id);
      if (idx >= 0) setStage(idx);
    },
    poseStats(scoreValue, elapsedValue) {
      score = scoreValue;
      elapsed = elapsedValue;
    },
  };
}
