import { neutralPose, POSE_KEYS } from './rig.js';

// Pose library. Every function returns a full pose object.

export function P(over, base) {
  const p = base ? { ...base } : neutralPose();
  for (const k in over) p[k] = over[k];
  return p;
}

export function lerpPose(a, b, t, out = {}) {
  for (const k of POSE_KEYS) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
}

export function dampPose(cur, target, rate, dt) {
  const t = 1 - Math.exp(-rate * dt);
  for (const k of POSE_KEYS) cur[k] += (target[k] - cur[k]) * t;
  return cur;
}

const ease = (t) => t * t * (3 - 2 * t);

// Fighting stance with a little breathing bounce.
export function stance(t, style = 'fists') {
  const b = Math.sin(t * 5.2);
  const base = {
    hipY: -0.06 + b * 0.018,
    lean: 0.1, twist: 0.25, side: 0,
    headPitch: -0.05 + b * 0.02,
    lsF: 0.95, lsO: 0.2, le: 2.0,
    rsF: 0.55, rsO: 0.25, re: 2.2,
    lhF: 0.28, lhO: 0.1, lk: 0.35 - b * 0.04,
    rhF: -0.2, rhO: 0.12, rk: 0.3 - b * 0.04,
  };
  if (style === 'weak') {
    // the weakest fighter: hunched, nervous, fists held low
    Object.assign(base, { lean: 0.22, lsF: 0.55, le: 1.6, rsF: 0.35, re: 1.7, headPitch: 0.08 + b * 0.03, hipY: -0.1 + b * 0.02 });
  }
  if (style === 'zip') {
    // bouncing on his toes, ready to go
    const z = Math.abs(Math.sin(t * 8));
    Object.assign(base, { hipY: -0.04 + z * 0.07, lk: 0.2 + (1 - z) * 0.25, rk: 0.2 + (1 - z) * 0.25, lean: 0.16, lsF: 1.1, le: 2.2, rsF: 0.8, re: 2.3, headPitch: -0.1 });
  }
  if (style === 'chain') {
    // relaxed: one arm hangs and swings the chain
    Object.assign(base, { twist: 0.1, rsF: 0.15 + Math.sin(t * 3) * 0.25, rsO: 0.25, re: 0.3, lean: 0.04, lsF: 0.9, le: 1.9, headPitch: -0.08 });
  }
  if (style === 'blaze') {
    // chest out, fists low and wide, shoulders rolling
    Object.assign(base, { lean: -0.04, twist: Math.sin(t * 2.6) * 0.12, lsF: 0.5, lsO: 0.55, le: 1.7, rsF: 0.5, rsO: 0.55, re: 1.7, headPitch: -0.15, lhO: 0.2, rhO: 0.2 });
  }
  if (style === 'bomby') {
    // long arms held out wide and curling up, like in the drawing
    Object.assign(base, { lean: 0.02, twist: 0.05, lsF: 0.15, lsO: 1.05 + b * 0.05, le: 1.25, rsF: 0.15, rsO: 1.05 - b * 0.05, re: 1.25, lhO: 0.16, rhO: 0.16, headPitch: -0.05, headRoll: b * 0.04 });
  }
  if (style === 'mystery') {
    // hunched over, both long arms reaching out in front and swaying
    const w = Math.sin(t * 2.4) * 0.12;
    Object.assign(base, { lean: 0.26, twist: 0.06, lsF: 1.15 + w, lsO: 0.22, le: 0.25, rsF: 0.95 - w, rsO: 0.28, re: 0.3, lhO: 0.14, rhO: 0.16, lk: 0.45, rk: 0.4, headPitch: -0.16, headRoll: w * 0.8 });
  }
  if (style === 'scythe') {
    Object.assign(base, { twist: 0.45, lsF: 0.9, lsO: -0.1, le: 1.2, rsF: 0.7, rsO: 0.0, re: 1.0, lean: 0.14 });
  }
  return P(base);
}

