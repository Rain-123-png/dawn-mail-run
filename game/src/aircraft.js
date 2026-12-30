// aircraft.js — the mail plane herself: a high-wing prop plane built from
// primitives (lathed fuselage, slab wing, spinning prop with blur disc,
// moving control surfaces, nav lights) plus a cockpit interior whose
// instrument panel is a live canvas texture with a six-pack of gauges.
//
// Model space: nose toward -z, wings along x, up is +y. The fuselage centre
// sits GEAR_HEIGHT above the ground at rest, matching the flight model.

import * as THREE from 'three';
import { knots, feetAboveSea, headingDegrees } from './flight-model.js';

const std = (color, opts = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.05, ...opts });

const TEAL = 0x37a89f;
const CREAM = 0xf3e5c8;
const DARK = 0x33404a;

function buildFuselage() {
  // Lathe profile from tail (negative) to nose (positive), radius pairs.
  const profile = [
    [0.02, -3.9], [0.28, -3.7], [0.42, -3.0], [0.55, -2.0],
    [0.78, -1.0], [0.88, -0.2], [0.88, 0.7], [0.76, 1.5],
    [0.64, 2.2], [0.54, 2.9], [0.36, 3.35], [0.12, 3.55],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(profile, 20);
  geo.rotateX(-Math.PI / 2); // lathe axis +y becomes nose -z
  const body = new THREE.Mesh(geo, std(TEAL));
  body.castShadow = true;
  const group = new THREE.Group();
  group.add(body);
  // Cream cheatline stripe along each side.
  for (const side of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 4.6), std(CREAM));
    stripe.position.set(side * 0.8, -0.08, 0.4);
    group.add(stripe);
    // Cabin windows.
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.52, 1.7),
      std(0x9fd4e8, { roughness: 0.15, metalness: 0.4 }));
    glass.position.set(side * 0.84, 0.42, -0.55);
    group.add(glass);
  }
  // Windshield.
  const shield = new THREE.Mesh(
    new THREE.PlaneGeometry(1.25, 0.72),
    std(0x9fd4e8, { roughness: 0.12, metalness: 0.4, side: THREE.DoubleSide }));
  shield.position.set(0, 0.52, -1.62);
  shield.rotation.x = -0.42;
  group.add(shield);
  // Registration on the rear fuselage, both sides.
  const regTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 64);
    g.fillStyle = '#f3e5c8';
    g.font = 'bold 44px sans-serif';
    g.textAlign = 'center';
    g.fillText('DMR·1', 128, 46);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();
  for (const side of [-1, 1]) {
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 0.42),
      new THREE.MeshBasicMaterial({ map: regTex, transparent: true }));
    plate.position.set(side * 0.52, 0.12, 2.35);
    plate.rotation.y = side * Math.PI / 2;
    group.add(plate);
  }
  // Belly cargo pod where the mail rides.
  const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.7, 4, 10), std(CREAM));
  pod.rotation.x = Math.PI / 2;
  pod.position.set(0, -0.92, -0.1);
  pod.castShadow = true;
  group.add(pod);
  return group;
}

function buildWing() {
  const group = new THREE.Group();
  const wingMat = std(TEAL);
  const centre = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.17, 1.75), wingMat);
  centre.castShadow = true;
  group.add(centre);
  const ailerons = [];
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 1.45), std(CREAM));
    tip.position.set(side * 4.85, 0.1, 0.08);
    tip.rotation.z = side * 0.06;
    tip.castShadow = true;
    group.add(tip);
    // Aileron on a hinge pivot at the trailing edge.
    const hinge = new THREE.Group();
    hinge.position.set(side * 3.9, 0, 0.88);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.08, 0.52), std(CREAM));
    flap.position.z = 0.26;
    hinge.add(flap);
    group.add(hinge);
    ailerons.push({ hinge, side });
    // Strut from lower fuselage to wing.
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), std(DARK));
    strut.position.set(side * 1.75, -0.85, -0.1);
    strut.rotation.z = side * 1.12;
    group.add(strut);
  }
  group.position.set(0, 1.28, 0.12);
  return { group, ailerons };
}

