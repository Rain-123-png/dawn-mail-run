// flight-model.js — arcade flight physics for Dawn Mail Run.
//
// Pure simulation, no rendering: main.js feeds pilot input and world queries
// (ground height, surface type) and reads back the aircraft state plus a list
// of events (liftoff, touchdown, crash...) for missions, HUD and audio.
//
// Conventions: metres, seconds. x east, z south, y up, north is -z.
// heading 0 = north, growing clockwise (east = PI/2). pitch > 0 nose up.
// bank > 0 right wing down. speed is airspeed along the flight path.

export const STALL_SPEED = 23;      // m/s, below this the wing gives up
export const ROTATE_SPEED = 27;     // m/s, nose may lift on the roll
export const GEAR_HEIGHT = 1.1;     // fuselage centre above ground at rest
const GRAVITY = 9.81;
const DRAG_K = 0.0021;              // quadratic drag, tuned for ~57 m/s flat out
const MAX_PITCH = 0.44;             // rad of nose-up/down the stick can ask for
const MAX_BANK = 1.02;              // rad of bank the stick can ask for

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const approach = (v, target, maxDelta) =>
  v + clamp(target - v, -maxDelta, maxDelta);

export function createFlightState(start) {
  return {
    pos: { x: start.x, y: start.y, z: start.z },
    heading: start.heading,
    pitch: 0,
    bank: 0,
    speed: 0,
    vy: 0,                 // vertical speed, for HUD and touchdown judging
    throttle: 0,
    fuel: 1,               // 0..1
    airframe: 1,           // 0..1, 0 is a wreck
    onGround: true,
    stalled: false,
    engineOn: true,
    crashed: null,         // reason string once the sortie is over
    groundSpeed: 0,
  };
}

