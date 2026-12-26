import * as THREE from 'three';
import { WORLD_SIZE } from './terrain.js';

// Ocean surface. Depth and shoreline distance come from the terrain's data
// texture, so the shallow color, the foam that laps the beach and the caustics
// all line up with the real coastline.

const vert = /* glsl */`
  uniform float uTime;
  varying vec3 vWorld;
  varying float vWave;
  #include <fog_pars_vertex>
  void main() {
    vec3 p = position;
    vec4 wp = modelMatrix * vec4(p, 1.0);
    float w = sin(wp.x * 0.18 + uTime * 0.9) * 0.05 + sin(wp.z * 0.23 - uTime * 0.7) * 0.05;
    wp.y += w;
    vWave = w;
    vWorld = wp.xyz;
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const frag = /* glsl */`
  uniform float uTime;
  uniform sampler2D uData;
  uniform float uWorldSize;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uShallow;
  uniform vec3 uMid;
  uniform vec3 uDeep;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyZenith;
  uniform float uLevel;
  varying vec3 vWorld;
  varying float vWave;
  #include <fog_pars_fragment>

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
    return s;
  }
  // Height of the small ripples, used to derive a normal.
  float ripple(vec2 p) {
    float t = uTime;
    float h = 0.0;
    h += fbm(p * 0.35 + vec2(t * 0.06, t * 0.03)) * 0.9;
    h += fbm(p * 0.9 - vec2(t * 0.11, -t * 0.07)) * 0.45;
    h += fbm(p * 2.3 + vec2(-t * 0.2, t * 0.17)) * 0.12 * (1.0 - smoothstep(20.0, 60.0, length(cameraPosition.xz - p)));
    return h;
  }
  // Voronoi-ish caustic web.
  float caustic(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    float d1 = 8.0, d2 = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = vec2(hash(i + g), hash(i + g + 31.7));
      o = 0.5 + 0.45 * sin(uTime * 0.9 + 6.2831 * o);
      float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    return 1.0 - smoothstep(0.0, 0.12, d2 - d1);
  }

  void main() {
    vec2 uv = vWorld.xz / uWorldSize + 0.5;
    float inside = smoothstep(0.0, 0.12, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
    vec4 data = texture2D(uData, clamp(uv, 0.0, 1.0));
    float ground = mix(-6.0, data.r, inside);
    float shore = mix(60.0, data.g + uLevel * 7.0, inside);
    float depth = max(0.0, vWorld.y - ground);

    // Normal from ripple height field.
    float e = 0.12;
    vec2 p = vWorld.xz;
    float h0 = ripple(p);
    float hx = ripple(p + vec2(e, 0.0));
    float hz = ripple(p + vec2(0.0, e));
    float camDist = length(cameraPosition - vWorld);
    float strength = mix(0.35, 0.8, smoothstep(0.3, 3.0, depth)) * mix(1.0, 0.15, smoothstep(22.0, 110.0, camDist));
    vec3 n = normalize(vec3(-(hx - h0) / e * strength, 1.0, -(hz - h0) / e * strength));

    vec3 V = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - max(dot(n, V), 0.0), 4.0);
    fres = mix(0.03, 1.0, fres);

    // Body color by depth.
    vec3 body = mix(uShallow, uMid, smoothstep(0.0, 1.6, depth));
    body = mix(body, uDeep, smoothstep(1.4, 5.0, depth));
    // Sun light on the body, a little brighter where waves face the sun.
    body *= 0.82 + 0.25 * max(dot(n, uSunDir), 0.0);

    // Caustics dancing on the shallow sand.
    float cz = caustic(p * 0.55 + n.xz * 0.6) * 0.6 + caustic(p * 0.9 - n.xz * 0.4 + 3.3) * 0.4;
    body += vec3(0.9, 1.0, 0.95) * cz * 0.22 * (1.0 - smoothstep(0.1, 1.8, depth)) * inside;

    // Sky reflection.
    vec3 R = reflect(-V, n);
    vec3 sky = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.6, R.y));
    vec3 col = mix(body, sky, fres * 0.75);

    // Sun glints: tight highlight plus sparkle where the highlight is strongest.
    float sd = max(dot(R, uSunDir), 0.0);
    float spec = pow(sd, 380.0) * 2.4 + pow(sd, 60.0) * 0.18;
    float spark = step(0.86, vnoise(p * 6.0 + uTime * 1.3)) * pow(sd, 25.0) * 1.2;
    col += uSunColor * (spec + spark);

    // Shoreline foam: a solid edge right on the sand, then lines rolling in.
    float jitter = fbm(p * 0.45 + uTime * 0.05) * 1.4;
    float edge = 1.0 - smoothstep(0.05, 0.55 + jitter * 0.25, shore);
    edge = max(edge, (1.0 - smoothstep(0.0, 0.16, depth)) * step(0.01, uLevel));
    float phase = shore * 1.9 + jitter * 1.3 - uTime * 0.85;
    float bands = smoothstep(0.82, 0.97, sin(phase) * 0.5 + 0.5);
    bands *= (1.0 - smoothstep(0.4, 3.2, shore)) * step(0.0, shore);
    float breakup = smoothstep(0.35, 0.7, fbm(p * 1.6 - uTime * 0.12));
    float foam = max(edge * (0.6 + 0.4 * breakup), bands * breakup);
    // Sparse whitecaps on open water.
    float caps = smoothstep(0.78, 0.86, fbm(p * 0.18 + uTime * 0.04)) * smoothstep(0.82, 0.95, vnoise(p * 1.5 + uTime * 0.3));
    foam = max(foam, caps * 0.5 * smoothstep(4.0, 10.0, shore));
    col = mix(col, vec3(0.96, 0.98, 1.0), clamp(foam, 0.0, 1.0) * 0.9);

    float alpha = mix(0.55, 0.97, smoothstep(0.0, 1.3, depth));
    alpha = max(alpha, foam);
    alpha *= smoothstep(-0.05, 0.08, depth + 0.06);

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export function createWater(terrain, sunDir, palette) {
  const geo = new THREE.PlaneGeometry(4000, 4000, 400, 400);
  geo.rotateX(-Math.PI / 2);
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uData: { value: terrain.dataTexture },
      uWorldSize: { value: WORLD_SIZE },
      uSunDir: { value: sunDir.clone() },
      uSunColor: { value: new THREE.Color('#fff3d6') },
      uShallow: { value: new THREE.Color('#5fd6c4') },
      uMid: { value: new THREE.Color('#1c9db3') },
      uDeep: { value: new THREE.Color('#0f5f8c') },
      uSkyHorizon: { value: palette.horizon.clone() },
      uSkyZenith: { value: palette.zenith.clone() },
      uLevel: { value: 0 },
    }
  ]);
  uniforms.uData.value = terrain.dataTexture;
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: vert, fragmentShader: frag,
    transparent: true, fog: true, depthWrite: false,
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.KeepStencilOp,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.name = 'water';
  mesh.update = (t) => { uniforms.uTime.value = t; uniforms.uLevel.value = terrain.water; mesh.position.y = terrain.water; };
  return mesh;
}