function buildTail() {
  const group = new THREE.Group();
  const stab = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.13, 1.15), std(TEAL));
  stab.castShadow = true;
  group.add(stab);
  const elevatorHinge = new THREE.Group();
  elevatorHinge.position.set(0, 0, 0.58);
  const elevator = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.08, 0.55), std(CREAM));
  elevator.position.z = 0.28;
  elevatorHinge.add(elevator);
  group.add(elevatorHinge);
  const finShape = new THREE.Shape();
  finShape.moveTo(-0.7, 0);
  finShape.lineTo(0.55, 0);
  finShape.lineTo(0.5, 1.55);
  finShape.quadraticCurveTo(0.1, 1.85, -0.45, 1.5);
  finShape.lineTo(-0.7, 0.4);
  finShape.closePath();
  const fin = new THREE.Mesh(
    new THREE.ExtrudeGeometry(finShape, { depth: 0.13, bevelEnabled: false }),
    std(TEAL));
  fin.rotation.y = Math.PI / 2;
  fin.position.set(0.065, 0.05, 0.1);
  fin.castShadow = true;
  group.add(fin);
  const rudderHinge = new THREE.Group();
  rudderHinge.position.set(0, 0.75, 0.62);
  const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.45, 0.55), std(CREAM));
  rudder.position.z = 0.28;
  rudderHinge.add(rudder);
  group.add(rudderHinge);
  group.position.set(0, 0.32, 3.35);
  return { group, elevatorHinge, rudderHinge };
}

function buildProp() {
  const group = new THREE.Group();
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.85, 12), std(CREAM));
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -0.3;
  group.add(spinner);
  const blades = new THREE.Group();
  for (let i = 0; i < 2; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.75, 0.07), std(DARK));
    blade.rotation.z = i * Math.PI / 2;
    blades.add(blade);
    for (const end of [-1, 1]) {
      const tipCap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.08), std(0xe8a13a));
      const a = i * Math.PI / 2;
      tipCap.position.set(-Math.sin(a) * end * 1.24, Math.cos(a) * end * 1.24, 0);
      tipCap.rotation.z = a;
      blades.add(tipCap);
    }
  }
  group.add(blades);
  // Translucent blur disc, opacity follows rpm; hidden from the cockpit.
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.42, 28),
    new THREE.MeshBasicMaterial({
      color: 0x2c343a, transparent: true, opacity: 0.16,
      side: THREE.DoubleSide, depthWrite: false,
    }));
  disc.position.z = 0.05;
  group.add(disc);
  group.position.set(0, 0, -3.62);
  return { group, blades, disc };
}

function buildGear() {
  const group = new THREE.Group();
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.5, 6), std(DARK));
    leg.position.set(side * 0.85, -0.55, -0.55);
    leg.rotation.z = side * 0.5;
    group.add(leg);
    const wheel = new THREE.Group();
    const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.15, 8, 16), std(0x22262a));
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 10), std(CREAM));
    hub.rotation.z = Math.PI / 2;
    wheel.add(tyre, hub);
    wheel.position.set(side * 1.18, -0.72, -0.55);
    wheel.rotation.y = Math.PI / 2;
    group.add(wheel);
  }
  const tailWheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.08, 6, 12), std(0x22262a));
  tailWheel.position.set(0, -0.95, 3.55);
  tailWheel.rotation.y = Math.PI / 2;
  group.add(tailWheel);
  return group;
}

function buildLights() {
  const group = new THREE.Group();
  const mk = (color, x, y, z) => {
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 6),
      new THREE.MeshBasicMaterial({ color }));
    bulb.position.set(x, y, z);
    group.add(bulb);
    return bulb;
  };
  mk(0xff4444, -5.95, 1.12, -0.3);   // port red
  mk(0x44ff77, 5.95, 1.12, -0.3);    // starboard green
  mk(0xffffff, 0, 0.35, 4.05);       // tail white
  const beacon = mk(0xff3333, 0, 2.25, 3.45);
  return { group, beacon };
}

// ------------------------------------------------------------- cockpit

function gaugeFace(g, x, y, r, label) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = '#0d1218';
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = '#e6cf9e';
  g.stroke();
  g.fillStyle = '#e8dcc0';
  g.font = `bold ${Math.max(11, r * 0.3)}px sans-serif`;
  g.textAlign = 'center';
  g.fillText(label, x, y + r * 0.62);
}

