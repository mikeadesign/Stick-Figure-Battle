// Keyboard, gamepad and touch input merged into one intent per frame.
// Movement is world space: +X right on screen, +Z toward the camera.

export class Input {
  constructor(ui) {
    this.keys = new Set();
    this.pressed = new Set();
    this.touch = { mx: 0, mz: 0, buttons: new Set(), pressed: new Set() };
    this.padPrev = {};
    this.ui = ui;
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

  consumePressed(code) { const h = this.pressed.has(code); return h; }

  read() {
    const k = this.keys, p = this.pressed;
    let mx = 0, mz = 0;
    if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) mz -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) mz += 1;
    const intent = {
      mx, mz,
      jump: p.has('Space'),
      attack: p.has('KeyJ') || p.has('KeyZ'),
      p1: p.has('KeyK') || p.has('KeyX'),
      p2: p.has('KeyL') || p.has('KeyC'),
      p2Held: k.has('KeyL') || k.has('KeyC'),
      pause: p.has('Escape') || p.has('KeyP'),
    };
    // touch
    const t = this.touch;
    if (Math.abs(t.mx) + Math.abs(t.mz) > 0.05) { intent.mx = t.mx; intent.mz = t.mz; }
    if (t.pressed.has('jump')) intent.jump = true;
    if (t.pressed.has('attack')) intent.attack = true;
    if (t.pressed.has('p1')) intent.p1 = true;
    if (t.pressed.has('p2')) intent.p2 = true;
    if (t.buttons.has('p2')) intent.p2Held = true;
    // gamepad
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const g of pads) {
      if (!g) continue;
      const ax = g.axes[0] || 0, az = g.axes[1] || 0;
      if (Math.hypot(ax, az) > 0.2) { intent.mx = ax; intent.mz = az; }
      const b = (i) => g.buttons[i] && g.buttons[i].pressed;
      const edge = (i) => b(i) && !this.padPrev[g.index + ':' + i];
      if (edge(0)) intent.jump = true;
      if (edge(2)) intent.attack = true;
      if (edge(3) || edge(4)) intent.p1 = true;
      if (edge(1) || edge(5)) intent.p2 = true;
      if (b(1) || b(5)) intent.p2Held = true;
      if (edge(9)) intent.pause = true;
      for (let i = 0; i < g.buttons.length; i++) this.padPrev[g.index + ':' + i] = b(i);
      break;
    }
    const len = Math.hypot(intent.mx, intent.mz);
    if (len > 1) { intent.mx /= len; intent.mz /= len; }
    this.pressed.clear();
    t.pressed.clear();
    return intent;
  }
}
