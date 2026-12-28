// Gamepad debug overlay. Toggle with the backquote key (`), or open the game
// with ?pads in the address to show it from the start.
//
// For each controller the browser reports it shows the name, whether the
// browser recognized the standard Xbox style layout, which player it is,
// every button by number (lit while held, with what the game uses it for)
// and the stick axes. If a button lights up under a different number than
// the label expects, the controller needs its own mapping.

// what each standard button does in the game
const MEANING = {
  0: 'A · jump / join / lock in',
  1: 'B · power 2 / back',
  2: 'X · attack / switch team',
  3: 'Y · power 1',
  4: 'LB · power 1',
  5: 'RB · power 2',
  8: 'Back',
  9: 'Start · pause / fight',
  12: 'D-pad up',
  13: 'D-pad down',
  14: 'D-pad left',
  15: 'D-pad right',
};

export class PadDebug {
  // owner(index) returns a short label for who the pad belongs to, or ''
  constructor(owner) {
    this.owner = owner;
    this.visible = /[?&]pads\b/.test(location.search);
    this.last = new Map(); // pad index -> last button pressed
    this.prev = new Map();
    this.el = document.createElement('div');
    this.el.className = 'pad-debug' + (this.visible ? '' : ' hidden');
    document.body.appendChild(this.el);
    addEventListener('keydown', (e) => {
      if (e.code === 'Backquote') { this.visible = !this.visible; this.el.classList.toggle('hidden', !this.visible); }
    });
    addEventListener('gamepadconnected', (e) => console.info(`Gamepad ${e.gamepad.index} connected: ${e.gamepad.id} (mapping: ${e.gamepad.mapping || 'none'})`));
    addEventListener('gamepaddisconnected', (e) => console.info(`Gamepad ${e.gamepad.index} disconnected`));
  }

  update() {
    if (!this.visible) return;
    const pads = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter((g) => g && g.connected);
    const close = matchMedia('(pointer: coarse)').matches ? 'remove ?pads from the address to close' : 'press ` to close';
    let html = `<div class="pd-head"><b>Gamepad check</b><span>${close}</span></div>`;
    if (!pads.length) {
      html += '<div class="pd-empty">No gamepads found. Plug one in and press any button on it: browsers hide controllers until a button is pressed.</div>';
    }
    for (const g of pads) {
      const prev = this.prev.get(g.index) || [];
      const now = g.buttons.map((b) => !!(b && (b.pressed || b.value > 0.5)));
      now.forEach((v, i) => { if (v && !prev[i]) this.last.set(g.index, i); });
      this.prev.set(g.index, now);
      const std = g.mapping === 'standard';
      const who = this.owner(g.index);
      const last = this.last.get(g.index);
      html += `<div class="pd-pad">
        <div class="pd-title"><span class="pd-idx">Gamepad ${g.index + 1}</span>${who ? `<span class="pd-who">${who}</span>` : '<span class="pd-who off">not playing</span>'}</div>
        <div class="pd-id">${escapeHtml(g.id)}</div>
        <div class="pd-map ${std ? 'ok' : 'warn'}">${std ? 'Standard layout: buttons should match the labels below' : 'Unknown layout: buttons may be numbered differently, check each one below'}</div>
        <div class="pd-btns">${g.buttons.map((b, i) => `<span class="pd-b${now[i] ? ' on' : ''}" title="${MEANING[i] || 'not used'}">${i}</span>`).join('')}</div>
        <div class="pd-last">${last === undefined ? 'Press a button to see what the game reads' : `Last pressed: button ${last}${MEANING[last] ? ` (${MEANING[last]})` : ' (not used by the game)'}`}</div>
        <div class="pd-axes">${g.axes.map((a, i) => `<span class="pd-axis"><i>${i}</i><em><s style="left:${((a + 1) / 2) * 100}%"></s></em><u>${a.toFixed(2)}</u></span>`).join('')}</div>
      </div>`;
    }
    html += `<div class="pd-key">${Object.entries(MEANING).map(([i, m]) => `<span><b>${i}</b> ${m}</span>`).join('')}</div>`;
    this.el.innerHTML = html;
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