function needle(g, x, y, r, angle, colour = '#ffd98a') {
  g.beginPath();
  g.moveTo(x - Math.sin(angle) * r * 0.18, y + Math.cos(angle) * r * 0.18);
  g.lineTo(x + Math.sin(angle) * r * 0.82, y - Math.cos(angle) * r * 0.82);
  g.lineWidth = 4;
  g.strokeStyle = colour;
  g.stroke();
  g.beginPath();
  g.arc(x, y, 5, 0, Math.PI * 2);
  g.fillStyle = '#e8dcc0';
  g.fill();
}

function drawPanel(g, s) {
  const W = 640;
  const H = 320;
  g.fillStyle = '#1b232c';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#33414e';
  g.fillRect(0, 0, W, 34);
  g.fillStyle = '#ffd98a';
  g.font = 'bold 20px sans-serif';
  g.textAlign = 'left';
  g.fillText('DAWN MAIL RUN', 18, 24);
  g.textAlign = 'right';
  g.fillStyle = s.fuel < 0.18 ? '#ff7a5c' : '#9fd4a8';
  g.fillText(`FUEL ${(s.fuel * 100).toFixed(0)}%`, W - 18, 24);

  const cols = [110, 320, 530];
  const rows = [118, 252];
  const r = 62;
  // Airspeed (knots, 0..140 around the dial).
  gaugeFace(g, cols[0], rows[0], r, 'KNOTS');
  for (let v = 0; v <= 140; v += 20) {
    const a = -2.35 + (v / 140) * 4.7;
    g.fillStyle = v >= 45 && v <= 110 ? '#9fd4a8' : '#e8dcc0';
    g.font = 'bold 15px sans-serif';
    g.textAlign = 'center';
    g.fillText(String(v), cols[0] + Math.sin(a) * r * 0.72, rows[0] - Math.cos(a) * r * 0.72 + 5);
  }
  needle(g, cols[0], rows[0], r, -2.35 + Math.min(knots(s), 140) / 140 * 4.7);
  // Attitude indicator.
  gaugeFace(g, cols[1], rows[0], r, 'ATTITUDE');
  g.save();
  g.beginPath();
  g.arc(cols[1], rows[0], r - 4, 0, Math.PI * 2);
  g.clip();
  g.translate(cols[1], rows[0]);
  g.rotate(-s.bank);
  g.translate(0, s.pitch * r * 1.5);
  g.fillStyle = '#7db8dd';
  g.fillRect(-r, -r * 2, r * 2, r * 2);
  g.fillStyle = '#a8763e';
  g.fillRect(-r, 0, r * 2, r * 2);
  g.fillStyle = '#ffffff';
  g.fillRect(-r, -1.5, r * 2, 3);
  g.restore();
  g.strokeStyle = '#ffd98a';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(cols[1] - 34, rows[0]);
  g.lineTo(cols[1] - 10, rows[0]);
  g.lineTo(cols[1], rows[0] + 8);
  g.lineTo(cols[1] + 10, rows[0]);
  g.lineTo(cols[1] + 34, rows[0]);
  g.stroke();
  // Altimeter (feet, long needle hundreds, short thousands).
  gaugeFace(g, cols[2], rows[0], r, 'FEET');
  const feet = Math.max(0, feetAboveSea(s));
  for (let v = 0; v < 10; v++) {
    const a = (v / 10) * Math.PI * 2;
    g.fillStyle = '#e8dcc0';
    g.font = 'bold 16px sans-serif';
    g.textAlign = 'center';
    g.fillText(String(v), cols[2] + Math.sin(a) * r * 0.74, rows[0] - Math.cos(a) * r * 0.74 + 5);
  }
  needle(g, cols[2], rows[0], r * 0.62, (feet / 10000) * Math.PI * 2, '#e8dcc0');
  needle(g, cols[2], rows[0], r, ((feet % 1000) / 1000) * Math.PI * 2);
  // Turn coordinator: a little plane banking with you.
  gaugeFace(g, cols[0], rows[1], r, 'TURN');
  g.save();
  g.translate(cols[0], rows[1] - 6);
  g.rotate(s.bank * 0.8);
  g.fillStyle = '#ffd98a';
  g.fillRect(-38, -3, 76, 6);
  g.fillRect(-4, -16, 8, 26);
  g.restore();
  // Heading gyro.
  gaugeFace(g, cols[1], rows[1], r, 'HEADING');
  const hdg = headingDegrees(s);
  for (const [label, deg] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) {
    const a = ((deg - hdg) * Math.PI) / 180;
    g.fillStyle = label === 'N' ? '#ff9a7a' : '#e8dcc0';
    g.font = 'bold 19px sans-serif';
    g.textAlign = 'center';
    g.fillText(label, cols[1] + Math.sin(a) * r * 0.7, rows[1] - Math.cos(a) * r * 0.7 + 6);
  }
  g.fillStyle = '#ffd98a';
  g.beginPath();
  g.moveTo(cols[1], rows[1] - r + 6);
  g.lineTo(cols[1] - 8, rows[1] - r + 22);
  g.lineTo(cols[1] + 8, rows[1] - r + 22);
  g.closePath();
  g.fill();
  g.font = 'bold 22px sans-serif';
  g.fillText(`${String(hdg).padStart(3, '0')}°`, cols[1], rows[1] + 8);
  // Vertical speed (feet per minute).
  gaugeFace(g, cols[2], rows[1], r, 'FT/MIN');
  const fpm = s.vy * 196.85;
  for (const v of [-2, -1, 0, 1, 2]) {
    const a = v * 1.15;
    g.fillStyle = '#e8dcc0';
    g.font = 'bold 15px sans-serif';
    g.textAlign = 'center';
    g.fillText(v === 0 ? '0' : `${v > 0 ? '+' : ''}${v}k`,
      cols[2] + Math.sin(a) * r * 0.72, rows[1] - Math.cos(a) * r * 0.72 + 5);
  }
  needle(g, cols[2], rows[1], r,
    Math.max(-2.4, Math.min(2.4, (fpm / 2000) * 2.3)));
  // Warning lamps along the bottom edge.
  const lamps = [
    ['STALL', s.stalled, '#ff5544'],
    ['LOW FUEL', s.fuel < 0.18, '#ffb03a'],
    ['DAMAGE', s.airframe < 0.55, '#ff5544'],
  ];
  lamps.forEach(([label, on, colour], i) => {
    const x = 150 + i * 170;
    g.fillStyle = on ? colour : '#39434c';
    g.beginPath();
    g.roundRect(x - 62, H - 30, 124, 22, 5);
    g.fill();
    g.fillStyle = on ? '#1a1206' : '#7d8a94';
    g.font = 'bold 14px sans-serif';
    g.textAlign = 'center';
    g.fillText(label, x, H - 14);
  });
}

