import './style.css';
import * as THREE from 'three';
import { Stage } from './engine/stage.js';
import { Match } from './game/match.js';
import { CHARACTERS } from './game/characters.js';
import { StickRig } from './game/rig.js';
import * as Poses from './game/poses.js';
import { Input } from './game/input.js';
import { Audio } from './audio.js';
import { UI } from './ui/ui.js';
import { AI } from './game/ai.js';

const params = new URLSearchParams(location.search);
const TEST = params.has('test');
const isTouch = matchMedia('(pointer: coarse)').matches || params.has('touch');

const canvas = document.getElementById('game');
const stage = new Stage(canvas, { quality: params.get('q') || (isTouch ? 'low' : 'high'), preserve: TEST });
const audio = new Audio();
const input = new Input();

let match = null;
let mode = 'menu';        // menu | play | paused | end
let paused = false;
let endShownAt = -1;
let menuT = 0;

const ui = new UI(document.getElementById('ui'), {
  audio, input, isTouch,
  onStart: (ci, diff) => startGame(ci, diff),
  onPause: () => setPaused(true),
  onResume: () => setPaused(false),
  onQuit: () => toMenu(),
  onRematch: () => startGame(lastChoice.ci, lastChoice.diff),
});
let lastChoice = { ci: 0, diff: 'easy' };

function resize() {
  stage.resize(window.innerWidth, window.innerHeight);
}
resize();
addEventListener('resize', resize);

// ---------------------------------------------------------------- portraits
function renderPortraits() {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(320, 320, false);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a8a8a', 1.6));
  const d = new THREE.DirectionalLight('#ffffff', 2.2);
  d.position.set(2, 3, 4);
  scene.add(d);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  cam.position.set(0.35, 1.7, 3.5);
  cam.lookAt(0, 1.38, 0);
  const urls = [];
  for (const def of CHARACTERS) {
    const rig = new StickRig(def);
    if (def.accessory) def.accessory(rig);
    if (def.id === 'reaper') def.attach({ rig, data: {} });
    const pose = def.id === 'reaper' ? Poses.stance(0.6, 'scythe') : Poses.stance(0.6, def.idle);
    pose.twist = 0.15;
    rig.applyPose(pose);
    rig.root.rotation.y = 0.35;
    rig.root.scale.setScalar(1);
    rig.setExpression('angry');
    scene.add(rig.root);
    rig.root.updateMatrixWorld(true);
    const anchor = rig.headPivot.getWorldPosition(new THREE.Vector3());
    rig.scarf.reset(anchor);
    for (let i = 0; i < 90; i++) rig.scarf.update(anchor, new THREE.Vector3(-0.6, 0.15, -1).normalize(), 1 / 60);
    scene.add(rig.scarf.mesh);
    r.render(scene, cam);
    urls.push(r.domElement.toDataURL('image/png'));
    scene.remove(rig.root); scene.remove(rig.scarf.mesh);
  }
  r.dispose();
  return urls;
}
ui.setPortraits(renderPortraits());

// ---------------------------------------------------------------- flow
function startDemo() {
  if (match) match.dispose();
  match = new Match(stage, { playerChar: Math.floor(Math.random() * 4), difficulty: 'normal', demo: true });
  match.phase = 'fight';
}

function startGame(ci, diff) {
  lastChoice = { ci, diff };
  if (match) match.dispose();
  match = new Match(stage, { playerChar: ci, difficulty: diff, audio, ui });
  mode = 'play';
  paused = false;
  endShownAt = -1;
  ui.showHud(match);
  if (audio.musicOn) audio.startMusic();
}

function toMenu() {
  mode = 'menu';
  paused = false;
  ui.showMenu();
  audio.stopMusic();
  startDemo();
}

function setPaused(p) {
  if (mode !== 'play') return;
  paused = p;
  ui.showPause(p);
}

// ---------------------------------------------------------------- loop
let last = performance.now();
let time = 0;

function frame(dt, draw = true) {
  time += dt;
  if (mode === 'menu') {
    menuT += dt;
    match.update(dt, null);
    if (match.phase === 'end' && match.phaseT > 3) startDemo();
    // slow orbit for the attract screen
    const a = menuT * 0.06 + 0.4;
    stage.camera.position.set(Math.sin(a) * 33, 15.5, Math.cos(a) * 33);
    stage.camera.lookAt(0, -1.5, 0);
  } else if (mode === 'play') {
    const intent = input.read();
    if (intent.pause) setPaused(!paused);
    if (!paused) {
      match.update(dt, intent);
      const playerOut = match.player.out;
      if ((match.phase === 'end' && match.phaseT > 2.6) || (playerOut && match.phase === 'fight' && endShownAt < 0)) {
        if (endShownAt < 0) {
          endShownAt = time;
          setTimeout(() => { if (mode === 'play') { ui.showEnd(match); if (match.winner && match.winner.isPlayer) audio.play('win'); } }, playerOut && match.phase !== 'end' ? 1400 : 0);
        }
      }
    }
  }
  stage.update(time);
  if (draw) stage.render();
}

function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  frame(dt);
  requestAnimationFrame(loop);
}

startDemo();

if (!TEST) requestAnimationFrame(loop);

// ---------------------------------------------------------------- test hooks
// Used by the headless render scripts: step the sim manually and grab frames.
window.__game = {
  stage, get match() { return match; }, ui, input, CHARACTERS, AI,
  start: (ci = 0, diff = 'normal') => startGame(ci, diff),
  menu: () => toMenu(),
  step(n = 1, dt = 1 / 60, intentFn) {
    for (let i = 0; i < n; i++) {
      if (intentFn && mode === 'play') {
        const it = intentFn(i, match);
        match.update(dt, it);
        time += dt;
        stage.update(time);
      } else frame(dt, false);
    }
  },
  shot(type = 'image/jpeg', q = 0.9) { stage.render(); return canvas.toDataURL(type, q); },
};
window.__ready = true;
