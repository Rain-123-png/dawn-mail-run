// terrain.js — the archipelago: island heightfield, sea, trees, harbour town,
// lighthouse, boats and the two grass-strip runways. Also owns groundHeight(),
// the one height function the flight model and every prop placement share.
import * as THREE from '../vendor/three.module.min.js';

export const WATER_LEVEL = 0;

// Islands as soft gaussian hills: centre, radius, summit height (metres).
const ISLANDS = [
  { x: -60, z: 60, r: 470, h: 44 },     // home island, Kestrel Field
  { x: 820, z: -580, r: 400, h: 60 },   // harbour town island
  { x: -980, z: -1180, r: 360, h: 66 }, // Gull Rock, far strip
  { x: 360, z: -240, r: 170, h: 24 },
  { x: -440, z: -640, r: 190, h: 32 },
  { x: 180, z: -980, r: 220, h: 38 },
  { x: 1120, z: -140, r: 200, h: 30 },
  { x: -320, z: 700, r: 280, h: 36 },
  { x: 700, z: 540, r: 240, h: 28 },
  { x: -1220, z: -260, r: 220, h: 42 },
  { x: 60, z: -1620, r: 300, h: 48 },
];

// Runways: centre, heading (radians, direction of travel for the named end),
// length, width, elevation. Terrain is ironed flat around each one.
export const RUNWAYS = [
  { name: 'Kestrel Field', x: 0, z: 0, heading: Math.PI / 2, length: 260, width: 22, elev: 15 },
  { name: 'Gull Rock', x: -980, z: -1180, heading: 0, length: 210, width: 20, elev: 21 },
];

export const HARBOUR = { x: 560, z: -470 };        // town waterfront
export const LIGHTHOUSE = { x: 478, z: -392 };
export const DROP_RAFT = { x: 392, z: -330 };      // mail-drop target, on the water

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Cheap deterministic ridge noise so hills are not perfect cones.
function ridgeNoise(x, z) {
  return (
    Math.sin(x * 0.011 + z * 0.007) * 0.45 +
    Math.sin(x * 0.023 - z * 0.017 + 1.7) * 0.3 +
    Math.sin((x + z) * 0.041 + 4.2) * 0.16 +
    Math.sin(x * 0.09 - z * 0.06) * 0.09
  );
}

function islandHeight(x, z) {
  let h = -7; // seabed
  for (const isle of ISLANDS) {
    const dx = x - isle.x, dz = z - isle.z;
    const d = Math.sqrt(dx * dx + dz * dz) / isle.r;
    if (d >= 1.25) continue;
    const fall = Math.pow(Math.max(0, Math.cos(Math.min(d, 1) * Math.PI) * 0.5 + 0.5), 1.35);
    const bump = isle.h * fall * (1 + ridgeNoise(x, z) * 0.34 * fall);
    h = Math.max(h, bump - 4 * smoothstep(0.82, 1.25, d));
  }
  return h;
}

// Distance along (u) and across (v) a runway, in its own frame.
export function runwayFrame(runway, x, z) {
  const dx = x - runway.x, dz = z - runway.z;
  const fx = Math.sin(runway.heading), fz = -Math.cos(runway.heading);
  return { u: dx * fx + dz * fz, v: dx * -fz + dz * fx };
}

export function groundHeight(x, z) {
  let h = islandHeight(x, z);
  for (const runway of RUNWAYS) {
    const { u, v } = runwayFrame(runway, x, z);
    const du = Math.abs(u) - runway.length / 2;
    const dv = Math.abs(v) - runway.width / 2;
    const outside = Math.max(du, dv);
    if (outside < 85) {
      const blend = 1 - smoothstep(6, 85, outside);
      h = h * (1 - blend) + runway.elev * blend;
    }
  }
  return h;
}

export function slopeAt(x, z) {
  const e = 6;
  const dx = groundHeight(x + e, z) - groundHeight(x - e, z);
  const dz = groundHeight(x, z + e) - groundHeight(x, z - e);
  return Math.sqrt(dx * dx + dz * dz) / (2 * e);
}

// --- canvas textures -------------------------------------------------------

function makeCanvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function runwayTexture(label) {
  return makeCanvas(256, 1024, (g, w, h) => {
    g.fillStyle = '#3d4148'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { // asphalt grain
      g.fillStyle = `rgba(${140 + Math.random() * 60},${140 + Math.random() * 60},${150 + Math.random() * 60},0.13)`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    g.fillStyle = '#e8e4d8';
    g.fillRect(10, 0, 5, h); g.fillRect(w - 15, 0, 5, h); // edge lines
    for (let y = 60; y < h - 40; y += 92) g.fillRect(w / 2 - 4, y, 8, 52); // centreline
    for (let i = 0; i < 6; i++) { // threshold piano keys, both ends
      g.fillRect(26 + i * 36, 18, 18, 66);
      g.fillRect(26 + i * 36, h - 84, 18, 66);
    }
    g.font = 'bold 64px sans-serif'; g.textAlign = 'center';
    g.fillText(label, w / 2, 168);
    g.save(); g.translate(w / 2, h - 108); g.rotate(Math.PI);
    g.fillText(label, 0, 0); g.restore();
  });
}

function houseWallTexture() {
  return makeCanvas(128, 128, (g, w, h) => {
    g.fillStyle = '#e9dcc3'; g.fillRect(0, 0, w, h);
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4; col++) {
        const lit = Math.random() < 0.72;
        g.fillStyle = lit ? '#ffbe62' : '#33455e';
        g.fillRect(12 + col * 30, 16 + row * 38, 16, 22);
        g.strokeStyle = 'rgba(90,70,50,0.8)'; g.lineWidth = 2;
        g.strokeRect(12 + col * 30, 16 + row * 38, 16, 22);
        g.beginPath();
        g.moveTo(20 + col * 30, 16 + row * 38); g.lineTo(20 + col * 30, 38 + row * 38);
        g.stroke();
      }
    }
  });
}