export function run(phase, speed, style) {
  const s = Math.min(1, speed);
  const sl = Math.sin(phase), sr = Math.sin(phase + Math.PI);
  const kneeL = 0.25 + Math.max(0, Math.sin(phase - 1.3)) * 1.5 * s;
  const kneeR = 0.25 + Math.max(0, Math.sin(phase + Math.PI - 1.3)) * 1.5 * s;
  const armAmp = style === 'scythe' ? 0.35 : 0.85;
  return P({
    hipY: -0.04 - Math.abs(Math.cos(phase)) * 0.07 * s + 0.03,
    lean: 0.18 + 0.2 * s,
    twist: sl * 0.18 * s,
    bodyRoll: sl * 0.04 * s,
    headPitch: -0.1 * s,
    lhF: sl * 0.95 * s + 0.1, lk: kneeL, lhO: 0.05,
    rhF: sr * 0.95 * s + 0.1, rk: kneeR, rhO: 0.05,
    lsF: -sl * armAmp * s + 0.3, le: 1.4, lsO: 0.15,
    rsF: -sr * armAmp * s + 0.3, re: 1.4, rsO: 0.15,
  });
}

export function airborne(vy, t) {
  if (vy > 0) {
    return P({ hipY: 0, lean: 0.05, lhF: 0.95, lk: 1.5, rhF: 0.35, rk: 1.0, lsF: 1.9, lsO: 0.55, le: 0.6, rsF: 1.4, rsO: 0.7, re: 0.9, headPitch: -0.2 });
  }
  const f = Math.sin(t * 18) * 0.25;
  return P({ hipY: 0, lean: -0.05, lhF: 0.45, lk: 0.6, rhF: -0.1, rk: 0.4, lsF: 1.2 + f, lsO: 1.0, le: 0.5, rsF: 1.0 - f, rsO: 1.1, re: 0.5, headPitch: 0.1 });
}

export function landing() {
  return P({ hipY: -0.3, lean: 0.35, lhF: 0.8, lk: 1.5, rhF: 0.2, rk: 1.1, lsF: 0.4, lsO: 0.6, le: 0.8, rsF: 0.3, rsO: 0.7, re: 0.8, squash: 0.9 });
}

export function hurt(t) {
  const w = Math.sin(t * 30) * 0.15;
  return P({ hipY: -0.05, lean: -0.45, twist: 0.3, headPitch: -0.4, lsF: 1.4 + w, lsO: 0.9, le: 0.5, rsF: 1.1 - w, rsO: 1.0, re: 0.6, lhF: 0.5, lk: 0.7, rhF: -0.2, rk: 0.5 });
}

export function tumble(t) {
  const w = Math.sin(t * 22);
  return P({ lean: -0.2, lsF: 1.5 + w * 0.4, lsO: 1.3, le: 0.4, rsF: 1.2 - w * 0.4, rsO: 1.4, re: 0.3, lhF: 0.9 + w * 0.3, lhO: 0.5, lk: 0.9, rhF: -0.3 - w * 0.3, rhO: 0.4, rk: 0.6, headPitch: -0.3 });
}

export function dizzy(t) {
  const s = Math.sin(t * 4.2), c = Math.cos(t * 4.2);
  return P({ hipY: -0.12, bodyRoll: s * 0.12, lean: 0.2 + c * 0.06, headRoll: s * 0.35, headPitch: 0.2,
    lsF: 0.2, lsO: 0.35 + c * 0.1, le: 0.3, rsF: 0.15, rsO: 0.35 - c * 0.1, re: 0.3,
    lhF: 0.25, lk: 0.6, lhO: 0.2, rhF: 0.15, rk: 0.55, rhO: 0.2 });
}

export function trapped(t) {
  const s = Math.sin(t * 14) * 0.08;
  return P({ hipY: -0.02, lean: 0.05 + s, bodyRoll: s, headPitch: -0.15, lsF: 0.05, lsO: 0.06, le: 0.1, rsF: 0.05, rsO: 0.06, re: 0.1, lhO: 0.02, rhO: 0.02, lhF: 0.02, rhF: 0.02 });
}

// Curled into a tight ball, knees to the chest and arms around them. Chain Flip
// is drawn like this during Backflip Quake.
export function ball() {
  return P({ lean: 0.1, headPitch: 1.5, lhF: 1.75, lhO: 0.1, lk: 2.35, rhF: 1.75, rhO: 0.1, rk: 2.35, lsF: 0.8, lsO: 0.3, le: 0.7, rsF: 0.8, rsO: 0.3, re: 0.7 });
}

