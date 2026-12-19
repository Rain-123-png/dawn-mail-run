// flight-model.js — arcade-but-honest flight physics for the mail plane:
// throttle and drag set the speed, pitch trades speed for height, banked
// wings turn the nose, slow flight stalls, and the ground is unforgiving
// in proportion to how hard you meet it. No rendering in here.
import * as THREE from '../vendor/three.module.min.js';
import { groundHeight, runwayFrame, RUNWAYS, WATER_LEVEL } from './terrain.js';

export const STALL_SPEED = 23;      // m/s, below this the wing gives up
export const ROTATE_SPEED = 27;     // m/s, pull back and she flies
const MAX_THRUST_ACCEL = 6.9;       // m/s^2 at full throttle, sea level
const DRAG_K = 0.0021;              // quadratic drag
const GEAR_DROP = 2.55;             // origin to wheel bottoms
const GRAVITY = 9.81;

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

export function createFlight() {
  const state = {
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    speed: 0,            // m/s along the nose
    throttle: 0,         // 0..1
    fuel: 1,             // 0..1
    damage: 0,           // 0..1, 1 = unflyable
    onGround: true,
    stalled: false,
    engineOn: true,
    verticalSpeed: 0,    // m/s, smoothed
    turnRate: 0,         // rad/s, for the turn coordinator
    groundSpeed: 0,
    wind: new THREE.Vector3(2.2, 0, 0.9),
    lastTouchdown: null, // {quality, runway, sink}
  };

  function spawnAt(runway, { fuel = 1, damage = 0 } = {}) {
    const fx = Math.sin(runway.heading), fz = -Math.cos(runway.heading);
    const back = runway.length / 2 - 34;
    state.position.set(
      runway.x - fx * back, runway.elev + GEAR_DROP, runway.z - fz * back,
    );
    _e.set(0, -runway.heading, 0, 'YXZ');
    state.quaternion.setFromEuler(_e);
    state.speed = 0;
    state.throttle = 0;
    state.fuel = fuel;
    state.damage = damage;
    state.onGround = true;
    state.stalled = false;
    state.engineOn = true;
    state.verticalSpeed = 0;
    state.lastTouchdown = null;
  }

  // Orientation helpers, refreshed by derive() each step.
  const derived = { heading: 0, pitch: 0, bank: 0 };
  function derive() {
    _forward.set(0, 0, -1).applyQuaternion(state.quaternion);
    _right.set(1, 0, 0).applyQuaternion(state.quaternion);
    _up.set(0, 1, 0).applyQuaternion(state.quaternion);
    derived.heading = Math.atan2(_forward.x, -_forward.z); // 0 = north, clockwise
    derived.pitch = Math.asin(THREE.MathUtils.clamp(_forward.y, -1, 1));
    derived.bank = Math.atan2(-_right.y, _up.y); // positive = right wing down
    return derived;
  }

  function rotateLocal(x, y, z, angle) {
    _q.setFromAxisAngle(new THREE.Vector3(x, y, z), angle);
    state.quaternion.multiply(_q).normalize();
  }

  function runwayUnder() {
    for (const runway of RUNWAYS) {
      const { u, v } = runwayFrame(runway, state.position.x, state.position.z);
      if (Math.abs(u) <= runway.length / 2 && Math.abs(v) <= runway.width / 2 + 3) {
        return runway;
      }
    }
    return null;
  }

  // Advance one step. controls: {pitch, roll, yaw, throttleDelta, brake}
  // pitch/roll/yaw in -1..1 (pitch + = pull back). Returns event list.
  function step(dt, controls) {
    const events = [];
    const d = derive();
    const airborne = !state.onGround;

    // Throttle and fuel. An empty tank means a glider with good stories.
    state.throttle = THREE.MathUtils.clamp(
      state.throttle + controls.throttleDelta * dt, 0, 1,
    );
    if (state.engineOn && state.fuel > 0) {
      state.fuel = Math.max(0, state.fuel - (0.00035 + state.throttle * 0.0021) * dt);
      if (state.fuel === 0) events.push({ type: 'fuel-empty' });
    }
    const thrust = state.fuel > 0 ? state.throttle * MAX_THRUST_ACCEL : 0;

    // Control authority grows with airflow; a stall makes everything mushy.
    let authority = THREE.MathUtils.clamp(state.speed / 34, 0.22, 1.12);
    if (state.stalled) authority *= 0.45;

    if (airborne) {
      // Arcade stability: the stick asks for a pitch attitude and a bank
      // angle, and the plane flies itself there at a firm but sane rate.
      // Holding full back-stick climbs steeply instead of looping.
      const flare = state.speed < 34 ? 1.3 : 1;
      const wantPitch = controls.pitch * 0.44 * flare;
      const pitchStep = THREE.MathUtils.clamp(
        wantPitch - d.pitch, -(0.55 + authority * 0.65) * dt, (0.55 + authority * 0.65) * dt,
      );
      rotateLocal(1, 0, 0, pitchStep);
      const wantBank = controls.roll * 1.02;
      const bankStep = THREE.MathUtils.clamp(
        wantBank - d.bank, -(0.7 + authority * 1.7) * dt, (0.7 + authority * 1.7) * dt,
      );
      rotateLocal(0, 0, 1, -bankStep);
      rotateLocal(0, 1, 0, -controls.yaw * 0.34 * authority * dt);
      // Coordinated turn: banked lift swings the heading around.
      const headingRate = (GRAVITY * Math.tan(THREE.MathUtils.clamp(d.bank, -1.15, 1.15)))
        / Math.max(state.speed, 20);
      _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -headingRate * dt);
      state.quaternion.premultiply(_q).normalize();
      state.turnRate = headingRate;
      // Stall: nose drops on its own until speed returns.
      const wasStalled = state.stalled;
      state.stalled = state.speed < STALL_SPEED;
      if (state.stalled) {
        rotateLocal(1, 0, 0, -(STALL_SPEED - state.speed) * 0.045 * dt);
        if (!wasStalled) events.push({ type: 'stall' });
      }
    } else {
      state.stalled = false;
      state.turnRate = 0;
      // Nosewheel steering at taxi speed, rudder as she gathers pace.
      const steer = (controls.yaw + controls.roll * 0.7)
        * THREE.MathUtils.clamp(state.speed / 9, 0, 1) * 0.55;
      _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -steer * dt);
      state.quaternion.premultiply(_q).normalize();
      // Settle wings and fuselage onto the strip.
      _e.setFromQuaternion(state.quaternion, 'YXZ');
      _e.x *= Math.max(0, 1 - 6 * dt);
      _e.z *= Math.max(0, 1 - 6 * dt);
      state.quaternion.setFromEuler(_e);
      if (state.speed > ROTATE_SPEED && controls.pitch > 0.3) {
        state.onGround = false;
        rotateLocal(1, 0, 0, 0.1);
        events.push({ type: 'liftoff' });
      }
    }

    // Speed: thrust against drag, gravity helping or hindering by pitch.
    derive();
    const induced = Math.abs(controls.pitch) * 0.35 + Math.abs(Math.sin(d.bank)) * 0.22;
    const overspeed = Math.max(0, state.speed - 62) * 0.3;
    const accel = thrust - DRAG_K * state.speed * state.speed - induced - overspeed
      - (state.onGround ? 0 : GRAVITY * Math.sin(d.pitch));
    state.speed = THREE.MathUtils.clamp(state.speed + accel * dt, 0, 80);
    if (state.onGround) {
      const rough = runwayUnder() ? 0 : 1.6; // grass drags at the wheels
      const friction = 0.55 + rough + (controls.brake ? 5.5 : 0);
      state.speed = Math.max(0, state.speed - (friction + state.speed * 0.012) * dt);
      if (rough && state.speed > 24) {
        state.damage = Math.min(1, state.damage + dt * 0.05); // bouncing over rough ground
      }
    }

    // Velocity follows the nose, minus sink when slow, stalled or steep-banked.
    _forward.set(0, 0, -1).applyQuaternion(state.quaternion);
    const velocity = _forward.clone().multiplyScalar(state.speed);
    if (!state.onGround) {
      let sink = 0;
      if (state.stalled) sink += 2.2 + (STALL_SPEED - state.speed) * 0.6;
      else if (state.speed < 30) sink += (30 - state.speed) * 0.1;
      sink += (1 - Math.cos(d.bank)) * state.speed * 0.055;
      velocity.y -= sink;
      velocity.add(state.wind);
    }
    state.position.addScaledVector(velocity, dt);
    state.verticalSpeed += (velocity.y - state.verticalSpeed) * Math.min(1, dt * 5);
    state.groundSpeed = Math.hypot(velocity.x, velocity.z);

    // Meeting the ground (or the sea).
    const ground = Math.max(groundHeight(state.position.x, state.position.z), WATER_LEVEL);
    const gearY = state.position.y - GEAR_DROP;
    if (gearY <= ground) {
      const sink = -state.verticalSpeed;
      const runway = runwayUnder();
      const onWater = groundHeight(state.position.x, state.position.z) < WATER_LEVEL + 0.4;
      if (!state.onGround) {
        // Touchdown judgement.
        let quality;
        if (onWater) quality = 'ditched';
        else if (Math.abs(d.bank) > 0.62 || d.pitch < -0.34) quality = 'crash';
        else if (sink > 4.6 || (state.speed > 56 && !runway)) quality = 'crash';
        else if (sink > 2.7) quality = 'hard';
        else if (sink > 1.35) quality = 'firm';
        else quality = 'smooth';
        if (quality === 'hard') state.damage = Math.min(1, state.damage + 0.34);
        if (quality === 'firm') state.damage = Math.min(1, state.damage + 0.07);
        if (!runway && !onWater && quality !== 'crash') {
          state.damage = Math.min(1, state.damage + 0.18); // rough field
          if (quality === 'smooth') quality = 'firm';
        }
        state.lastTouchdown = { quality, runway, sink };
        events.push({ type: 'touchdown', quality, runway, sink });
        if (quality === 'crash' || quality === 'ditched') {
          state.damage = 1;
          events.push({ type: 'crash', reason: quality });
        }
      }
      state.onGround = true;
      state.position.y = ground + GEAR_DROP;
      if (state.verticalSpeed < 0) state.verticalSpeed = 0;
    } else if (gearY > ground + 1.2 && state.speed > ROTATE_SPEED * 0.8) {
      state.onGround = false;
    }
    // Fuselage into a hillside counts even if the gear has not arrived.
    if (!state.onGround && groundHeight(state.position.x, state.position.z) > state.position.y - 0.7) {
      state.damage = 1;
      events.push({ type: 'crash', reason: 'terrain' });
    }
    return events;
  }

  return {
    state,
    spawnAt,
    step,
    derive,
    runwayUnder,
    get headingDeg() {
      const deg = THREE.MathUtils.radToDeg(derive().heading);
      return ((deg % 360) + 360) % 360;
    },
    get pitch() { return derive().pitch; },
    get bank() { return derive().bank; },
    get speedKt() { return state.speed * 1.944; },
    get altFt() { return state.position.y * 3.281; },
    get aglFt() {
      return (state.position.y - Math.max(
        groundHeight(state.position.x, state.position.z), WATER_LEVEL,
      )) * 3.281;
    },
    get vsiFpm() { return state.verticalSpeed * 196.85; },
  };
}