function seaSparkleTexture() {
  const tex = makeCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(255,${190 + Math.random() * 50},140,${0.25 + Math.random() * 0.6})`;
      g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 7, 1.4);
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(90, 90);
  return tex;
}

// --- scenery builders ------------------------------------------------------

function buildTerrainMesh() {
  const size = 5400, seg = 230;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const sand = new THREE.Color(0xe6cf9e), grass = new THREE.Color(0x5d8f4e);
  const meadow = new THREE.Color(0x86a856), rock = new THREE.Color(0x7a7268);
  const snow = new THREE.Color(0xf4f1e8), seabed = new THREE.Color(0x9db98a);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = groundHeight(x, z);
    pos.setY(i, h);
    const slope = slopeAt(x, z);
    if (h < 0.6) c.copy(seabed).lerp(sand, smoothstep(-4, 0.6, h));
    else if (h < 3.2) c.copy(sand).lerp(grass, smoothstep(1.6, 3.2, h));
    else c.copy(grass).lerp(meadow, 0.5 + ridgeNoise(x * 1.7, z * 1.7) * 0.5);
    c.lerp(rock, smoothstep(0.55, 1.05, slope));
    c.lerp(snow, smoothstep(47, 60, h) * (1 - smoothstep(0.8, 1.3, slope)));
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.96, metalness: 0,
  }));
  mesh.receiveShadow = true;
  return mesh;
}

function buildSea() {
  const sparkle = seaSparkleTexture();
  const sea = new THREE.Mesh(
    new THREE.CircleGeometry(4600, 64),
    new THREE.MeshPhongMaterial({
      color: 0x1c5d76, emissive: 0x0a2e42, specular: 0xffc98a, shininess: 90,
      transparent: true, opacity: 0.94,
    }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = WATER_LEVEL;
  const glitter = new THREE.Mesh(
    new THREE.CircleGeometry(4600, 64),
    new THREE.MeshBasicMaterial({
      map: sparkle, transparent: true, opacity: 0.09,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  glitter.rotation.x = -Math.PI / 2;
  glitter.position.y = WATER_LEVEL + 0.35;
  const group = new THREE.Group();
  group.add(sea, glitter);
  group.userData.update = (t) => {
    sparkle.offset.set(t * 0.004, t * 0.0016);
    sea.position.y = WATER_LEVEL + Math.sin(t * 0.5) * 0.12;
  };
  return group;
}

// Deterministic scatter so every visit grows the same forest.
function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clearOfRunways(x, z, margin) {
  return RUNWAYS.every((r) => {
    const { u, v } = runwayFrame(r, x, z);
    return Math.abs(u) > r.length / 2 + margin || Math.abs(v) > r.width / 2 + margin;
  });
}

function buildForest() {
  const rand = seededRandom(20261219);
  const spots = [];
  let guard = 0;
  while (spots.length < 1150 && guard++ < 30000) {
    const isle = ISLANDS[Math.floor(rand() * ISLANDS.length)];
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * isle.r * 0.92;
    const x = isle.x + Math.cos(a) * d, z = isle.z + Math.sin(a) * d;
    const h = groundHeight(x, z);
    if (h < 3.4 || h > 34 || slopeAt(x, z) > 0.62) continue;
    if (!clearOfRunways(x, z, 26)) continue;
    if (Math.hypot(x - HARBOUR.x, z - HARBOUR.z) < 120) continue; // town clearing
    spots.push({ x, z, h, s: 0.75 + rand() * 0.9, rot: rand() * Math.PI * 2 });
  }
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 2.6, 5);
  const crownGeo = new THREE.ConeGeometry(2.1, 6.4, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 1 });
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const col = new THREE.Color();
  spots.forEach((p, i) => {
    e.set(0, p.rot, 0); q.setFromEuler(e);
    m.compose(new THREE.Vector3(p.x, p.h + 1.2 * p.s, p.z), q, new THREE.Vector3(p.s, p.s, p.s));
    trunks.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(p.x, p.h + (2.4 + 3.0) * p.s, p.z), q, new THREE.Vector3(p.s, p.s, p.s));
    crowns.setMatrixAt(i, m);
    col.setHSL(0.29 + rand() * 0.05, 0.42, 0.2 + rand() * 0.13);
    crowns.setColorAt(i, col);
  });
  crowns.castShadow = true;
  const group = new THREE.Group();
  group.add(trunks, crowns);
  return group;
}

function buildTown() {
  const rand = seededRandom(777);
  const group = new THREE.Group();
  const wallTex = houseWallTexture();
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex, emissive: 0xffb45e, emissiveMap: wallTex, emissiveIntensity: 0.55, roughness: 0.9,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9c4a38, roughness: 0.95 });
  const wallGeo = new THREE.BoxGeometry(1, 1, 1);
  const roofGeo = new THREE.ConeGeometry(0.78, 0.55, 4);
  const houses = [];
  // Harbour town: two streets climbing from the waterfront.
  for (let i = 0; i < 46; i++) {
    const street = i % 2;
    const t = rand();
    const x = HARBOUR.x + 26 + t * 190 + (rand() - 0.5) * 34;
    const z = HARBOUR.z - 95 + street * 74 + (rand() - 0.5) * 40 + t * 46;
    const h = groundHeight(x, z);
    if (h < 2.6 || slopeAt(x, z) > 0.75) continue;
    houses.push({ x, z, h, w: 9 + rand() * 7, d: 8 + rand() * 6, tall: 6 + rand() * 7, rot: -0.5 + (rand() - 0.5) * 0.7 });
  }
  // A few farmhouses near the home strip and one hut at Gull Rock.
  const extras = [
    { x: -88, z: 66 }, { x: -118, z: 30 }, { x: 96, z: 74 }, { x: 128, z: 44 },
    { x: -1052, z: -1096 }, { x: -918, z: -1278 },
  ];
  for (const p of extras) {
    houses.push({ x: p.x, z: p.z, h: groundHeight(p.x, p.z), w: 11, d: 9, tall: 6.5, rot: rand() * 3 });
  }
  const walls = new THREE.InstancedMesh(wallGeo, wallMat, houses.length);
  const roofs = new THREE.InstancedMesh(roofGeo, roofMat, houses.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  houses.forEach((p, i) => {
    e.set(0, p.rot, 0); q.setFromEuler(e);
    m.compose(new THREE.Vector3(p.x, p.h + p.tall / 2 - 0.4, p.z), q, new THREE.Vector3(p.w, p.tall, p.d));
    walls.setMatrixAt(i, m);
    e.set(0, p.rot + Math.PI / 4, 0); q.setFromEuler(e);
    m.compose(
      new THREE.Vector3(p.x, p.h + p.tall + p.w * 0.2, p.z), q,
      new THREE.Vector3(p.w * 1.02, p.w * 0.72, p.d * 1.02),
    );
    roofs.setMatrixAt(i, m);
  });
  walls.castShadow = roofs.castShadow = true;
  group.add(walls, roofs);

  // Pier reaching into the bay, with lamp posts.
  const pierMat = new THREE.MeshStandardMaterial({ color: 0x7d6248, roughness: 1 });
  const pier = new THREE.Mesh(new THREE.BoxGeometry(120, 1.6, 9), pierMat);
  pier.position.set(HARBOUR.x - 52, 1.6, HARBOUR.z + 6);
  pier.rotation.y = 0.32;
  group.add(pier);
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xffe2ae, emissive: 0xffb45e, emissiveIntensity: 2.4,
  });
  for (let i = 0; i < 5; i++) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), lampMat);
    const along = -46 + i * 24;
    lamp.position.set(
      HARBOUR.x - 52 + Math.cos(-0.32) * along, 6.4,
      HARBOUR.z + 6 + Math.sin(-0.32) * along,
    );
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.6, 5), pierMat);
    post.position.set(lamp.position.x, 3.6, lamp.position.z);
    group.add(lamp, post);
  }
  return group;
}

function buildLighthouse() {
  const group = new THREE.Group();
  const baseY = groundHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
  group.position.set(LIGHTHOUSE.x, baseY, LIGHTHOUSE.z);
  const stripeTex = makeCanvas(64, 256, (g, w, h) => {
    for (let i = 0; i < 6; i++) {
      g.fillStyle = i % 2 ? '#c33f31' : '#f4ead6';
      g.fillRect(0, (h / 6) * i, w, h / 6);
    }
  });
  const tower = new THREE.Mesh(
    new THREE.CylinderGeometry(3.4, 4.6, 30, 14),
    new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.85 }),
  );
  tower.position.y = 15;
  tower.castShadow = true;
  const gallery = new THREE.Mesh(
    new THREE.CylinderGeometry(4.4, 4.4, 1.1, 14),
    new THREE.MeshStandardMaterial({ color: 0x33404f, roughness: 0.8 }),
  );
  gallery.position.y = 30.4;
  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(2.1, 14, 10),
    new THREE.MeshStandardMaterial({ color: 0xfff3cf, emissive: 0xffc978, emissiveIntensity: 3.2 }),
  );
  lamp.position.y = 33;
  const cap = new THREE.Mesh(
    new THREE.ConeGeometry(3.6, 3.4, 14),
    new THREE.MeshStandardMaterial({ color: 0x8c352a, roughness: 0.9 }),
  );
  cap.position.y = 36.4;
  // Twin rotating beams, additive so they read as light in the dawn haze.
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffd9a0, transparent: true, opacity: 0.13,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const beams = new THREE.Group();
  for (const dir of [0, Math.PI]) {
    const beam = new THREE.Mesh(new THREE.ConeGeometry(17, 260, 18, 1, true), beamMat);
    beam.rotation.z = Math.PI / 2;
    beam.position.x = 130;
    const holder = new THREE.Group();
    holder.rotation.y = dir;
    holder.add(beam);
    beams.add(holder);
  }
  beams.position.y = 33;
  beams.rotation.z = -0.045;
  group.add(tower, gallery, lamp, cap, beams);
  group.userData.update = (t) => { beams.rotation.y = t * 0.55; };
  return group;
}

function buildBoat(x, z, rot, hullColor) {
  const boat = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 0.7, 9, 6),
    new THREE.MeshStandardMaterial({ color: hullColor, roughness: 0.85 }),
  );
  hull.rotation.z = Math.PI / 2;
  hull.scale.set(1, 1, 0.62);
  hull.position.y = 0.9;
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.12, 9.5, 5),
    new THREE.MeshStandardMaterial({ color: 0x8a6b4a, roughness: 1 }),
  );
  mast.position.y = 5.6;
  const sailShape = new THREE.BufferGeometry();
  sailShape.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    0.2, 9.8, 0, 0.2, 1.8, 0, -3.6, 2.0, 0,
  ]), 3));
  sailShape.computeVertexNormals();
  const sail = new THREE.Mesh(sailShape, new THREE.MeshStandardMaterial({
    color: 0xf7efdc, side: THREE.DoubleSide, roughness: 0.9,
  }));
  boat.add(hull, mast, sail);
  boat.position.set(x, WATER_LEVEL, z);
  boat.rotation.y = rot;
  boat.userData.phase = Math.random() * 9;
  boat.userData.update = (t) => {
    boat.position.y = WATER_LEVEL + Math.sin(t * 0.9 + boat.userData.phase) * 0.22;
    boat.rotation.z = Math.sin(t * 0.7 + boat.userData.phase) * 0.045;
  };
  return boat;
}

function buildRunway(runway, label) {
  const group = new THREE.Group();
  group.position.set(runway.x, runway.elev + 0.06, runway.z);
  group.rotation.y = -runway.heading + Math.PI;
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(runway.width, runway.length),
    new THREE.MeshStandardMaterial({ map: runwayTexture(label), roughness: 0.94 }),
  );
  strip.rotation.x = -Math.PI / 2;
  strip.receiveShadow = true;
  group.add(strip);
  // Apron pad beside the threshold.
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 40),
    new THREE.MeshStandardMaterial({ color: 0x565b61, roughness: 0.97 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(runway.width / 2 + 15, -0.02, -runway.length / 2 + 26);
  apron.receiveShadow = true;
  group.add(apron);
  // Edge lights: amber globes the whole length, both sides.
  const lightGeo = new THREE.SphereGeometry(0.42, 8, 6);
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0xffd9a0, emissive: 0xffa64d, emissiveIntensity: 2.6,
  });
  const count = Math.floor(runway.length / 22) * 2 + 2;
  const lights = new THREE.InstancedMesh(lightGeo, lightMat, count);
  const m = new THREE.Matrix4();
  let i = 0;
  for (let s = -1; s <= 1; s += 2) {
    for (let u = -runway.length / 2; u <= runway.length / 2; u += 22) {
      m.setPosition(s * (runway.width / 2 + 1.6), 0.5, u);
      lights.setMatrixAt(i++, m);
    }
  }
  lights.count = i;
  group.add(lights);
  // Windsock on a pole near the apron.
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.13, 7, 6),
    new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.7 }),
  );
  pole.position.set(runway.width / 2 + 6, 3.5, -runway.length / 2 + 12);
  const sock = new THREE.Mesh(
    new THREE.ConeGeometry(0.85, 3.6, 10, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf07f2e, side: THREE.DoubleSide, roughness: 0.9 }),
  );
  sock.rotation.z = Math.PI / 2 - 0.22;
  sock.position.set(pole.position.x + 1.8, 6.7, pole.position.z);
  group.add(pole, sock);
  group.userData.update = (t) => {
    sock.rotation.y = Math.sin(t * 0.6) * 0.35;
    sock.rotation.z = Math.PI / 2 - 0.22 + Math.sin(t * 2.1) * 0.07;
  };
  return group;
}

function buildHangar(runway) {
  const group = new THREE.Group();
  const { u, v } = { u: -runway.length / 2 + 30, v: runway.width / 2 + 30 };
  const fx = Math.sin(runway.heading), fz = -Math.cos(runway.heading);
  group.position.set(
    runway.x + fx * u - fz * v, runway.elev, runway.z + fz * u + fx * v,
  );
  group.rotation.y = -runway.heading;
  const walls = new THREE.Mesh(
    new THREE.BoxGeometry(20, 7, 15),
    new THREE.MeshStandardMaterial({ color: 0x7e8b94, roughness: 0.9 }),
  );
  walls.position.y = 3.5;
  walls.castShadow = true;
  const roof = new THREE.Mesh(
    new THREE.CylinderGeometry(8.2, 8.2, 20.6, 14, 1, false, 0, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x9c4a38, roughness: 0.95, side: THREE.DoubleSide }),
  );
  roof.rotation.z = Math.PI / 2;
  roof.rotation.y = Math.PI / 2;
  roof.position.y = 7;
  const door = new THREE.Mesh(
    new THREE.PlaneGeometry(15, 6.4),
    new THREE.MeshStandardMaterial({ color: 0x4c5866, roughness: 0.85 }),
  );
  door.position.set(0, 3.2, -7.56);
  door.rotation.y = Math.PI;
  group.add(walls, roof, door);
  // Fuel drums and mail crates stacked by the door.
  const drumMat = new THREE.MeshStandardMaterial({ color: 0xb8512f, roughness: 0.8 });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0xa9835a, roughness: 1 });
  for (let i = 0; i < 4; i++) {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.7, 10), drumMat);
    drum.position.set(-8.5 + (i % 2) * 1.5, 0.85, -9.4 - Math.floor(i / 2) * 1.5);
    drum.castShadow = true;
    group.add(drum);
  }
  for (let i = 0; i < 3; i++) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 1.5), crateMat);
    crate.position.set(7.6, 0.55 + (i === 2 ? 1.1 : 0), -9.2 + (i % 2) * 1.7);
    crate.rotation.y = i * 0.4;
    crate.castShadow = true;
    group.add(crate);
  }
  return group;
}

// The mail-drop raft: a floating platform with a painted bullseye and a
// smoke flare so the pilot can spot it from altitude.
export function buildDropRaft() {
  const group = new THREE.Group();
  group.position.set(DROP_RAFT.x, WATER_LEVEL, DROP_RAFT.z);
  const deckTex = makeCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#8a6b4a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(60,40,22,0.55)'; g.lineWidth = 3;
    for (let x = 0; x <= w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    const rings = ['#f4ead6', '#c33f31', '#f4ead6', '#c33f31'];
    rings.forEach((col, i) => {
      g.fillStyle = col;
      g.beginPath(); g.arc(w / 2, h / 2, 104 - i * 26, 0, Math.PI * 2); g.fill();
    });
  });
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(17, 1.1, 17),
    new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.95 }),
  );
  deck.position.y = 0.55;
  group.add(deck);
  for (const [x, z] of [[-7.6, -7.6], [7.6, -7.6], [-7.6, 7.6], [7.6, 7.6]]) {
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.05, 2.2, 10),
      new THREE.MeshStandardMaterial({ color: 0xb8512f, roughness: 0.85 }),
    );
    barrel.position.set(x, 0.1, z);
    group.add(barrel);
  }
  const flare = new THREE.Mesh(
    new THREE.SphereGeometry(0.8, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xff8a5e, emissive: 0xff5a26, emissiveIntensity: 3 }),
  );
  flare.position.set(6.8, 2.2, 6.8);
  group.add(flare);
  group.userData.update = (t) => {
    group.position.y = WATER_LEVEL + Math.sin(t * 0.8) * 0.18;
    group.rotation.z = Math.sin(t * 0.6) * 0.012;
    flare.material.emissiveIntensity = 2.4 + Math.sin(t * 7) * 0.9;
  };
  return group;
}

// Assemble the whole world; returns an update(t, dt) for animated props.
export function buildWorld(scene) {
  const animated = [];
  const add = (obj) => {
    scene.add(obj);
    if (obj.userData.update) animated.push(obj.userData.update);
    return obj;
  };
  add(buildTerrainMesh());
  add(buildSea());
  add(buildForest());
  add(buildTown());
  add(buildLighthouse());
  add(buildRunway(RUNWAYS[0], '09'));
  add(buildRunway(RUNWAYS[1], '36'));
  add(buildHangar(RUNWAYS[0]));
  add(buildDropRaft());
  const boats = [
    [470, -300, 0.7, 0x2e6f8e], [520, -540, 2.4, 0xb8512f], [300, -180, 1.2, 0x3f7d5a],
    [-760, -980, 0.4, 0x2e6f8e], [880, -330, 2.9, 0xe0d6bd], [-160, -420, 1.8, 0xb8512f],
  ];
  for (const [x, z, rot, col] of boats) add(buildBoat(x, z, rot, col));
  return {
    update(t, dt) {
      for (const fn of animated) fn(t, dt);
    },
  };
}
