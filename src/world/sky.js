import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, fbm2 } from '../util/noise.js';

export const PALETTE = {
  zenith: new THREE.Color('#2f7fd8'),
  horizon: new THREE.Color('#bfe3f4'),
  haze: new THREE.Color('#d9ecf2'),
  sun: new THREE.Color('#fff1d2'),
};

export function createSky(sunDir) {
  const geo = new THREE.SphereGeometry(900, 48, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: PALETTE.zenith },
      uHorizon: { value: PALETTE.horizon },
      uSunDir: { value: sunDir.clone() },
      uSun: { value: PALETTE.sun },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
      uniform vec3 uZenith, uHorizon, uSunDir, uSun; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 col = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.5, h), 0.55));
        // below horizon: keep haze color so the sea fades into it
        col = mix(col, uHorizon, smoothstep(0.02, -0.08, d.y));
        float s = max(dot(d, uSunDir), 0.0);
        col += uSun * (pow(s, 900.0) * 6.0 + pow(s, 40.0) * 0.25 + pow(s, 6.0) * 0.08);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

// Puffy cumulus built from overlapping spheres. Normals are pushed out from
// each puff's center and the flat bottom is shaded cooler, the way painted
// clouds usually read.
export function createClouds(sunDir) {
  const rnd = mulberry32(42);
  const group = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    fog: false,
    uniforms: {
      uSunDir: { value: sunDir.clone() },
      uLit: { value: new THREE.Color('#ffffff') },
      uShade: { value: new THREE.Color('#a9c3db') },
      uHorizon: { value: PALETTE.horizon },
    },
    vertexShader: `
      varying vec3 vN; varying vec3 vW; varying float vLocalY;
      void main(){ vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vLocalY = position.y;
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform vec3 uSunDir, uLit, uShade, uHorizon; varying vec3 vN; varying vec3 vW; varying float vLocalY;
      void main(){
        float l = dot(normalize(vN), uSunDir) * 0.5 + 0.5;
        l = smoothstep(0.15, 0.95, l);
        float bottom = smoothstep(-0.2, 1.4, vLocalY);
        vec3 col = mix(uShade, uLit, l * (0.55 + 0.45 * bottom));
        vec3 V = normalize(cameraPosition - vW);
        float rim = pow(1.0 - abs(dot(normalize(vN), V)), 3.0);
        col += rim * 0.12;
        // aerial perspective
        float dist = length(vW.xz - cameraPosition.xz);
        col = mix(col, uHorizon, smoothstep(150.0, 520.0, dist) * 0.55);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const makeCloud = (scale) => {
    const parts = [];
    const puffs = 7 + Math.floor(rnd() * 7);
    for (let i = 0; i < puffs; i++) {
      const r = (0.7 + rnd() * 0.9) * (1 - Math.abs(i / puffs - 0.5) * 0.9);
      const g = new THREE.IcosahedronGeometry(r, 3);
      const x = (i / puffs - 0.5) * 5.2 + (rnd() - 0.5) * 0.8;
      const y = r * 0.45 + rnd() * 0.4;
      const z = (rnd() - 0.5) * 1.6;
      g.translate(x, y, z);
      parts.push(g);
    }
    const merged = mergeGeometries(parts);
    // flatten the base
    const p = merged.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.05) p.setY(i, 0.05 + (p.getY(i) - 0.05) * 0.15);
    merged.computeVertexNormals();
    const m = new THREE.Mesh(merged, mat);
    m.scale.setScalar(scale);
    return m;
  };
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 230 + rnd() * 260;
    const c = makeCloud(5 + rnd() * 7);
    c.position.set(Math.cos(a) * d, 28 + rnd() * 50, Math.sin(a) * d);
    c.lookAt(0, c.position.y, 0);
    c.rotateY(Math.PI / 2 + (rnd() - 0.5) * 0.6);
    group.add(c);
  }
  group.update = (t) => { group.rotation.y = t * 0.0025; };
  return group;
}

// Far away islands give the horizon some depth. They are fogged hard so they
// sit back in the haze instead of competing with the arena.
export function createDistantIslands() {
  const rnd = mulberry32(7);
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#4f7f5a', roughness: 1, flatShading: false });
  const spots = [
    [-0.5, 260, 60, 22], [0.35, 300, 90, 30], [2.4, 240, 50, 16], [3.3, 340, 120, 40], [4.6, 280, 70, 20],
  ];
  for (const [ang, dist, w, hgt] of spots) {
    const geo = new THREE.CircleGeometry(1, 64, 0, Math.PI * 2);
    // build a dome by lifting a disc
    const g = new THREE.PlaneGeometry(2, 2, 64, 64);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const seed = rnd() * 100;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const r = Math.hypot(x, z * 1.8);
      const n = fbm2(x * 2 + seed, z * 2 - seed, 4);
      let h = Math.max(0, 1 - r * r) ;
      h = Math.pow(h, 1.4) * (0.75 + n * 0.5) + Math.max(0, 1 - r) * n * 0.2;
      p.setY(i, h > 0 ? h : -0.2);
    }
    g.computeVertexNormals();
    geo.dispose();
    const m = new THREE.Mesh(g, mat);
    m.scale.set(w, hgt, w * 0.6);
    m.position.set(Math.cos(ang) * dist, -1.5, Math.sin(ang) * dist);
    m.rotation.y = rnd() * Math.PI;
    group.add(m);
  }
  return group;
}
