// Keyboard, touch and gamepads, read either per device (local multiplayer)
// or merged into one intent (a single human, which is how the game played
// before multiplayer).
// Movement is world space: +X right on screen, +Z toward the camera.
//
// Devices are named 'kb' (keyboard plus touch, they're the same person) and
// 'pad:N' for the gamepad at navigator.getGamepads() index N. 'all' merges
// every device into one intent.
//
// Call poll() once at the start of each frame, read() as often as needed,
// then endFrame() so one shot presses are only seen once.

// standard gamepad mapping
const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, BACK: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();
    this.touch = { mx: 0, mz: 0, buttons: new Set(), pressed: new Set() };
    this.padPrev = new Map();   // index -> previous button states
    this.padStickPrev = new Map(); // index -> previous menu direction from the stick
    this.pads = new Map();      // index -> { now, edge, ax, az }
    this.padEvents = [];        // menu style events this frame: { device, action }
    addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  // touch controls call these
  setStick(x, z) { this.touch.mx = x; this.touch.mz = z; }
  touchDown(b) { if (!this.touch.buttons.has(b)) this.touch.pressed.add(b); this.touch.buttons.add(b); }
  touchUp(b) { this.touch.buttons.delete(b); }

  // Gamepad indexes that are connected right now.
  connectedPads() { return [...this.pads.keys()]; }

  poll() {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    const seen = new Set();
    this.padEvents = [];
    for (const g of list) {
      if (!g || !g.connected) continue;
      seen.add(g.index);
      const prev = this.padPrev.get(g.index) || [];
      const now = g.buttons.map((b) => !!(b && b.pressed));
      const edge = now.map((v, i) => v && !prev[i]);
      this.padPrev.set(g.index, now);
      const ax = g.axes[0] || 0, az = g.axes[1] || 0;
      this.pads.set(g.index, { now, edge, ax, az });

      // menu events: buttons plus the stick acting like a d-pad
      const dev = 'pad:' + g.index;
      const ev = (action) => this.padEvents.push({ device: dev, action });
      if (edge[B.A]) ev('a');
      if (edge[B.B]) ev('b');
      if (edge[B.X]) ev('x');
      if (edge[B.Y]) ev('y');
      if (edge[B.START]) ev('start');
      if (edge[B.LEFT]) ev('left');
      if (edge[B.RIGHT]) ev('right');
      if (edge[B.UP]) ev('up');
      if (edge[B.DOWN]) ev('down');
      const dir = ax < -0.6 ? 'left' : ax > 0.6 ? 'right' : az < -0.6 ? 'up' : az > 0.6 ? 'down' : null;
      const pdir = this.padStickPrev.get(g.index) || null;
      if (dir && dir !== pdir) ev(dir);
      // a little dead zone before the stick can fire the same direction again
      this.padStickPrev.set(g.index, dir || (Math.hypot(ax, az) > 0.35 ? pdir : null));
    }
    for (const i of [...this.pads.keys()]) if (!seen.has(i)) { this.pads.delete(i); this.padPrev.delete(i); this.padStickPrev.delete(i); }
  }

  endFrame() {
    this.pressed.clear();
    this.touch.pressed.clear();
  }

  blank() { return { mx: 0, mz: 0, jump: false, attack: false, p1: false, p2: false, p2Held: false, pause: false }; }

  readKeyboard(intent) {
    const k = this.keys, p = this.pressed;
    let mx = 0, mz = 0;
    if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) mz -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) mz += 1;
    if (mx || mz) { intent.mx = mx; intent.mz = mz; }
    if (p.has('Space')) intent.jump = true;
    if (p.has('KeyJ') || p.has('KeyZ')) intent.attack = true;
    if (p.has('KeyK') || p.has('KeyX')) intent.p1 = true;
    if (p.has('KeyL') || p.has('KeyC')) intent.p2 = true;
    if (k.has('KeyL') || k.has('KeyC')) intent.p2Held = true;
    if (p.has('Escape') || p.has('KeyP')) intent.pause = true;
    // touch belongs to the same person as the keyboard
    const t = this.touch;
    if (Math.abs(t.mx) + Math.abs(t.mz) > 0.05) { intent.mx = t.mx; intent.mz = t.mz; }
    if (t.pressed.has('jump')) intent.jump = true;
    if (t.pressed.has('attack')) intent.attack = true;
    if (t.pressed.has('p1')) intent.p1 = true;
    if (t.pressed.has('p2')) intent.p2 = true;
    if (t.buttons.has('p2')) intent.p2Held = true;
  }

  readPad(index, intent) {
    const s = this.pads.get(index);
    if (!s) return false;
    const { now, edge, ax, az } = s;
    let moved = false;
    if (Math.hypot(ax, az) > 0.2) { intent.mx = ax; intent.mz = az; moved = true; }
    else {
      const dx = (now[B.RIGHT] ? 1 : 0) - (now[B.LEFT] ? 1 : 0);
      const dz = (now[B.DOWN] ? 1 : 0) - (now[B.UP] ? 1 : 0);
      if (dx || dz) { intent.mx = dx; intent.mz = dz; moved = true; }
    }
    if (edge[B.A]) intent.jump = true;
    if (edge[B.X]) intent.attack = true;
    if (edge[B.Y] || edge[B.LB]) intent.p1 = true;
    if (edge[B.B] || edge[B.RB]) intent.p2 = true;
    if (now[B.B] || now[B.RB]) intent.p2Held = true;
    if (edge[B.START]) intent.pause = true;
    return moved || now.some(Boolean);
  }

  read(device = 'all') {
    const intent = this.blank();
    if (device === 'kb') this.readKeyboard(intent);
    else if (device.startsWith('pad:')) this.readPad(+device.slice(4), intent);
    else {
      // merged: keyboard and touch plus every gamepad, so one person playing
      // alone can use whichever controller they picked up
      this.readKeyboard(intent);
      let padMoved = false;
      for (const i of [...this.pads.keys()].sort((a, b) => a - b)) {
        const pad = this.blank();
        this.readPad(i, pad);
        // a moving stick wins over the keys
        if ((pad.mx || pad.mz) && !padMoved) { intent.mx = pad.mx; intent.mz = pad.mz; padMoved = true; }
        for (const k of ['jump', 'attack', 'p1', 'p2', 'p2Held', 'pause']) intent[k] = intent[k] || pad[k];
      }
    }
    const len = Math.hypot(intent.mx, intent.mz);
    if (len > 1) { intent.mx /= len; intent.mz /= len; }
    return intent;
  }
}
