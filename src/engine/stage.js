import * as THREE from 'three';
import { Terrain } from '../world/terrain.js';
import { createWater } from '../world/water.js';
import { createSky, createClouds, createDistantIslands, PALETTE } from '../world/sky.js';
import { createFoliage } from '../world/foliage.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export class Stage {
  constructor(canvas, { quality = 'high', preserve = false } = {}) {
    this.quality = quality;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: preserve, stencil: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.25));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(PALETTE.horizon.clone(), 70, 420);
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.5, 2000);
    this.camera.position.set(0, 24, 34);
    this.camera.lookAt(0, 0, 0);

    // Late morning sun from the upper right, behind the camera's shoulder.
    this.sunDir = new THREE.Vector3(0.55, 0.72, 0.42).normalize();

    const hemi = new THREE.HemisphereLight('#cfe7ff', '#5d7a3a', 1.05);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff0d8', 2.6);
    sun.position.copy(this.sunDir).multiplyScalar(60);
    sun.castShadow = true;
    const sm = quality === 'high' ? 4096 : quality === 'medium' ? 2048 : 1536;
    sun.shadow.mapSize.set(sm, sm);
    const sc = sun.shadow.camera;
    sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 10; sc.far = 130;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 3;
    scene.add(sun);
    scene.add(sun.target);
    this.sun = sun;

    this.terrain = new Terrain();
    scene.add(this.terrain.mesh);
    this.water = createWater(this.terrain, this.sunDir, PALETTE);
    scene.add(this.water);
    this.sky = createSky(this.sunDir);
    scene.add(this.sky);
    this.clouds = createClouds(this.sunDir);
    scene.add(this.clouds);
    scene.add(createDistantIslands());
    const fol = createFoliage(this.terrain, quality);
    this.foliage = fol.group;
    this.colliders = fol.colliders;
    scene.add(this.foliage);

    this.post = quality !== 'low';
    if (this.post) this.setupPost();
  }

  setupPost() {
    const r = this.renderer;
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), { type: THREE.HalfFloatType, stencilBuffer: true, samples: 4 });
    this.composer = new EffectComposer(r, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // only really bright things bloom: fire, lightning, glowing edges
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.45, 0.5, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    // gentle vignette and warmth, applied after tone mapping
    this.composer.addPass(new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
        void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 d = vUv - 0.5; float v = smoothstep(0.85, 0.25, length(d * vec2(1.0, 0.8)));
          c.rgb *= mix(0.78, 1.0, v); c.rgb = mix(c.rgb, c.rgb * vec3(1.03, 1.0, 0.96), 0.6); gl_FragColor = c; }`,
    }));
  }

  resize(w, h) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      this.composer.setSize(w, h);
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      void size;
    }
  }

  update(t) {
    this.water.update(t);
    this.clouds.update(t);
    this.foliage.update(t);
    this.sky.position.copy(this.camera.position);
  }

  render() { if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera); }
}
