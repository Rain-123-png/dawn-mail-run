// aircraft.js — the little mail plane, built from primitives: lathed
// fuselage, extruded wing and tail, spinning prop with blur disc, lit nav
// lights, and a cockpit interior with a live instrument panel for the
// pilot's-eye camera. Nose points down -Z, wings span X, up is +Y.
import * as THREE from '../vendor/three.module.min.js';

const CREAM = 0xf3e9d2, TEAL = 0x35a3a0, ORANGE = 0xf07f2e, DARK = 0x2c3540;

function material(color, roughness = 0.55, metalness = 0.08, emissive = 0x000000) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity: 0.55 });
}

function latheFuselage() {
  // Profile from tail tip (z=+4.3) to spinner backplate (z=-3.6): [radius, z]
  const profile = [
    [0.02, 4.3], [0.3, 4.05], [0.52, 3.4], [0.72, 2.4], [0.88, 1.2],
    [0.95, 0.1], [0.94, -0.9], [0.86, -1.9], [0.78, -2.7], [0.72, -3.3], [0.6, -3.6],
  ];
  const points = profile.map(([r, z]) => new THREE.Vector2(r, z));
  const geo = new THREE.LatheGeometry(points, 24);
  geo.rotateX(Math.PI / 2); // lathe axis Y -> Z (nose ends at -Z)
  const mesh = new THREE.Mesh(geo, material(CREAM, 0.42));
  mesh.scale.y = 1.08; // slightly taller than wide, like a real cabin
  mesh.castShadow = true;
  return mesh;
}

function extrudedPlanform(span, rootChord, tipChord, thickness, mat) {
  // Wing-like shape in plan view (X span, Z chord), extruded thin in Y.
  const s = new THREE.Shape();
  const hs = span / 2;
  s.moveTo(-hs + tipChord * 0.4, -tipChord / 2);
  s.quadraticCurveTo(-hs, -tipChord / 2, -hs, 0);
  s.quadraticCurveTo(-hs, tipChord / 2, -hs + tipChord * 0.4, tipChord / 2);
  s.lineTo(0, rootChord / 2);
  s.lineTo(hs - tipChord * 0.4, tipChord / 2);
  s.quadraticCurveTo(hs, tipChord / 2, hs, 0);
  s.quadraticCurveTo(hs, -tipChord / 2, hs - tipChord * 0.4, -tipChord / 2);
  s.lineTo(0, -rootChord / 2);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thickness, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.09, bevelSegments: 2,
  });
  geo.rotateX(Math.PI / 2); // shape XY -> XZ plan, thickness into Y
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

function finShape() {
  const s = new THREE.Shape(); // in ZY plane after rotation: x=chord, y=height
  s.moveTo(-1.15, 0);
  s.quadraticCurveTo(-0.95, 1.5, -0.15, 1.95);
  s.quadraticCurveTo(0.55, 2.05, 0.8, 1.2);
  s.lineTo(1.05, 0);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: false });
  geo.translate(0, 0, -0.07);
  geo.rotateY(Math.PI / 2); // chord into Z
  const mesh = new THREE.Mesh(geo, material(TEAL, 0.5));
  mesh.castShadow = true;
  return mesh;
}

function strutBetween(a, b, radius, mat) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 6), mat);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

function registrationPlate() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 96;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 96);
  g.font = 'bold 62px sans-serif';
  g.textAlign = 'center';
  g.fillStyle = '#fdf6e9';
  g.fillText('DMR·1', 128, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  const group = new THREE.Group();
  for (const side of [-1, 1]) {
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.64), mat);
    plate.position.set(side * 0.085, 1.25, 3.62);
    plate.rotation.y = side * Math.PI / 2;
    group.add(plate);
  }
  return group;
}

// --- cockpit panel ---------------------------------------------------------

