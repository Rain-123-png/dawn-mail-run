// sky.js — dawn gradient dome with sun disc and fading stars, drifting
// cloud puffs, warm fog, and the light rig (sun + hemisphere + sea bounce).
// The shadow camera follows the plane so shadows stay crisp where it flies.

import * as THREE from 'three';

// Sun low in the east-southeast, just clear of the horizon.
export const SUN_DIRECTION = new THREE.Vector3(0.82, 0.24, 0.34).normalize();

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_Position.z = gl_Position.w; // pin to the far plane
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uSunDir;
  uniform float uTime;

  float hash(vec3 p) {
    return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
  }

  void main() {
    vec3 dir = normalize(vDir);
    float h = clamp(dir.y, -0.08, 1.0);
    vec3 horizon = vec3(0.99, 0.62, 0.38);   // peach at the waterline
    vec3 mid = vec3(0.62, 0.66, 0.86);       // lavender band
    vec3 zenith = vec3(0.22, 0.38, 0.66);    // deep dawn blue
    vec3 colour = mix(horizon, mid, smoothstep(0.0, 0.22, h));
    colour = mix(colour, zenith, smoothstep(0.18, 0.75, h));

    float sunAmount = max(dot(dir, uSunDir), 0.0);
    colour += vec3(1.0, 0.55, 0.25) * pow(sunAmount, 6.0) * 0.34;  // warm glow
    colour += vec3(1.0, 0.72, 0.42) * pow(sunAmount, 140.0) * 0.55; // halo
    float disc = smoothstep(0.99955, 0.99985, sunAmount);
    colour += vec3(1.0, 0.88, 0.66) * disc * 1.9;                  // the sun itself

    // Stars still fading overhead, gone near the horizon glow.
    vec3 cell = floor(dir * 220.0);
    float star = step(0.9985, hash(cell)) * smoothstep(0.25, 0.8, h);
    star *= 0.55 + 0.45 * sin(uTime * 2.0 + hash(cell + 1.0) * 40.0);
    colour += vec3(0.9, 0.93, 1.0) * star * 0.7;

    gl_FragColor = vec4(colour, 1.0);
  }
`;

function buildClouds() {
  const group = new THREE.Group();
  const puffGeo = new THREE.SphereGeometry(1, 14, 10);
  const puffMat = new THREE.MeshStandardMaterial({
    color: 0xfff6e8, roughness: 1, transparent: true, opacity: 0.94,
    emissive: 0xb57a52, emissiveIntensity: 0.38,
  });
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const clouds = [];
  for (let i = 0; i < 30; i++) {
    const cloud = new THREE.Group();
    const puffs = 9 + (rand() * 6 | 0);
    for (let j = 0; j < puffs; j++) {
      const puff = new THREE.Mesh(puffGeo, puffMat);
      const s = 11 + rand() * 22;
      // Rounder, tightly overlapping puffs with a stacked crown read as
      // dawn cumulus rather than flat-bottomed slabs.
      puff.scale.set(s * (1.05 + rand() * 0.55), s * (0.68 + rand() * 0.2), s);
      puff.position.set(
        (j - puffs / 2) * s * 0.52,
        rand() * 13 - 5 + Math.max(0, 6 - Math.abs(j - puffs / 2) * 2.2),
        rand() * 24 - 12,
      );
      cloud.add(puff);
    }
    cloud.position.set(
      (rand() - 0.5) * 5200,
      300 + rand() * 260,
      (rand() - 0.5) * 5200,
    );
    clouds.push(cloud);
    group.add(cloud);
  }
  group.userData.update = (t, dt) => {
    for (const cloud of clouds) {
      cloud.position.x += dt * 3.2; // slow dawn drift eastward
      if (cloud.position.x > 2800) cloud.position.x = -2800;
    }
  };
  return group;
}

export function buildSky(scene) {
  scene.fog = new THREE.Fog(0xf0bd92, 1000, 4600);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(6000, 32, 18),
    new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      uniforms: {
        uSunDir: { value: SUN_DIRECTION },
        uTime: { value: 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    }),
  );
  dome.renderOrder = -10;
  scene.add(dome);

  const clouds = buildClouds();
  scene.add(clouds);

  const sun = new THREE.DirectionalLight(0xffd9a8, 2.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -280;
  sun.shadow.camera.right = 280;
  sun.shadow.camera.top = 280;
  sun.shadow.camera.bottom = -280;
  sun.shadow.camera.near = 100;
  sun.shadow.camera.far = 2400;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  scene.add(sun.target);

  const hemi = new THREE.HemisphereLight(0xcfe0f7, 0xa8906c, 1.2);
  scene.add(hemi);
  const bounce = new THREE.DirectionalLight(0xffc294, 0.85); // sea bounce fill, lifts the plane's shadow side
  bounce.position.set(-500, 200, -350);
  scene.add(bounce);

  return {
    sun,
    update(t, dt, focus) {
      dome.material.uniforms.uTime.value = t;
      dome.position.copy(focus);
      clouds.userData.update(t, dt);
      // Keep the shadow box centred on the plane, snapped to reduce shimmer.
      const snap = 8;
      const fx = Math.round(focus.x / snap) * snap;
      const fz = Math.round(focus.z / snap) * snap;
      sun.position.set(
        fx + SUN_DIRECTION.x * 1100,
        focus.y + SUN_DIRECTION.y * 1100,
        fz + SUN_DIRECTION.z * 1100,
      );
      sun.target.position.set(fx, focus.y, fz);
    },
  };
}