export function ko() {
  return P({ hipY: -0.6, lean: 0.9, headPitch: 0.6, lsF: 0.2, lsO: 0.7, le: 0.2, rsF: 0.1, rsO: 0.8, re: 0.3, lhF: 1.3, lk: 2.0, rhF: 1.2, rk: 1.9 });
}

export function victory(t) {
  const b = Math.abs(Math.sin(t * 5));
  return P({ hipY: b * 0.18, lean: -0.15, twist: 0.2, headPitch: -0.25, lsF: 3.0, lsO: 0.25, le: 0.15 + b * 0.3, rsF: 1.9, rsO: 1.1, re: 1.9 - b * 0.3, lhF: 0.25 * b, lhO: 0.15, lk: 0.35 * b, rhF: -0.1, rhO: 0.2, rk: 0.2 * b });
}

// ---- Keyframed actions --------------------------------------------------
// An action is a list of [time, poseOverrides] applied on top of a base pose.

export function sampleKeys(keys, t, base) {
  if (t <= keys[0][0]) return P(keys[0][1], base);
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, a] = keys[i], [t1, b] = keys[i + 1];
    if (t <= t1) {
      const u = ease((t - t0) / (t1 - t0));
      const pa = P(a, base), pb = P(b, base);
      return lerpPose(pa, pb, u);
    }
  }
  return P(keys[keys.length - 1][1], base);
}