function drawGauge(g, cx, cy, r, label, value01, ticks, redFrom = -1) {
  g.save();
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fillStyle = '#10151d'; g.fill();
  g.lineWidth = 3; g.strokeStyle = '#c8b490'; g.stroke();
  const start = Math.PI * 0.75, sweep = Math.PI * 1.5;
  for (let i = 0; i <= ticks; i++) {
    const a = start + (i / ticks) * sweep;
    const inner = i % 2 === 0 ? r * 0.78 : r * 0.86;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    g.lineTo(cx + Math.cos(a) * r * 0.93, cy + Math.sin(a) * r * 0.93);
    g.lineWidth = i % 2 === 0 ? 3 : 1.6;
    g.strokeStyle = redFrom >= 0 && i / ticks >= redFrom ? '#ff6a4d' : '#e8dcc0';
    g.stroke();
  }
  const na = start + Math.min(1, Math.max(0, value01)) * sweep;
  g.beginPath();
  g.moveTo(cx - Math.cos(na) * r * 0.18, cy - Math.sin(na) * r * 0.18);
  g.lineTo(cx + Math.cos(na) * r * 0.82, cy + Math.sin(na) * r * 0.82);
  g.lineWidth = 4; g.strokeStyle = '#ffb45e'; g.stroke();
  g.beginPath(); g.arc(cx, cy, r * 0.1, 0, Math.PI * 2);
  g.fillStyle = '#c8b490'; g.fill();
  g.font = `bold ${Math.round(r * 0.3)}px sans-serif`;
  g.textAlign = 'center'; g.fillStyle = '#e8dcc0';
  g.fillText(label, cx, cy + r * 0.62);
  g.restore();
}

function drawPanel(canvas, s) {
  const g = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  g.fillStyle = '#232b36'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,190,110,0.10)'; g.fillRect(0, 0, w, 26); // panel light wash
  // Six-pack: airspeed, attitude, altimeter / turn, heading, vertical speed
  drawGauge(g, 105, 105, 78, 'KNOTS', s.speedKt / 160, 16, 0.82);
  // Attitude indicator: blue over brown, banked and pitched.
  g.save();
  g.beginPath(); g.arc(320, 105, 78, 0, Math.PI * 2); g.clip();
  g.translate(320, 105); g.rotate(-s.bank); g.translate(0, s.pitch * 90);
  g.fillStyle = '#4d7fb8'; g.fillRect(-120, -160, 240, 160);
  g.fillStyle = '#8a6844'; g.fillRect(-120, 0, 240, 160);
  g.fillStyle = '#fdf6e9'; g.fillRect(-120, -2, 240, 4);
  g.restore();
  g.beginPath(); g.arc(320, 105, 78, 0, Math.PI * 2);
  g.lineWidth = 3; g.strokeStyle = '#c8b490'; g.stroke();
  g.strokeStyle = '#ffb45e'; g.lineWidth = 5; // fixed aircraft symbol
  g.beginPath();
  g.moveTo(272, 105); g.lineTo(306, 105); g.lineTo(320, 117); g.lineTo(334, 105); g.lineTo(368, 105);
  g.stroke();
  drawGauge(g, 535, 105, 78, 'FEET ×100', (s.altFt % 1000) / 1000, 10);
  g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ffe2b0';
  g.fillText(String(Math.round(s.altFt)), 535, 218);
  drawGauge(g, 105, 305, 66, 'TURN', 0.5 + s.turnRate * 0.5, 8);
  drawGauge(g, 320, 305, 66, 'HEADING', s.headingDeg / 360, 12);
  g.fillStyle = '#ffe2b0'; g.font = 'bold 28px sans-serif';
  g.fillText(String(Math.round(s.headingDeg)).padStart(3, '0') + '°', 320, 402);
  drawGauge(g, 535, 305, 66, 'CLIMB', 0.5 + Math.max(-1, Math.min(1, s.vsiFpm / 2000)) * 0.5, 8);
  // Warning lamps
  const lamp = (x, label, on, color) => {
    g.fillStyle = on ? color : '#39424e';
    g.beginPath(); g.roundRect(x, 428, 128, 34, 7); g.fill();
    g.fillStyle = on ? '#1c1206' : '#7d8794';
    g.font = 'bold 19px sans-serif'; g.textAlign = 'center';
    g.fillText(label, x + 64, 452);
  };
  lamp(60, 'STALL', s.stalled, '#ff5a3c');
  lamp(256, 'LOW FUEL', s.fuel01 < 0.22, '#ffb45e');
  lamp(452, 'MAIL ABOARD', s.mailAboard, '#7fd08a');
}

