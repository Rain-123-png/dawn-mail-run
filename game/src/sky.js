// sky.js — dawn light: gradient sky dome with sun glow, drifting cloud puffs,
// warm fog, and the sun + hemisphere lights the whole scene is lit by.
import * as THREE from '../vendor/three.module.min.js';

// Sun sits low in the east (+x), a little south, so the run out to the
// harbour town flies into the light and the way home is front-lit.
export const SUN_DIRECTION = new THREE.Vector3(0.86, 0.30, 0.34).normalize();

const SKY_VERTEX = `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_Position.z = gl_Position.w; // pin to the far plane
  }
`;

const SKY_FRAGMENT = `
  varying vec3 vDir;
  uniform vec3 sunDir;
  void main() {
    float h = clamp(vDir.y, -0.12, 1.0);
    vec3 zenith  = vec3(0.16, 0.30, 0.55);
    vec3 mid     = vec3(0.55, 0.62, 0.78);
    vec3 horizon = vec3(1.00, 0.72, 0.47);
    vec3 col = mix(horizon, mid, smoothstep(0.0, 0.18, h));
    col = mix(col, zenith, smoothstep(0.14, 0.62, h));
    float sunAmount = max(dot(normalize(vDir), sunDir), 0.0);
    col += vec3(1.0, 0.55, 0.24) * pow(sunAmount, 9.0) * 0.3;   // warm halo
    col += vec3(1.0, 0.72, 0.42) * pow(sunAmount, 140.0) * 0.55;   // inner glow
    col += vec3(1.0, 0.88, 0.70) * smoothstep(0.99955, 0.99985, sunAmount) * 1.9; // disc
    // A few early stars still hanging on near the zenith.
    float star = fract(sin(dot(floor(vDir.xz / max(0.02, 1.0 - vDir.y) * 40.0), vec2(12.9898, 78.233))) * 43758.5453);
    col += vec3(0.9) * step(0.997, star) * smoothstep(0.45, 0.9, h) * 0.5;
    gl_FragColor = vec4(col, 1.0);
  }
`;

function buildSkyDome() {
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(4200, 32, 18),
    new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      uniforms: { sunDir: { value: SUN_DIRECTION } },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    }),
  );
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  return dome;
}

function buildClouds() {
  const group = new THREE.Group();
  const puffGeo = new THREE.SphereGeometry(1, 10, 8);
  const puffMat = new THREE.MeshStandardMaterial({
    color: 0xfff1e0, emissive: 0xffc9a3, emissiveIntensity: 0.26,
    roughness: 1, transparent: true, opacity: 0.88,
  });
  let seed = 4242;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const clouds = [];
  for (let i = 0; i < 34; i++) {
    const cloud = new THREE.Group();
    const puffs = 4 + Math.floor(rand() * 4);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(puffGeo, puffMat);
      const s = 26 + rand() * 46;
      puff.scale.set(s * 1.5, s * 0.58, s);
      puff.position.set((p - puffs / 2) * s * 0.95 + (rand() - 0.5) * 20, (rand() - 0.5) * 9, (rand() - 0.5) * 34);
      cloud.add(puff);
    }
    const angle = rand() * Math.PI * 2;
    const dist = 500 + rand() * 2100;
    cloud.position.set(Math.cos(angle) * dist, 390 + rand() * 300, Math.sin(angle) * dist - 500);
    cloud.userData.drift = 1.2 + rand() * 1.6;
    clouds.push(cloud);
    group.add(cloud);
  }
  group.userData.update = (t, dt) => {
    for (const cloud of clouds) {
      cloud.position.x += cloud.userData.drift * dt;
      if (cloud.position.x > 2900) cloud.position.x = -2900;
    }
  };
  return group;
}

// Sets scene fog/background and adds dome, clouds and lights.
// Returns { sun, update } — main moves the sun target to follow the plane
// so the shadow camera stays tight around the action.
export function buildSky(scene) {
  scene.fog = new THREE.Fog(0xf2c49b, 900, 4300);
  const dome = buildSkyDome();
  scene.add(dome);
  const clouds = buildClouds();
  scene.add(clouds);

  const sun = new THREE.DirectionalLight(0xffd9ae, 2.9);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(900);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -260;
  sun.shadow.camera.right = 260;
  sun.shadow.camera.top = 260;
  sun.shadow.camera.bottom = -260;
  sun.shadow.camera.near = 100;
  sun.shadow.camera.far = 2200;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  scene.add(sun.target);

  const hemi = new THREE.HemisphereLight(0xbfd4f2, 0x9a8668, 1.02);
  scene.add(hemi);
  const bounce = new THREE.DirectionalLight(0xffb98a, 0.35); // sea bounce fill
  bounce.position.set(-400, 180, -300);
  scene.add(bounce);

  return {
    sun,
    update(t, dt, focus) {
      clouds.userData.update(t, dt);
      dome.position.copy(focus);
      sun.position.copy(focus).addScaledVector(SUN_DIRECTION, 900);
      sun.target.position.copy(focus);
    },
  };
}