export const ACTIONS = {
  jab: [
    [0, { lsF: 1.1, le: 2.4, twist: 0.4, lean: 0.12 }],
    [0.05, { lsF: 1.6, le: 0.08, lsO: 0.05, twist: -0.25, lean: 0.25, lhF: 0.4, lk: 0.5 }],
    [0.14, { lsF: 1.58, le: 0.12, lsO: 0.05, twist: -0.25, lean: 0.25, lhF: 0.4, lk: 0.5 }],
    [0.28, { lsF: 0.95, le: 2.0, twist: 0.25 }],
  ],
  cross: [
    [0, { rsF: 0.4, re: 2.4, twist: 0.6, lean: 0.1 }],
    [0.06, { rsF: 1.62, re: 0.05, rsO: 0.0, twist: -0.75, lean: 0.32, rhF: -0.4, rk: 0.2, lhF: 0.5, lk: 0.5 }],
    [0.16, { rsF: 1.6, re: 0.1, rsO: 0.0, twist: -0.75, lean: 0.32, rhF: -0.4, rk: 0.2, lhF: 0.5, lk: 0.5 }],
    [0.32, { rsF: 0.55, re: 2.2, twist: 0.25 }],
  ],
  kick: [
    [0, { rhF: 0.2, rk: 0.4, lean: 0.0 }],
    [0.09, { rhF: 1.4, rk: 1.9, lean: -0.15, lk: 0.4, lsF: 0.6, lsO: 0.6, rsO: 0.6 }],
    [0.16, { rhF: 1.65, rk: 0.02, lean: -0.38, lk: 0.3, lsF: 0.5, lsO: 0.8, rsO: 0.8, rsF: 0.2, twist: -0.2 }],
    [0.28, { rhF: 1.6, rk: 0.05, lean: -0.38, lk: 0.3, lsF: 0.5, lsO: 0.8, rsO: 0.8, rsF: 0.2, twist: -0.2 }],
    [0.45, { rhF: -0.2, rk: 0.3, lean: 0.1 }],
  ],
  airKick: [
    [0, { lhF: 0.8, lk: 1.6, rhF: 0.6, rk: 1.6, bodyPitch: 0 }],
    [0.08, { lhF: 0.9, lk: 1.7, rhF: 1.3, rk: 0.0, bodyPitch: 0.35, lean: -0.3, lsF: 1.0, lsO: 1.0, rsF: 0.8, rsO: 1.0, le: 0.6, re: 0.6 }],
    [0.4, { lhF: 0.9, lk: 1.7, rhF: 1.3, rk: 0.0, bodyPitch: 0.35, lean: -0.3, lsF: 1.0, lsO: 1.0, rsF: 0.8, rsO: 1.0, le: 0.6, re: 0.6 }],
  ],
  scytheSwing: [
    [0, { twist: 1.1, lsF: 1.4, lsO: -0.4, le: 0.5, rsF: 1.2, rsO: -0.5, re: 0.5, lean: 0.05 }],
    [0.1, { twist: 1.35, lsF: 1.6, lsO: -0.7, le: 0.4, rsF: 1.4, rsO: -0.8, re: 0.4, lean: 0.0, lhF: 0.4, lk: 0.5 }],
    [0.2, { twist: -1.2, lsF: 1.5, lsO: 0.6, le: 0.2, rsF: 1.6, rsO: 0.7, re: 0.2, lean: 0.3, lhF: 0.5, lk: 0.5, rhF: -0.3 }],
    [0.42, { twist: 0.45, lsF: 0.9, lsO: -0.1, le: 1.2, rsF: 0.7, rsO: 0.0, re: 1.0 }],
  ],
  groundSmash: [
    [0, { twist: 0, lsF: 1.2, rsF: 1.2, le: 0.6, re: 0.6, lean: 0 }],
    [0.4, { twist: 0, lsF: 3.0, rsF: 3.0, le: 0.3, re: 0.3, lean: -0.35, hipY: 0.05, headPitch: -0.4, lhF: 0.2, rhF: -0.1 }],
    [0.52, { twist: 0, lsF: 0.7, rsF: 0.7, le: 0.05, re: 0.05, lean: 0.85, hipY: -0.32, headPitch: 0.2, lhF: 0.9, lk: 1.4, rhF: -0.4, rk: 0.9 }],
    [0.95, { twist: 0, lsF: 0.7, rsF: 0.7, le: 0.05, re: 0.05, lean: 0.8, hipY: -0.3, headPitch: 0.15, lhF: 0.9, lk: 1.4, rhF: -0.4, rk: 0.9 }],
    [1.2, { twist: 0.45, lsF: 0.9, rsF: 0.7, le: 1.2, re: 1.0, lean: 0.14 }],
  ],
  shieldSwing: [
    [0, { twist: -0.9, lsF: 1.3, lsO: 0.7, rsF: 1.2, rsO: 0.8, le: 0.3, re: 0.3 }],
    [0.16, { twist: 1.1, lsF: 1.5, lsO: -0.7, rsF: 1.5, rsO: -0.6, le: 0.2, re: 0.2, lean: 0.2, lhF: 0.4, lk: 0.6 }],
    [0.4, { twist: 0.2, lsF: 1.6, lsO: 0.1, rsF: 1.6, rsO: 0.1, le: 0.4, re: 0.4, lean: 0.15 }],
  ],
  throwR: [
    [0, { rsF: -0.9, rsO: 0.5, re: 1.2, twist: 0.8, lean: -0.1, lsF: 1.3, le: 0.4 }],
    [0.14, { rsF: -1.1, rsO: 0.6, re: 1.3, twist: 0.9, lean: -0.15, lsF: 1.4, le: 0.3, lhF: 0.5, lk: 0.4 }],
    [0.24, { rsF: 1.9, rsO: 0.1, re: 0.1, twist: -0.6, lean: 0.35, lsF: 0.2, lsO: 0.5, le: 0.8, rhF: -0.5, lhF: 0.6, lk: 0.5 }],
    [0.45, { rsF: 0.8, re: 0.8, twist: 0.1, lean: 0.15 }],
  ],
  slamDown: [
    [0, { rsF: 2.8, re: 0.4, lsF: 2.6, le: 0.4, lean: -0.3 }],
    [0.16, { rsF: 0.5, re: 0.1, lsF: 0.6, le: 0.1, lean: 0.8, hipY: -0.3, lhF: 0.9, lk: 1.4, rhF: -0.3, rk: 0.9 }],
    [0.45, { rsF: 0.5, re: 0.1, lsF: 0.6, le: 0.1, lean: 0.7, hipY: -0.28, lhF: 0.9, lk: 1.4, rhF: -0.3, rk: 0.9 }],
  ],
  clap: [
    [0, { lsF: 1.3, lsO: 1.5, le: 0.2, rsF: 1.3, rsO: 1.5, re: 0.2, lean: -0.2, headPitch: -0.2 }],
    [0.22, { lsF: 1.4, lsO: 1.7, le: 0.1, rsF: 1.4, rsO: 1.7, re: 0.1, lean: -0.3, headPitch: -0.3, hipY: 0.03 }],
    [0.3, { lsF: 1.5, lsO: -0.05, le: 0.1, rsF: 1.5, rsO: -0.05, re: 0.1, lean: 0.25, hipY: -0.15, lk: 0.8, rk: 0.8, lhF: 0.4, rhF: 0.4 }],
    [0.6, { lsF: 1.5, lsO: -0.05, le: 0.1, rsF: 1.5, rsO: -0.05, re: 0.1, lean: 0.25, hipY: -0.15, lk: 0.8, rk: 0.8, lhF: 0.4, rhF: 0.4 }],
  ],
  // his neck and arms do the rest, see src/game/mystery.js
  headSlam: [
    [0, { lean: 0.2, lsF: 0.9, rsF: 0.8, le: 0.4, re: 0.4 }],
    [0.3, { lean: -0.35, twist: 0, hipY: 0.03, headPitch: -0.1, lsF: 0.2, rsF: 0.2, lsO: 0.6, rsO: 0.6, le: 0.9, re: 0.9, lhF: 0.3, rhF: -0.2 }],
    [0.55, { lean: 0.5, twist: 0, hipY: -0.25, headPitch: 0, lsF: 1.3, rsF: 1.3, lsO: 0.2, rsO: 0.2, le: 0.05, re: 0.05, lhF: 0.8, lk: 1.2, rhF: -0.4, rk: 0.8 }],
    [0.95, { lean: 0.5, twist: 0, hipY: -0.25, headPitch: 0, lsF: 1.3, rsF: 1.3, lsO: 0.2, rsO: 0.2, le: 0.05, re: 0.05, lhF: 0.8, lk: 1.2, rhF: -0.4, rk: 0.8 }],
    [1.15, {}],
  ],
  sniff: [
    [0, { lean: 0.3, headPitch: -0.3 }],
    [0.15, { lean: 0.42, headPitch: -0.55, twist: 0, lsF: -0.4, rsF: -0.4, lsO: 0.4, rsO: 0.4, le: 0.3, re: 0.3, lhF: 0.5, lk: 0.7 }],
    [0.3, { lean: 0.34, headPitch: -0.3, twist: 0, lsF: -0.5, rsF: -0.5, lsO: 0.4, rsO: 0.4, le: 0.3, re: 0.3, lhF: 0.5, lk: 0.7 }],
    [0.45, { lean: -0.1, headPitch: 0, twist: 0, lsF: -0.6, rsF: -0.6, lsO: 0.5, rsO: 0.5, le: 0.3, re: 0.3, lhF: 0.5, lk: 0.7 }],
    [0.6, { lean: 0.6, headPitch: -0.5, twist: 0, lsF: -0.9, rsF: -0.9, lsO: 0.4, rsO: 0.4, le: 0.1, re: 0.1, lhF: 0.8, lk: 0.9, rhF: -0.5 }],
    [2, { lean: 0.6, headPitch: -0.5, twist: 0, lsF: -0.9, rsF: -0.9, lsO: 0.4, rsO: 0.4, le: 0.1, re: 0.1, lhF: 0.8, lk: 0.9, rhF: -0.5 }],
  ],
  dash: [
    [0, { lean: 0.95, lsF: -1.0, lsO: 0.3, rsF: -1.0, rsO: 0.3, le: 0.2, re: 0.2, lhF: -0.5, lk: 0.8, rhF: 0.4, rk: 1.2, headPitch: -0.5 }],
    [0.3, { lean: 0.95, lsF: -1.0, lsO: 0.3, rsF: -1.0, rsO: 0.3, le: 0.2, re: 0.2, lhF: -0.5, lk: 0.8, rhF: 0.4, rk: 1.2, headPitch: -0.5 }],
  ],
  pickup: [
    [0, { lean: 0.2 }],
    [0.2, { lean: 1.1, hipY: -0.35, lk: 1.4, rk: 1.2, lhF: 1.0, rhF: 0.5, rsF: 1.2, re: 0.2, lsF: 0.4 }],
    [0.45, { lean: -0.2, hipY: 0.05, rsF: 3.0, re: 0.1, lsF: 2.6, le: 0.4, headPitch: -0.4 }],
    [0.9, { lean: -0.2, hipY: 0.05, rsF: 3.0, re: 0.1, lsF: 2.6, le: 0.4, headPitch: -0.4 }],
  ],
};

export function actionLength(name) { const k = ACTIONS[name]; return k[k.length - 1][0]; }