function buildCockpit() {
  const group = new THREE.Group();
  const panelCanvas = document.createElement('canvas');
  panelCanvas.width = 640; panelCanvas.height = 480;
  const panelTex = new THREE.CanvasTexture(panelCanvas);
  panelTex.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(1.35, 1.01),
    new THREE.MeshBasicMaterial({ map: panelTex }),
  );
  panel.position.set(0, 0.26, -1.95);
  panel.rotation.x = -0.04;
  const panelBack = new THREE.Mesh(new THREE.BoxGeometry(1.48, 1.14, 0.16), material(DARK, 0.8, 0, 0x14100c));
  panelBack.position.set(0, 0.26, -2.12);
  const glareshield = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.06, 0.34), material(0x2c3540, 0.9, 0, 0x1c1610));
  glareshield.position.set(0, 0.78, -1.9);
  glareshield.rotation.x = 0.16;
  // Windshield pillars and roof beam frame the view.
  const pillarMat = material(0xe6d9bd, 0.7, 0, 0x4a3d2c);
  for (const side of [-1, 1]) {
    const pillar = strutBetween(
      new THREE.Vector3(side * 1.02, -0.3, -1.7),
      new THREE.Vector3(side * 0.94, 1.62, -1.15), 0.028, pillarMat,
    );
    group.add(pillar);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.15, 2.5), material(0xe6d9bd, 0.85, 0, 0x4a3d2c));
    wall.position.set(side * 0.9, -0.42, -0.35);
    group.add(wall);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.08, 1.1), material(0xe6d9bd, 0.85, 0, 0x4a3d2c));
  roof.position.set(0, 1.66, -0.05);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 2.9), material(0x4a4238, 0.95, 0, 0x2c241c));
  floor.position.set(0, -0.98, -0.3);
  // Yoke on its column, tilts and turns with the controls.
  const yoke = new THREE.Group();
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.55, 8), material(DARK, 0.6));
  column.rotation.x = Math.PI / 2 - 0.35;
  column.position.z = 0.14;
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.04, 8, 24, Math.PI * 1.25), material(0x3a2e22, 0.7));
  wheel.rotation.z = Math.PI * 0.875;
  yoke.add(column, wheel);
  yoke.position.set(-0.42, 0.05, -1.28);
  // Throttle lever in the centre console.
  const console_ = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.55, 1.5), material(DARK, 0.85));
  console_.position.set(0, -0.68, -0.85);
  const lever = new THREE.Group();
  const leverArm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6), material(0xc8b490, 0.4, 0.6));
  leverArm.position.y = 0.21;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), material(ORANGE, 0.5));
  knob.position.y = 0.44;
  lever.add(leverArm, knob);
  lever.position.set(0, -0.42, -1.05);
  group.add(panel, panelBack, glareshield, roof, floor, yoke, console_, lever);
  group.visible = false;
  return { group, panelCanvas, panelTex, yoke, lever };
}

// --- whole aircraft --------------------------------------------------------

