// terrain.js — the dawn archipelago: islands, sea, harbour town, lighthouse,
// runways, hangar and the mail-drop raft. Everything is primitives and
// canvas textures; no asset files.
//
// The same analytic groundHeight() that displaces the terrain mesh answers
// the flight model's ground queries, so what you see is what you land on.

import * as THREE from 'three';

// Deterministic RNG so the archipelago is the same every visit.
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261219);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const RUNWAYS = [
  { name: 'Kestrel Field', x: 0, z: 0, heading: Math.PI / 2, length: 260, width: 22, elev: 15 },
  { name: 'Gull Rock', x: -980, z: -1180, heading: 0, length: 210, width: 20, elev: 21 },
];
export const HARBOUR = { x: 560, z: -470 };
export const LIGHTHOUSE = { x: 478, z: -392 };
export const DROP_RAFT = { x: 392, z: -330 };

// Island bumps: centre, radius, peak height. The first three carry the
// airfields and harbour; the rest are scenery to thread between.
const ISLANDS = [
  { x: 0, z: 60, r: 470, h: 17 },
  { x: -980, z: -1180, r: 360, h: 24 },
  { x: 560, z: -470, r: 320, h: 15 },
  { x: -420, z: -520, r: 300, h: 20 },
  { x: 240, z: -900, r: 340, h: 26 },
  { x: -1500, z: -500, r: 380, h: 30 },
  { x: 1050, z: -150, r: 300, h: 18 },
  { x: -650, z: 420, r: 320, h: 16 },
  { x: 700, z: 380, r: 360, h: 14 },
  { x: -180, z: -1650, r: 420, h: 34 },
  { x: 1250, z: -1050, r: 340, h: 22 },
];

function islandHeight(x, z) {
  let h = -6; // seabed
  for (const isle of ISLANDS) {
    const d = Math.hypot(x - isle.x, z - isle.z) / isle.r;
    if (d >= 1.25) continue;
    // Cosine dome with a flattened top, plus a sandy shelf near sea level.
    const dome = Math.cos(clamp(d, 0, 1) * Math.PI * 0.5) ** 1.6;
    h = Math.max(h, -6 + (isle.h + 6) * dome);
  }
  // Gentle rolling detail so fields are not billiard tables.
  if (h > 1) h += Math.sin(x * 0.021) * Math.cos(z * 0.017) * 1.1;
  return h;
}

// Distance along/across a runway's axis, for flattening and surface checks.
function runwayFrame(rw, x, z) {
  const dx = x - rw.x;
  const dz = z - rw.z;
  const along = dx * Math.sin(rw.heading) - dz * Math.cos(rw.heading);
  const across = dx * Math.cos(rw.heading) + dz * Math.sin(rw.heading);
  return { along, across };
}

export function groundHeight(x, z) {
  let h = islandHeight(x, z);
  for (const rw of RUNWAYS) {
    const { along, across } = runwayFrame(rw, x, z);
    const flat = smooth(rw.length / 2 + 90, rw.length / 2 + 18, Math.abs(along)) *
      smooth(rw.width * 3.2, rw.width * 1.1, Math.abs(across));
    h = h * (1 - flat) + rw.elev * flat;
  }
  // Harbour town sits on a levelled terrace.
  const townD = Math.hypot(x - HARBOUR.x, z - HARBOUR.z);
  const townFlat = smooth(190, 110, townD);
  h = h * (1 - townFlat) + 8.5 * townFlat;
  return h;
}

export function surfaceAt(x, z) {
  for (const rw of RUNWAYS) {
    const { along, across } = runwayFrame(rw, x, z);
    if (Math.abs(along) <= rw.length / 2 && Math.abs(across) <= rw.width / 2) {
      return 'runway';
    }
  }
  return groundHeight(x, z) <= 0.4 ? 'water' : 'grass';
}

export function runwayAt(x, z) {
  for (const rw of RUNWAYS) {
    const { along, across } = runwayFrame(rw, x, z);
    if (Math.abs(along) <= rw.length / 2 + 14 && Math.abs(across) <= rw.width / 2 + 10) {
      return rw;
    }
  }
  return null;
}

// ---------------------------------------------------------------- building

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const std = (color, opts = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, ...opts });