// env: { groundHeight(x, z), surfaceAt(x, z) -> 'runway' | 'grass' | 'water' }
// input: { pitch, roll, rudder (-1..1), throttleDelta, brake }
export function stepFlight(s, input, dt, env) {
  const events = [];
  if (s.crashed) return events;
  dt = Math.min(dt, 0.05);

  s.throttle = clamp(s.throttle + input.throttleDelta * dt, 0, 1);
  if (s.fuel <= 0) s.engineOn = false;
  if (s.engineOn) {
    // Full throttle burns about 16% in 77 s: the Gull Rock refuel matters,
    // but a careful pilot is never stranded by arithmetic alone.
    s.fuel = Math.max(0, s.fuel - (0.00025 + s.throttle * 0.00185) * dt);
  }

  const authority = clamp(s.speed / 40, 0.22, 1); // airflow over the controls
  s.stalled = !s.onGround && s.speed < STALL_SPEED;

  // --- attitude: the stick asks for an attitude, the plane flies to it ---
  const flare = 1 + 0.3 * clamp((34 - s.speed) / 10, 0, 1); // extra pitch when slow
  let pitchTarget = input.pitch * MAX_PITCH * flare;
  if (s.onGround) {
    // Nose stays planted until rotate speed, then may lift.
    pitchTarget = s.speed >= ROTATE_SPEED ? Math.max(0, pitchTarget) : 0;
  } else if (s.stalled) {
    pitchTarget = Math.min(pitchTarget, -0.16); // stall drops the nose
  }
  const pitchRate = 0.95 * authority * (s.stalled ? 0.45 : 1);
  s.pitch = approach(s.pitch, pitchTarget, pitchRate * dt);

  const bankTarget = s.onGround ? 0 : input.roll * MAX_BANK;
  s.bank = approach(s.bank, bankTarget, 1.7 * authority * dt);

  // --- heading: coordinated turn from bank, plus a little rudder ---
  if (s.onGround) {
    const steer = clamp(s.speed / 14, 0, 1);
    s.heading += (input.rudder * 0.55 + input.roll * 0.3) * steer * dt;
  } else {
    const turn = (GRAVITY * Math.tan(s.bank)) / Math.max(s.speed, 18);
    s.heading += (turn + input.rudder * 0.13 * authority) * dt;
  }
  s.heading = ((s.heading % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

  // --- speed: thrust, drag, gravity along the flight path ---
  const thrust = s.engineOn
    ? s.throttle * 8.6 * (1 - s.speed / 260)
    : 0;
  let drag = DRAG_K * s.speed * s.speed;
  if (s.speed > 62) drag += 0.004 * (s.speed - 62) * (s.speed - 62); // overspeed
  let accel = thrust - drag;
  if (!s.onGround) accel -= GRAVITY * Math.sin(s.pitch);
  if (s.onGround) {
    const surface = env.surfaceAt(s.pos.x, s.pos.z);
    accel -= 0.55;                                   // rolling friction
    if (surface === 'grass') {
      accel -= 1.7;                                  // soft field drag
      if (s.speed > 24) damage(s, dt * 0.02 * (s.speed - 24) / 10, events, 'rough ground');
    }
    if (input.brake) accel -= 5.5;
    if (s.speed <= 0.05 && accel < 0) accel = 0;     // parked stays parked
  }
  s.speed = Math.max(0, s.speed + accel * dt);

  // --- vertical motion ---
  if (s.onGround) {
    s.vy = 0;
    const groundY = env.groundHeight(s.pos.x, s.pos.z) + GEAR_HEIGHT;
    s.pos.y = groundY;
    if (s.speed >= ROTATE_SPEED && s.pitch > 0.055) {
      s.onGround = false;
      s.vy = s.speed * Math.sin(s.pitch);
      events.push({ type: 'liftoff' });
    }
  } else {
    const stallSink = s.stalled ? (STALL_SPEED - s.speed) * 0.55 : 0;
    s.vy = s.speed * Math.sin(s.pitch) - stallSink;
    s.pos.y += s.vy * dt;
  }

  // --- horizontal motion ---
  const horizontal = s.speed * Math.cos(s.onGround ? 0 : s.pitch);
  s.groundSpeed = horizontal;
  s.pos.x += Math.sin(s.heading) * horizontal * dt;
  s.pos.z += -Math.cos(s.heading) * horizontal * dt;

  // --- arrival: touchdown, ditching, or worse ---
  // Only while descending: on the liftoff step the plane still sits exactly
  // at ground height with a positive climb rate, and that is not a landing.
  if (!s.onGround) {
    const groundY = env.groundHeight(s.pos.x, s.pos.z) + GEAR_HEIGHT;
    if (s.pos.y <= groundY && s.vy < 0.3) {
      s.pos.y = groundY;
      arrive(s, env, events);
    } else if (s.pos.y < groundY) {
      s.pos.y = groundY; // skimming the surface, still flying
    }
  }

  if (s.airframe <= 0 && !s.crashed) {
    s.crashed = 'The airframe gave up.';
    events.push({ type: 'crash', reason: s.crashed });
  }
  return events;
}

function damage(s, amount, events, why) {
  if (amount <= 0) return;
  s.airframe = Math.max(0, s.airframe - amount);
  events.push({ type: 'damage', amount, why });
}

// Judge a touchdown from sink rate, attitude and surface.
function arrive(s, env, events) {
  const surface = env.surfaceAt(s.pos.x, s.pos.z);
  const sink = -s.vy;
  if (surface === 'water') {
    s.crashed = 'You ditched in the bay. The mail is soggy, the pilot is fine.';
    events.push({ type: 'crash', reason: s.crashed, ditched: true });
    return;
  }
  if (Math.abs(s.bank) > 0.55 || s.pitch < -0.28 || sink > 7.5) {
    s.crashed = sink > 7.5
      ? 'You arrived far too fast vertically. The island wins.'
      : 'A wingtip caught the ground and cartwheeled the mail plane.';
    events.push({ type: 'crash', reason: s.crashed });
    return;
  }
  s.onGround = true;
  s.pitch = Math.max(0, s.pitch * 0.3);
  s.bank = 0;
  let quality = 'hard';
  if (sink <= 1.2) quality = 'smooth';
  else if (sink <= 2.6) quality = 'firm';
  if (quality === 'hard') damage(s, 0.12, events, 'hard landing');
  if (surface !== 'runway') {
    quality = 'rough';
    damage(s, 0.05 + s.speed * 0.0015, events, 'rough field');
  }
  events.push({
    type: 'touchdown',
    quality,
    sink,
    onRunway: surface === 'runway',
    x: s.pos.x,
    z: s.pos.z,
  });
  s.vy = 0;
}

export function headingDegrees(s) {
  return Math.round((s.heading * 180) / Math.PI) % 360;
}

export function knots(s) {
  return s.speed * 1.94384;
}

export function feetAboveSea(s) {
  return s.pos.y * 3.28084;
}