function buildCockpit() {
  const group = new THREE.Group();
  const panelCanvas = document.createElement('canvas');
  panelCanvas.width = 640;
  panelCanvas.height = 320;
  const panelCtx = panelCanvas.getContext('2d');
  const panelTex = new THREE.CanvasTexture(panelCanvas);
  panelTex.colorSpace = THREE.SRGBColorSpace;
  // Panel sits close and high so the six-pack fills the lower frame;
  // the glareshield caps it and a low, narrow cowling runs to the nose
  // (the fuselage body itself is hidden in cockpit view, see update()).
  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 0.95, 0.09),
    [std(DARK), std(DARK), std(DARK), std(DARK),
     new THREE.MeshBasicMaterial({ map: panelTex }), std(DARK)]);
  panel.position.set(0, 0.18, -1.85);
  panel.rotation.x = 0.13;
  group.add(panel);
  const glareshield = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.06, 0.3), std(0x1e262e));
  glareshield.position.set(0, 0.7, -1.72);
  glareshield.rotation.x = 0.13;
  group.add(glareshield);
  // Tapered cowling: a squashed, stretched half-capsule whose top line
  // stays well below the panel top, so runway and sky read over it.
  const cowling = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 0.9, 4, 12), std(TEAL));
  cowling.rotation.x = Math.PI / 2;
  cowling.scale.set(1, 1, 0.62);
  cowling.position.set(0, 0.08, -2.75);
  group.add(cowling);
  const cowlingStripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 1.2), std(CREAM));
  cowlingStripe.position.set(0, 0.34, -2.9);
  cowlingStripe.rotation.x = 0.045;
  group.add(cowlingStripe);
  // Windscreen pillars and roof frame the dawn.
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.5, 0.055), std(DARK));
    pillar.position.set(side * 1.45, 0.85, -1.75);
    pillar.rotation.x = 0.24;
    group.add(pillar);
    const sideFrame = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 2.0), std(DARK));
    sideFrame.position.set(side * 1.45, 1.56, -0.55);
    group.add(sideFrame);
    const cabane = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.05, 6), std(DARK));
    cabane.position.set(side * 0.62, 1.3, -0.85);
    cabane.rotation.z = side * 0.5;
    group.add(cabane);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 1.35), std(TEAL));
  roof.position.set(0, 1.64, 0.02);
  group.add(roof);
  // Yoke on its column, turning and pushing with the pilot's input.
  const yoke = new THREE.Group();
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.62, 8), std(DARK));
  column.rotation.x = Math.PI / 2 - 0.35;
  column.position.z = 0.24;
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.045, 8, 20), std(0x1e262e));
  wheel.scale.set(1.25, 0.82, 1);
  yoke.add(column, wheel);
  yoke.position.set(-0.32, -0.3, -1.12);
  yoke.scale.setScalar(0.8);
  group.add(yoke);
  // Throttle lever on the centre pedestal.
  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, 0.9), std(DARK));
  pedestal.position.set(0, -0.62, -0.95);
  group.add(pedestal);
  const lever = new THREE.Group();
  const leverArm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6), std(0xd8d8d8));
  leverArm.position.y = 0.21;
  const leverKnob = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), std(0xc8433a));
  leverKnob.position.y = 0.44;
  lever.add(leverArm, leverKnob);
  lever.position.set(0, -0.4, -0.95);
  group.add(lever);
  group.visible = false;
  return { group, panelCtx, panelTex, yoke, lever, roof };
}