function buildTerrainMesh() {
  const size = 4200;
  const seg = 230;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const sand = new THREE.Color(0xe6cf9e);
  const grassLow = new THREE.Color(0x6fae57);
  const grassHigh = new THREE.Color(0x4d8a4a);
  const rock = new THREE.Color(0x8a7a68);
  const seabed = new THREE.Color(0x2e6f74);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = groundHeight(x, z);
    pos.setY(i, h);
    if (h < 0.4) tmp.copy(seabed).lerp(sand, smooth(-3, 0.4, h));
    else if (h < 2.2) tmp.copy(sand).lerp(grassLow, smooth(1.2, 2.6, h));
    else if (h < 15) tmp.copy(grassLow).lerp(grassHigh, smooth(4, 15, h));
    else tmp.copy(grassHigh).lerp(rock, smooth(16, 30, h));
    // Slight per-vertex variation keeps the low-poly facets lively.
    const v = 0.94 + rand() * 0.12;
    colors[i * 3] = tmp.r * v;
    colors[i * 3 + 1] = tmp.g * v;
    colors[i * 3 + 2] = tmp.b * v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    vertexColors: true, flatShading: true, roughness: 1,
  }));
  mesh.receiveShadow = true;
  return mesh;
}

function buildSea() {
  const group = new THREE.Group();
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(9000, 9000),
    std(0x1d6f8e, { roughness: 0.32, metalness: 0.1 }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = 0;
  sea.receiveShadow = true;
  group.add(sea);
  // Sparkle layer: a drifting sheet of bright flecks catching the dawn.
  const sparkleTex = canvasTexture(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(255,${205 + rand() * 40 | 0},150,${0.25 + rand() * 0.6})`;
      g.fillRect(rand() * 256, rand() * 256, 2 + rand() * 5, 1.2);
    }
  });
  sparkleTex.wrapS = sparkleTex.wrapT = THREE.RepeatWrapping;
  sparkleTex.repeat.set(90, 90);
  const sparkle = new THREE.Mesh(
    new THREE.PlaneGeometry(9000, 9000),
    new THREE.MeshBasicMaterial({
      map: sparkleTex, transparent: true, opacity: 0.5, depthWrite: false,
    }),
  );
  sparkle.rotation.x = -Math.PI / 2;
  sparkle.position.y = 0.12;
  group.add(sparkle);
  group.userData.update = (t) => {
    sparkleTex.offset.set(t * 0.004, t * 0.0016);
  };
  return group;
}

function buildForest() {
  const COUNT = 1150;
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 2.2, 5);
  const canopyGeo = new THREE.ConeGeometry(2.1, 6.4, 7);
  const trunks = new THREE.InstancedMesh(trunkGeo, std(0x6b4a2f), COUNT);
  const canopies = new THREE.InstancedMesh(
    canopyGeo, std(0x2f6b3c, { flatShading: true }), COUNT);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  let placed = 0;
  let guard = 0;
  while (placed < COUNT && guard++ < COUNT * 30) {
    const isle = ISLANDS[(rand() * ISLANDS.length) | 0];
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * isle.r * 0.92;
    const x = isle.x + Math.cos(a) * r;
    const z = isle.z + Math.sin(a) * r;
    const h = groundHeight(x, z);
    if (h < 3 || h > 24) continue;
    if (runwayAt(x, z)) continue;
    if (Math.hypot(x - HARBOUR.x, z - HARBOUR.z) < 150) continue;
    const s = 0.75 + rand() * 0.9;
    q.setFromAxisAngle(up, rand() * Math.PI * 2);
    m.compose(new THREE.Vector3(x, h + 1.1 * s, z), q,
      new THREE.Vector3(s, s, s));
    trunks.setMatrixAt(placed, m);
    m.compose(new THREE.Vector3(x, h + (2.2 + 3.2) * s, z), q,
      new THREE.Vector3(s, s * (0.9 + rand() * 0.4), s));
    canopies.setMatrixAt(placed, m);
    placed++;
  }
  trunks.count = canopies.count = placed;
  canopies.castShadow = true;
  const group = new THREE.Group();
  group.add(trunks, canopies);
  return group;
}

function houseTextures() {
  // One shared facade texture: cream walls, warm lit windows, a door.
  return canvasTexture(128, 128, (g) => {
    g.fillStyle = '#f3e5c8';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#e2cfa8';
    g.fillRect(0, 104, 128, 24);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        const lit = rand() > 0.35;
        g.fillStyle = lit ? '#ffd98a' : '#5a6a72';
        g.fillRect(14 + col * 40, 16 + row * 42, 22, 28);
        g.strokeStyle = '#8a6f4d';
        g.strokeRect(14 + col * 40, 16 + row * 42, 22, 28);
        g.beginPath();
        g.moveTo(25 + col * 40, 16 + row * 42);
        g.lineTo(25 + col * 40, 44 + row * 42);
        g.stroke();
      }
    }
    g.fillStyle = '#7a4a2e';
    g.fillRect(52, 92, 24, 36);
  });
}

function buildTown() {
  const group = new THREE.Group();
  const facade = houseTextures();
  const wallMats = [0xffffff, 0xf6e3c2, 0xeed9c0, 0xf2e8d8].map((tint) =>
    new THREE.MeshStandardMaterial({ map: facade, color: tint, roughness: 0.95 }));
  const roofMats = [std(0xb5533c, { flatShading: true }),
    std(0x9c4a34, { flatShading: true }), std(0x7d6a58, { flatShading: true })];
  const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
  const roofGeo = new THREE.ConeGeometry(0.78, 0.55, 4);
  for (let i = 0; i < 52; i++) {
    const a = rand() * Math.PI * 2;
    const r = 24 + Math.sqrt(rand()) * 128;
    const x = HARBOUR.x + Math.cos(a) * r;
    const z = HARBOUR.z + Math.sin(a) * r * 0.82;
    const h = groundHeight(x, z);
    if (h < 2) continue;
    const w = 9 + rand() * 9;
    const d = 8 + rand() * 8;
    const height = 6 + rand() * 8;
    const house = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, wallMats[(rand() * wallMats.length) | 0]);
    body.scale.set(w, height, d);
    body.position.y = height / 2;
    body.castShadow = body.receiveShadow = true;
    const roof = new THREE.Mesh(roofGeo, roofMats[(rand() * roofMats.length) | 0]);
    roof.scale.set(w, height * 0.75, d);
    roof.position.y = height + height * 0.2;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    house.add(body, roof);
    house.position.set(x, h - 0.3, z);
    house.rotation.y = rand() * Math.PI;
    group.add(house);
  }
  // Pier reaching into the bay, with lamps still lit against the dawn.
  const pier = new THREE.Group();
  const deck = new THREE.Mesh(new THREE.BoxGeometry(90, 1.2, 9), std(0x8a6a4a));
  deck.position.set(0, 2.2, 0);
  deck.castShadow = deck.receiveShadow = true;
  pier.add(deck);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffd98a });
  for (let i = 0; i < 6; i++) {
    const px = -40 + i * 16;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 4.6, 6), std(0x4a4a4a));
    post.position.set(px, 4.4, 3.6);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), lampMat);
    bulb.position.set(px, 6.9, 3.6);
    pier.add(post, bulb);
  }
  for (let i = 0; i < 8; i++) {
    const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 5, 6), std(0x6b4a2f));
    pile.position.set(-42 + i * 12, 0.4, i % 2 ? 3.8 : -3.8);
    pier.add(pile);
  }
  pier.position.set(HARBOUR.x - 150, 0, HARBOUR.z + 92);
  pier.rotation.y = 0.62;
  group.add(pier);
  return group;
}

function buildLighthouse() {
  const group = new THREE.Group();
  const stripes = canvasTexture(64, 256, (g) => {
    for (let i = 0; i < 6; i++) {
      g.fillStyle = i % 2 ? '#c8433a' : '#f6efe2';
      g.fillRect(0, i * 43, 64, 43);
    }
  });
  const tower = new THREE.Mesh(
    new THREE.CylinderGeometry(3.4, 5.2, 30, 14),
    new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.85 }));
  tower.position.y = 15;
  tower.castShadow = true;
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 1, 14), std(0x3c4650));
  gallery.position.y = 30.5;
  const lampRoom = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 2.6, 4, 10),
    new THREE.MeshBasicMaterial({ color: 0xffe6a8 }));
  lampRoom.position.y = 33;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(3.6, 3.4, 12), std(0x3c4650, { flatShading: true }));
  cap.position.y = 36.6;
  group.add(tower, gallery, lampRoom, cap);
  // Two rotating beams, translucent cones sweeping the bay.
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffe9b0, transparent: true, opacity: 0.085,
    depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const beams = new THREE.Group();
  for (const dir of [1, -1]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(11, 230, 18, 1, true), beamMat);
    cone.rotation.z = dir * Math.PI / 2;
    cone.position.x = dir * 120;
    beams.add(cone);
  }
  beams.position.y = 33;
  beams.rotation.z = 0.045;
  group.add(beams);
  const baseY = Math.max(2, groundHeight(LIGHTHOUSE.x, LIGHTHOUSE.z));
  group.position.set(LIGHTHOUSE.x, baseY - 1, LIGHTHOUSE.z);
  group.userData.update = (t) => { beams.rotation.y = t * 0.45; };
  return group;
}

function buildBoats() {
  const group = new THREE.Group();
  const hullMat = std(0x8a4a34);
  const sailMat = std(0xf6efe2, { side: THREE.DoubleSide });
  const spots = [
    [300, -180], [660, -300], [180, -560], [-240, -300],
    [820, -640], [-560, -820], [90, 320], [-1080, -900],
  ];
  const boats = [];
  for (const [x, z] of spots) {
    const boat = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 0.7, 9, 6), hullMat);
    hull.rotation.z = Math.PI / 2;
    hull.scale.set(1, 1, 0.55);
    hull.position.y = 0.7;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 9, 5), std(0x6b4a2f));
    mast.position.y = 5;
    const sailShape = new THREE.Shape();
    sailShape.moveTo(0, 0); sailShape.lineTo(0, 8); sailShape.lineTo(4.6, 0.6);
    sailShape.closePath();
    const sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape), sailMat);
    sail.position.set(0.2, 1.2, 0);
    boat.add(hull, mast, sail);
    boat.position.set(x, 0, z);
    boat.rotation.y = rand() * Math.PI * 2;
    boats.push(boat);
    group.add(boat);
  }
  group.userData.update = (t) => {
    boats.forEach((b, i) => {
      b.position.y = Math.sin(t * 0.9 + i * 1.7) * 0.28;
      b.rotation.z = Math.sin(t * 0.7 + i) * 0.05;
    });
  };
  return group;
}

function runwayTexture(name) {
  return canvasTexture(256, 1024, (g, w, h) => {
    g.fillStyle = '#3d434a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 500; i++) g.fillRect(rand() * w, rand() * h, 3, 3);
    g.fillStyle = '#e8e4d8';
    g.fillRect(10, 0, 7, h);
    g.fillRect(w - 17, 0, 7, h);
    // Threshold piano keys at both ends.
    for (const y0 of [26, h - 96]) {
      for (let i = 0; i < 6; i++) g.fillRect(34 + i * 32, y0, 17, 70);
    }
    // Centreline dashes.
    for (let y = 150; y < h - 150; y += 92) g.fillRect(w / 2 - 5, y, 10, 52);
    g.save();
    g.translate(w / 2, h / 2);
    g.rotate(Math.PI / 2);
    g.fillStyle = 'rgba(255,217,138,0.85)';
    g.font = 'bold 44px sans-serif';
    g.textAlign = 'center';
    g.fillText(name.toUpperCase(), 0, 14);
    g.restore();
  });
}

function buildRunway(rw) {
  const group = new THREE.Group();
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(rw.width, rw.length),
    new THREE.MeshStandardMaterial({ map: runwayTexture(rw.name), roughness: 0.95 }));
  strip.rotation.x = -Math.PI / 2;
  strip.position.y = 0.06;
  strip.receiveShadow = true;
  group.add(strip);
  // Edge lights: warm dots guiding the dawn arrival.
  const lightGeo = new THREE.SphereGeometry(0.42, 8, 6);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffd98a });
  const count = Math.floor(rw.length / 26) * 2 + 2;
  const lights = new THREE.InstancedMesh(lightGeo, lightMat, count);
  const m = new THREE.Matrix4();
  let i = 0;
  for (let d = -rw.length / 2; d <= rw.length / 2; d += 26) {
    for (const side of [-1, 1]) {
      m.setPosition(side * (rw.width / 2 + 1.6), 0.5, d);
      lights.setMatrixAt(i++, m);
    }
  }
  lights.count = i;
  group.add(lights);
  // Windsock, orange cone streaming in the morning breeze.
  const sock = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 7, 6), std(0xd8d8d8));
  pole.position.y = 3.5;
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.85, 4.2, 10, 1, true),
    std(0xe8732a, { side: THREE.DoubleSide }));
  cone.rotation.z = Math.PI / 2 - 0.18;
  cone.position.set(2.1, 6.7, 0);
  sock.add(pole, cone);
  sock.position.set(rw.width / 2 + 14, 0, -rw.length / 2 + 30);
  group.add(sock);
  group.position.set(rw.x, rw.elev, rw.z);
  // Local +z runs along the strip toward decreasing heading; rotate so the
  // strip's long axis matches the runway heading (0 = north = -z).
  group.rotation.y = -rw.heading;
  group.userData.update = (t) => {
    cone.rotation.y = Math.sin(t * 0.8) * 0.24;
    cone.rotation.z = Math.PI / 2 - 0.18 + Math.sin(t * 2.3) * 0.05;
  };
  return group;
}

function buildHangar() {
  const group = new THREE.Group();
  const walls = new THREE.Mesh(new THREE.BoxGeometry(30, 9, 22), std(0x7d8a8f));
  walls.position.y = 4.5;
  walls.castShadow = walls.receiveShadow = true;
  const roof = new THREE.Mesh(
    new THREE.CylinderGeometry(11.4, 11.4, 30, 18, 1, false, 0, Math.PI),
    std(0x5d6a70, { side: THREE.DoubleSide }));
  roof.rotation.z = Math.PI / 2;
  roof.rotation.y = Math.PI / 2;
  roof.position.y = 9;
  roof.castShadow = true;
  const door = new THREE.Mesh(new THREE.PlaneGeometry(20, 8),
    std(0x46525a));
  door.position.set(0, 4, 11.06);
  group.add(walls, roof, door);
  // Fuel drums and mail crates waiting for the morning run.
  const drumMats = [std(0xc8433a), std(0x2a7d8f), std(0xe8a13a)];
  for (let i = 0; i < 7; i++) {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.8, 12),
      drumMats[i % 3]);
    drum.position.set(18 + (i % 4) * 1.7, 0.9, 6 + Math.floor(i / 4) * 1.7);
    drum.castShadow = true;
    group.add(drum);
  }
  for (let i = 0; i < 5; i++) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), std(0xb08a58));
    crate.position.set(-18 + (i % 3) * 1.8, 0.75 + Math.floor(i / 3) * 1.55, 7);
    crate.rotation.y = rand() * 0.6;
    crate.castShadow = true;
    group.add(crate);
  }
  const rw = RUNWAYS[0];
  group.position.set(rw.x - 40, rw.elev, rw.z + 52);
  group.rotation.y = 0.12;
  return group;
}

function buildRaft() {
  const group = new THREE.Group();
  const deckTex = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#8a6a4a';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    for (let i = 0; i <= 8; i++) {
      g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, 256); g.stroke();
    }
    const rings = [[104, '#c8433a'], [78, '#f6efe2'], [52, '#c8433a'], [28, '#ffd98a']];
    for (const [r, colour] of rings) {
      g.fillStyle = colour;
      g.beginPath(); g.arc(128, 128, r, 0, Math.PI * 2); g.fill();
    }
  });
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(26, 1.4, 26),
    [std(0x8a6a4a), std(0x8a6a4a),
     new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.9 }),
     std(0x6b4a2f), std(0x8a6a4a), std(0x8a6a4a)]);
  deck.position.y = 1.1;
  deck.castShadow = deck.receiveShadow = true;
  group.add(deck);
  for (const [x, z] of [[-11, -11], [11, -11], [-11, 11], [11, 11], [0, -12], [0, 12]]) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.6, 10), std(0x2a7d8f));
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(x, 0.5, z);
    group.add(barrel);
  }
  // Corner flags and a burning flare so the target reads from altitude.
  const flagMat = std(0xe8732a, { side: THREE.DoubleSide });
  for (const [x, z] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5, 5), std(0xd8d8d8));
    pole.position.set(x, 4.2, z);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.1), flagMat);
    flag.position.set(x + 1.2, 6.2, z);
    group.add(pole, flag);
  }
  const flare = new THREE.Mesh(
    new THREE.SphereGeometry(0.8, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xff9a3a }));
  flare.position.set(0, 2.6, 0);
  const flareLight = new THREE.PointLight(0xff8a3a, 900, 160, 1.9);
  flareLight.position.set(0, 5, 0);
  group.add(flare, flareLight);
  group.position.set(DROP_RAFT.x, 0, DROP_RAFT.z);
  group.userData.update = (t) => {
    group.position.y = Math.sin(t * 0.8) * 0.22;
    group.rotation.z = Math.sin(t * 0.6) * 0.012;
    group.rotation.x = Math.cos(t * 0.5) * 0.012;
    flare.scale.setScalar(1 + Math.sin(t * 13) * 0.25);
    flareLight.intensity = 820 + Math.sin(t * 11) * 180;
  };
  return group;
}

export function buildWorld(scene) {
  const updaters = [];
  const add = (obj) => {
    scene.add(obj);
    if (obj.userData.update) updaters.push(obj.userData.update);
    return obj;
  };
  add(buildTerrainMesh());
  add(buildSea());
  add(buildForest());
  add(buildTown());
  add(buildLighthouse());
  add(buildBoats());
  for (const rw of RUNWAYS) add(buildRunway(rw));
  add(buildHangar());
  add(buildRaft());
  return {
    update(t) { for (const u of updaters) u(t); },
  };
}