export function buildAircraft() {
  const group = new THREE.Group();
  const exterior = new THREE.Group(); // hidden parts in cockpit view
  const always = new THREE.Group();   // wing, tail, prop: seen from inside too
  group.add(exterior, always);

  const fuselage = latheFuselage();
  exterior.add(fuselage);

  // Cowling cheeks and air intakes either side of the spinner.
  const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.8, 0.9, 20), material(TEAL, 0.45));
  cowl.rotation.x = Math.PI / 2;
  cowl.position.z = -3.25;
  cowl.scale.y = 1; cowl.castShadow = true;
  always.add(cowl);
  for (const side of [-1, 1]) {
    const intake = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.3, 10), material(DARK, 0.7));
    intake.rotation.x = Math.PI / 2;
    intake.position.set(side * 0.44, -0.18, -3.72);
    always.add(intake);
  }

  // Propeller: two blades, spinner, and a translucent blur disc that fades
  // in with rpm while the blades fade out.
  const prop = new THREE.Group();
  prop.position.z = -3.86;
  const bladeMat = material(0x4a3524, 0.5);
  bladeMat.transparent = true;
  const blades = new THREE.Group();
  for (const dir of [0, Math.PI]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.17, 1.32, 0.05), bladeMat);
    blade.position.y = 0.72;
    blade.rotation.y = 0.42; // pitch twist
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.3, 0.055), material(ORANGE, 0.5));
    tip.position.y = 1.28;
    tip.rotation.y = 0.42;
    const holder = new THREE.Group();
    holder.rotation.z = dir;
    holder.add(blade, tip);
    blades.add(holder);
  }
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.62, 14), material(ORANGE, 0.4));
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -0.18;
  const blurDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1.42, 36),
    new THREE.MeshBasicMaterial({
      color: 0x3a2e22, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
    }),
  );
  prop.add(blades, spinner, blurDisc);
  always.add(prop);

  // Canopy glass over the cabin.
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(1, 24, 16),
    new THREE.MeshStandardMaterial({
      color: 0x274b63, roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.92,
    }),
  );
  canopy.scale.set(0.82, 0.82, 1.55);
  canopy.position.set(0, 0.72, -0.5);
  exterior.add(canopy);
  const canopyFrame = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.045, 6, 24), material(TEAL, 0.5));
  canopyFrame.scale.set(1, 0.9, 1);
  canopyFrame.position.set(0, 0.7, -1.3);
  exterior.add(canopyFrame);

  // High wing with orange tips, ailerons that move.
  const wing = extrudedPlanform(11.2, 1.85, 1.25, 0.15, material(TEAL, 0.5));
  wing.position.set(0, 1.68, -0.1);
  always.add(wing);
  const ailerons = [];
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.17, 1.18), material(ORANGE, 0.5));
    tip.position.set(side * 4.95, 1.7, -0.1);
    always.add(tip);
    const aileron = new THREE.Group();
    aileron.position.set(side * 3.6, 1.7, 0.73);
    const surface = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.07, 0.42), material(TEAL, 0.55));
    surface.position.z = 0.21;
    aileron.add(surface);
    always.add(aileron);
    ailerons.push(aileron);
    // Wing struts down to the lower longerons.
    always.add(strutBetween(
      new THREE.Vector3(side * 0.72, -0.55, -0.95),
      new THREE.Vector3(side * 2.5, 1.58, -0.55), 0.05, material(CREAM, 0.5),
    ));
    always.add(strutBetween(
      new THREE.Vector3(side * 0.72, -0.55, -0.15),
      new THREE.Vector3(side * 2.5, 1.58, 0.25), 0.05, material(CREAM, 0.5),
    ));
  }

  // Cabane struts carry the wing above the cabin roof.
  for (const side of [-1, 1]) {
    always.add(strutBetween(
      new THREE.Vector3(side * 0.78, 0.8, -0.95),
      new THREE.Vector3(side * 1.05, 1.6, -0.6), 0.028, material(TEAL, 0.5),
    ));
    always.add(strutBetween(
      new THREE.Vector3(side * 0.78, 0.8, 0.25),
      new THREE.Vector3(side * 1.05, 1.6, 0.35), 0.028, material(TEAL, 0.5),
    ));
  }

  // Tail feathers with moving elevator and rudder.
  const tailplane = extrudedPlanform(3.9, 1.25, 0.85, 0.1, material(TEAL, 0.5));
  tailplane.position.set(0, 0.42, 3.72);
  always.add(tailplane);
  const elevator = new THREE.Group();
  elevator.position.set(0, 0.44, 4.28);
  const elevatorSurface = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.06, 0.44), material(TEAL, 0.55));
  elevatorSurface.position.z = 0.22;
  elevator.add(elevatorSurface);
  always.add(elevator);
  const fin = finShape();
  fin.position.set(0, 0.35, 3.55);
  always.add(fin);
  const rudder = new THREE.Group();
  rudder.position.set(0, 0.4, 4.42);
  const rudderSurface = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.7, 0.55), material(ORANGE, 0.5));
  rudderSurface.position.set(0, 0.85, 0.26);
  rudder.add(rudderSurface);
  always.add(rudder);
  always.add(registrationPlate());

  // Cheatlines along the fuselage sides.
  for (const side of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 5.6), material(ORANGE, 0.5));
    stripe.position.set(side * 0.9, 0.05, 0.55);
    stripe.rotation.x = 0.035;
    exterior.add(stripe);
    const stripe2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 5.6), material(TEAL, 0.5));
    stripe2.position.set(side * 0.9, -0.16, 0.55);
    stripe2.rotation.x = 0.035;
    exterior.add(stripe2);
  }

  // Fixed gear: sprung legs, wheel spats, tailwheel.
  const gearMat = material(0x8b95a1, 0.45, 0.5);
  for (const side of [-1, 1]) {
    always.add(strutBetween(
      new THREE.Vector3(side * 0.55, -0.7, -1.15),
      new THREE.Vector3(side * 1.12, -1.85, -1.05), 0.09, gearMat,
    ));
    always.add(strutBetween(
      new THREE.Vector3(side * 0.55, -0.7, -0.35),
      new THREE.Vector3(side * 1.12, -1.85, -1.05), 0.07, gearMat,
    ));
    const spat = new THREE.Mesh(new THREE.SphereGeometry(0.52, 14, 10), material(TEAL, 0.5));
    spat.scale.set(0.42, 0.85, 1.55);
    spat.position.set(side * 1.12, -1.92, -1.0);
    spat.castShadow = true;
    always.add(spat);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.24, 16), material(0x22262c, 0.9));
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 1.12, -2.18, -1.02);
    always.add(wheel);
  }
  const tailwheel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 12), material(0x22262c, 0.9));
  tailwheel.rotation.z = Math.PI / 2;
  tailwheel.position.set(0, -0.62, 4.15);
  always.add(tailwheel);
  always.add(strutBetween(
    new THREE.Vector3(0, -0.25, 4.0), new THREE.Vector3(0, -0.6, 4.15), 0.05, gearMat,
  ));

  // Belly cargo pod where the mail sacks ride.
  const pod = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), material(TEAL, 0.55));
  pod.scale.set(0.62, 0.5, 1.7);
  pod.position.set(0, -1.02, -0.2);
  pod.castShadow = true;
  exterior.add(pod);

  // Nav lights and the blinking anti-collision beacon.
  const navLight = (color, x, y, z) => {
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 3 }),
    );
    bulb.position.set(x, y, z);
    always.add(bulb);
    return bulb;
  };
  navLight(0xff3b30, -5.62, 1.7, -0.1); // port red
  navLight(0x2ee66b, 5.62, 1.7, -0.1);  // starboard green
  navLight(0xfff6e0, 0, 0.45, 4.62);     // tail white
  const beacon = navLight(0xff3b30, 0, 2.48, 3.62);

  // Antenna mast and wire to the fin.
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.55, 5), material(DARK, 0.6));
  mast.position.set(0, 1.62, 0.35);
  exterior.add(mast);
  const wireGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 1.88, 0.35), new THREE.Vector3(0, 2.3, 3.5),
  ]);
  exterior.add(new THREE.Line(wireGeo, new THREE.LineBasicMaterial({ color: 0x22262c })));

  const cockpit = buildCockpit();
  group.add(cockpit.group);

  let propAngle = 0;
  return {
    group,
    // Spin the prop, deflect surfaces, blink the beacon. Called every frame
    // with the pilot's control positions and engine rpm 0..1.
    animate(dt, t, controls, rpm) {
      propAngle += dt * (4 + rpm * 95);
      blades.rotation.z = propAngle;
      blurDisc.material.opacity = Math.min(0.34, rpm * 0.4);
      bladeMat.opacity = 1 - Math.min(0.75, rpm * 0.85);
      ailerons[0].rotation.x = controls.roll * 0.45;
      ailerons[1].rotation.x = -controls.roll * 0.45;
      elevator.rotation.x = -controls.pitch * 0.5;
      rudder.rotation.y = controls.yaw * 0.5;
      beacon.material.emissiveIntensity = (t % 1.1) < 0.14 ? 5 : 0.25;
      cockpit.yoke.rotation.z = -controls.roll * 0.85;
      cockpit.yoke.position.z = -1.28 - controls.pitch * 0.13;
      cockpit.lever.rotation.x = -0.55 + controls.throttle * 1.05;
    },
    setCockpitMode(on) {
      exterior.visible = !on;
      cockpit.group.visible = on;
      blurDisc.visible = !on; // from inside, the prop is nearly invisible
    },
    updatePanel(state) {
      drawPanel(cockpit.panelCanvas, state);
      cockpit.panelTex.needsUpdate = true;
    },
  };
}