export function buildAircraft(scene) {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const body = buildFuselage();
  group.add(body);
  const wing = buildWing();
  group.add(wing.group);
  const tail = buildTail();
  group.add(tail.group);
  const prop = buildProp();
  group.add(prop.group);
  group.add(buildGear());
  const lights = buildLights();
  group.add(lights.group);
  const cockpit = buildCockpit();
  group.add(cockpit.group);
  scene.add(group);

  let propAngle = 0;
  return {
    group,
    cockpit,
    // Place and animate the plane from flight state + pilot input.
    update(s, input, dt, t, cockpitView) {
      group.position.set(s.pos.x, s.pos.y, s.pos.z);
      group.rotation.y = -s.heading;
      group.rotation.x = s.pitch;
      group.rotation.z = -s.bank;
      const rpm = s.engineOn ? 0.18 + s.throttle * 0.82 : 0;
      propAngle += dt * (4 + rpm * 95);
      prop.blades.rotation.z = propAngle;
      prop.blades.visible = rpm < 0.55;
      prop.disc.visible = !cockpitView;
      prop.disc.material.opacity = 0.05 + rpm * 0.17;
      for (const { hinge, side } of wing.ailerons) {
        hinge.rotation.x = -input.roll * 0.42 * side;
      }
      tail.elevatorHinge.rotation.x = input.pitch * 0.4;
      tail.rudderHinge.rotation.y = -input.rudder * 0.45;
      lights.beacon.material.color.setHex(
        Math.sin(t * 6.5) > 0.55 ? 0xff3333 : 0x661111);
      cockpit.group.visible = cockpitView;
      // The lathe body would fill the windscreen from the pilot's eye;
      // the cockpit group carries its own low cowling instead. The wing
      // and roof overhead are likewise out of the pilot's sightline.
      body.visible = !cockpitView;
      wing.group.visible = !cockpitView;
      cockpit.roof.visible = !cockpitView;
      if (cockpitView) {
        drawPanel(cockpit.panelCtx, s);
        cockpit.panelTex.needsUpdate = true;
        cockpit.yoke.rotation.z = -input.roll * 0.85;
        cockpit.yoke.position.z = -1.12 + input.pitch * 0.13;
        cockpit.lever.rotation.x = 0.55 - s.throttle * 1.05;
      }
    },
  };
}
