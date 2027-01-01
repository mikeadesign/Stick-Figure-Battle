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
import { PadDebug } from './ui/padDebug.js';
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
  onStart: (cfg) => startGame(cfg),
  onPause: () => setPaused(true),
  onResume: () => setPaused(false),
  onQuit: () => toMenu(),
  onRematch: () => startGame(lastChoice),
});
let lastChoice = null;

// Gamepad debug overlay (backquote key, or ?pads in the address).
// Says who each pad belongs to right now.
const padDebug = new PadDebug((i) => {
  const dev = 'pad:' + i;
  if (mode === 'play' && match && !match.demo) {
    const f = match.humans.find((h) => h.device === dev);
    if (f) return `P${f.num} · ${f.name}`;
    const solo = match.humans.length === 1 && match.humans[0].device === 'all';
    if (solo) return `P1 · ${match.humans[0].name} (playing alone, every controller works)`;
    return '';
  }
  const n = ui.players.findIndex((p) => p.device === dev);
  return n >= 0 ? `P${n + 1} on fighter select${ui.players[n].locked ? ', locked in' : ''}` : '';
});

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
    rig.root.position.y = rig.plain.hipH - rig.drawn.hipH; // long legs shouldn't push his head out of the picture
    rig.setExpression('angry');
    scene.add(rig.root);
    rig.root.updateMatrixWorld(true);
    const anchor = rig.headPivot.getWorldPosition(new THREE.Vector3());
    rig.scarf.reset(anchor);
    for (let i = 0; i < 90; i++) rig.scarf.update(anchor, new THREE.Vector3(-0.6, 0.15, -1).normalize(), 1 / 60);
    for (let i = 0; i < 90; i++) rig.updateTrails(1 / 60);
    scene.add(rig.cloth);
    // step back for anyone with something tall on their head
    const tall = def.headroom || 0;
    cam.position.set(0.35, 1.7 + tall * 0.4, 3.5 + tall * 1.1);
    cam.lookAt(0, 1.38 + tall * 0.4, 0);
    r.render(scene, cam);
    urls.push(r.domElement.toDataURL('image/png'));
    scene.remove(rig.root); scene.remove(rig.cloth);
  }
  r.dispose();
  return urls;
}
ui.setPortraits(renderPortraits());

// ---------------------------------------------------------------- flow
function startDemo() {
  if (match) match.dispose();
  match = new Match(stage, { playerChar: Math.floor(Math.random() * CHARACTERS.length), difficulty: 'normal', demo: true });
  match.phase = 'fight';
}

// cfg is either { slots, teams, difficulty } from the lobby, or a fighter
// index and difficulty for the classic one player game (test scripts use it).
function startGame(cfg, diff) {
  if (typeof cfg === 'number' || cfg == null) cfg = { playerChar: cfg || 0, difficulty: diff || 'normal' };
  lastChoice = cfg;
  if (match) match.dispose();
  match = new Match(stage, { ...cfg, audio, ui });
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

// One intent for a single human (every controller works, as before), or
// one per human slot when several people play.
function readIntents() {
  if (match.humans.length <= 1) return input.read('all');
  const list = [];
  for (const f of match.humans) list[f.index] = input.read(f.device);
  return list;
}

// a gamepad can work the pause and results screens too
function padMenus() {
  const ev = input.padEvents.map((e) => e.action);
  if (!ev.length) return;
  if (paused) {
    if (ev.includes('a')) setPaused(false);
    else if (ev.includes('b')) toMenu();
  } else if (ui.endVisible()) {
    if (ev.includes('a') || ev.includes('start')) startGame(lastChoice);
    else if (ev.includes('b')) toMenu();
  }
}

// When the results show up early: in free for all, once every human is out.
// In team mode you keep watching until a team wins, since a computer
// teammate can still win it for you.
function humansDone() {
  if (match.teams) return false;
  return match.humans.length > 0 && match.humans.every((f) => f.out);
}

function frame(dt, draw = true) {
  time += dt;
  input.poll();
  padDebug.update();
  if (mode === 'menu') {
    ui.syncPads(input.connectedPads());
    ui.handlePad(input.padEvents);
    menuT += dt;
    match.update(dt, null);
    if (match.phase === 'end' && match.phaseT > 3) startDemo();
    // slow orbit for the attract screen
    const a = menuT * 0.06 + 0.4;
    stage.camera.position.set(Math.sin(a) * 33, 15.5, Math.cos(a) * 33);
    stage.camera.lookAt(0, -1.5, 0);
  } else if (mode === 'play') {
    const intents = readIntents();
    const wantsPause = Array.isArray(intents) ? intents.some((it) => it && it.pause) : intents.pause;
    const wasPaused = paused;
    padMenus();
    if (wantsPause && mode === 'play' && paused === wasPaused && !ui.endVisible()) setPaused(!paused);
    if (!paused && mode === 'play') {
      match.update(dt, intents);
      const playerOut = humansDone();
      if ((match.phase === 'end' && match.phaseT > 2.6) || (playerOut && match.phase === 'fight' && endShownAt < 0)) {
        if (endShownAt < 0) {
          endShownAt = time;
          const humanWon = match.winnerTeam >= 0 ? match.humans.some((f) => f.team === match.winnerTeam) : match.winner && match.winner.isPlayer;
          setTimeout(() => { if (mode === 'play') { ui.showEnd(match); if (humanWon) audio.play('win'); } }, playerOut && match.phase !== 'end' ? 1400 : 0);
        }
      }
    }
  }
  input.endFrame();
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
  startConfig: (cfg) => startGame(cfg),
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
