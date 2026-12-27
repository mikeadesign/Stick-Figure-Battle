import { ICONS } from './icons.js';
import { CHARACTERS } from '../game/characters.js';

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };

export class UI {
  constructor(root, { onStart, onPause, onResume, onQuit, onRematch, audio, input, isTouch }) {
    this.root = root;
    this.cb = { onStart, onPause, onResume, onQuit, onRematch };
    this.audio = audio;
    this.input = input;
    this.isTouch = isTouch;
    this.selected = 0;
    this.difficulty = 'easy';
    this.portraits = [];
    this.hudCards = [];
    this.build();
  }

  setPortraits(urls) {
    this.portraits = urls;
    document.querySelectorAll('[data-portrait]').forEach((img) => { img.src = urls[+img.dataset.portrait]; });
  }

  build() {
    const r = this.root;
    r.innerHTML = '';
    // ---------------- title / character select
    const menu = el('div', 'screen menu');
    menu.innerHTML = `
      <div class="logo">
        <div class="logo-top">STICK FIGURE</div>
        <div class="logo-main">BATTLE ROYALE</div>
      </div>
      <div class="pick-label">Pick your fighter</div>
      <div class="cards"></div>
      <div class="menu-row">
        <div class="seg diff">
          <button data-d="easy">Easy</button><button data-d="normal">Normal</button><button data-d="hard">Hard</button>
        </div>
        <button class="big-btn start">FIGHT!</button>
      </div>
      <div class="controls-help">
        ${this.isTouch ? '<b>Touch</b> left side to move &middot; buttons on the right to jump, attack and use powers'
        : '<b>Move</b> WASD or arrows &middot; <b>Jump</b> Space &middot; <b>Attack</b> J &middot; <b>Power 1</b> K &middot; <b>Power 2</b> L (hold to aim) &middot; Gamepads work too'}
      </div>`;
    r.appendChild(menu);
    this.menu = menu;
    const cards = $('.cards', menu);
    CHARACTERS.forEach((c, i) => {
      const card = el('button', 'card');
      card.style.setProperty('--c', c.color);
      card.innerHTML = `
        <div class="portrait"><img data-portrait="${i}" alt=""></div>
        <div class="card-name">${c.name}</div>
        <div class="card-title">${c.title}</div>
        <div class="card-powers">
          ${c.powers.map((p) => `<div class="pw"><span class="pw-ico">${ICONS[p.key]}</span><span>${p.name}</span></div>`).join('')}
        </div>
        <div class="card-blurb">${c.blurb}</div>`;
      card.addEventListener('click', () => { this.select(i); this.audio.unlock(); this.audio.play('click'); });
      card.addEventListener('dblclick', () => this.start());
      cards.appendChild(card);
    });
    menu.querySelectorAll('.diff button').forEach((b) => b.addEventListener('click', () => { this.difficulty = b.dataset.d; this.refreshDiff(); this.audio.unlock(); this.audio.play('click'); }));
    $('.start', menu).addEventListener('click', () => this.start());
    this.select(0);
    this.refreshDiff();

    // ---------------- HUD
    const hud = el('div', 'hud hidden');
    hud.innerHTML = `<div class="hud-cards"></div>
      <div class="top-right">
        <button class="icon-btn music-btn" title="Music">${ICONS.music}</button>
        <button class="icon-btn mute-btn" title="Sound">${ICONS.sound}</button>
        <button class="icon-btn pause-btn" title="Pause">${ICONS.pause}</button>
      </div>`;
    r.appendChild(hud);
    this.hud = hud;
    $('.pause-btn', hud).addEventListener('click', () => this.cb.onPause());
    $('.mute-btn', hud).addEventListener('click', (e) => {
      this.audio.setMuted(!this.audio.muted);
      e.currentTarget.innerHTML = this.audio.muted ? ICONS.mute : ICONS.sound;
    });
    $('.music-btn', hud).addEventListener('click', (e) => {
      this.audio.setMusic(!this.audio.musicOn);
      e.currentTarget.classList.toggle('off', !this.audio.musicOn);
    });

    this.edgeArrow = el('div', 'edge-arrow hidden', `<svg viewBox="0 0 40 40"><path d="M6 8 L36 20 L6 32 L13 20 Z" fill="currentColor" stroke="#17171c" stroke-width="3.5" stroke-linejoin="round"/></svg><span>P1</span>`);
    hud.appendChild(this.edgeArrow);
    this.announcer = el('div', 'announcer');
    r.appendChild(this.announcer);
    this.count = el('div', 'countdown');
    r.appendChild(this.count);
    this.flashEl = el('div', 'flash');
    r.appendChild(this.flashEl);

    // ---------------- pause
    const pause = el('div', 'screen overlay pause hidden');
    pause.innerHTML = `<div class="panel"><div class="panel-title">Paused</div>
      <button class="big-btn resume">Keep playing</button>
      <button class="small-btn quit">Pick a new fighter</button></div>`;
    r.appendChild(pause);
    this.pauseEl = pause;
    $('.resume', pause).addEventListener('click', () => this.cb.onResume());
    $('.quit', pause).addEventListener('click', () => this.cb.onQuit());

    // ---------------- end
    const end = el('div', 'screen overlay end hidden');
    end.innerHTML = `<div class="panel"><div class="panel-title win-title">Winner!</div>
      <div class="win-who"><img class="win-portrait" alt=""><div class="win-name"></div></div>
      <div class="win-sub"></div>
      <button class="big-btn again">Play again</button>
      <button class="small-btn menu-back">Pick a new fighter</button></div>`;
    r.appendChild(end);
    this.endEl = end;
    $('.again', end).addEventListener('click', () => this.cb.onRematch());
    $('.menu-back', end).addEventListener('click', () => this.cb.onQuit());

    // ---------------- touch controls
    if (this.isTouch) this.buildTouch();

    addEventListener('keydown', (e) => {
      if (!this.menu.classList.contains('hidden')) {
        if (e.code === 'ArrowRight' || e.code === 'KeyD') { this.select((this.selected + 1) % 4); this.audio.unlock(); this.audio.play('click'); }
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') { this.select((this.selected + 3) % 4); this.audio.unlock(); this.audio.play('click'); }
        if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); this.start(); }
      } else if (!this.endEl.classList.contains('hidden') && e.code === 'Enter') this.cb.onRematch();
    });
  }

  buildTouch() {
    const t = el('div', 'touch hidden');
    t.innerHTML = `<div class="stick-zone"><div class="stick-base"><div class="stick-knob"></div></div></div>
      <div class="btns">
        <button class="tbtn t-attack" data-b="attack">HIT</button>
        <button class="tbtn t-jump" data-b="jump">JUMP</button>
        <button class="tbtn t-p1" data-b="p1"></button>
        <button class="tbtn t-p2" data-b="p2"></button>
      </div>`;
    this.root.appendChild(t);
    this.touchEl = t;
    const zone = $('.stick-zone', t), base = $('.stick-base', t), knob = $('.stick-knob', t);
    let id = null, cx = 0, cy = 0;
    const R = 55;
    zone.addEventListener('pointerdown', (e) => {
      id = e.pointerId; zone.setPointerCapture(id);
      cx = e.clientX; cy = e.clientY;
      base.style.left = `${cx - 70}px`; base.style.top = `${cy - 70}px`;
      base.classList.add('on');
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      let dx = e.clientX - cx, dy = e.clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.input.setStick(dx / R, dy / R);
    });
    const end = (e) => { if (e.pointerId !== id) return; id = null; knob.style.transform = ''; base.classList.remove('on'); this.input.setStick(0, 0); };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    t.querySelectorAll('.tbtn').forEach((b) => {
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.classList.add('down'); this.input.touchDown(b.dataset.b); });
      const up = () => { b.classList.remove('down'); this.input.touchUp(b.dataset.b); };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
    });
  }

  select(i) {
    this.selected = i;
    this.menu.querySelectorAll('.card').forEach((c, k) => c.classList.toggle('sel', k === i));
  }
  refreshDiff() { this.menu.querySelectorAll('.diff button').forEach((b) => b.classList.toggle('on', b.dataset.d === this.difficulty)); }

  start() {
    this.audio.unlock();
    this.audio.play('click');
    this.cb.onStart(this.selected, this.difficulty);
  }

  showMenu() {
    this.menu.classList.remove('hidden');
    this.hud.classList.add('hidden');
    this.endEl.classList.add('hidden');
    this.pauseEl.classList.add('hidden');
    if (this.touchEl) this.touchEl.classList.add('hidden');
    this.announcer.innerHTML = '';
  }

  showHud(match) {
    this.menu.classList.add('hidden');
    this.endEl.classList.add('hidden');
    this.pauseEl.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.hud.querySelector('.hud-cards').classList.remove('hidden');
    if (this.touchEl) {
      this.touchEl.classList.remove('hidden');
      const p = match.player.def.powers;
      $('.t-p1', this.touchEl).innerHTML = ICONS[p[0].key];
      $('.t-p2', this.touchEl).innerHTML = ICONS[p[1].key];
    }
    const wrap = $('.hud-cards', this.hud);
    wrap.innerHTML = '';
    this.hudCards = match.fighters.map((f) => {
      const c = el('div', 'hcard' + (f.isPlayer ? ' you' : ''));
      c.style.setProperty('--c', f.def.color);
      const pi = CHARACTERS.indexOf(f.def);
      c.innerHTML = `
        ${f.isPlayer ? '<div class="you-tag">YOU</div>' : ''}
        <div class="h-port"><img src="${this.portraits[pi] || ''}" alt=""></div>
        <div class="h-body">
          <div class="h-name">${f.name}</div>
          <div class="h-dmg"><span class="num">0</span><span class="pct">%</span></div>
          <div class="h-hearts">${ICONS.heart}${ICONS.heart}${ICONS.heart}</div>
        </div>
        <div class="h-powers">
          ${f.def.powers.map((p, k) => `<div class="h-pw" title="${p.name}"><div class="h-pw-ico">${ICONS[p.key]}</div><div class="h-pw-cd"></div>${f.isPlayer && !this.isTouch ? `<div class="h-key">${k === 0 ? 'K' : 'L'}</div>` : ''}</div>`).join('')}
        </div>`;
      wrap.appendChild(c);
      return { el: c, num: $('.num', c), dmg: $('.h-dmg', c), hearts: $('.h-hearts', c), pws: [...c.querySelectorAll('.h-pw')], lastDmg: -1, lastHearts: 3, f };
    });
  }

  updateHud(match) {
    this.updateEdgeArrow(match);
    for (const h of this.hudCards) {
      const f = h.f;
      const d = Math.round(f.damage);
      if (d !== h.lastDmg) {
        h.num.textContent = d;
        // white -> yellow -> orange -> red as damage climbs
        // ink at 0%, then yellow, orange and red as the danger grows
        const stops = [[0, '#17171c'], [40, '#d8a000'], [90, '#ff6a00'], [140, '#e0102c']];
        let col = stops[0][1];
        for (const [v, c] of stops) if (d >= v) col = c;
        h.dmg.style.color = col;
        if (d > h.lastDmg && h.lastDmg >= 0) { h.dmg.classList.remove('bump'); void h.dmg.offsetWidth; h.dmg.classList.add('bump'); }
        h.lastDmg = d;
      }
      if (f.hearts !== h.lastHearts) {
        h.hearts.innerHTML = [0, 1, 2].map((i) => (i < f.hearts ? ICONS.heart : ICONS.heartEmpty)).join('');
        h.lastHearts = f.hearts;
      }
      h.el.classList.toggle('out', f.out);
      f.def.powers.forEach((p, k) => {
        const pw = h.pws[k];
        const locked = p.locked && p.locked(f);
        const cd = f.cooldowns[k] / p.cd;
        pw.classList.toggle('locked', !!locked);
        pw.classList.toggle('ready', !locked && cd <= 0);
        pw.style.setProperty('--cd', `${Math.max(0, Math.min(1, cd)) * 360}deg`);
        if (f.isPlayer && this.touchEl) {
          const b = this.touchEl.querySelector(k === 0 ? '.t-p1' : '.t-p2');
          b.style.setProperty('--cd', `${Math.max(0, Math.min(1, cd)) * 360}deg`);
          b.classList.toggle('ready', !locked && cd <= 0);
          b.classList.toggle('locked', !!locked);
        }
      });
    }
  }

  // When the player is off screen, an arrow on the edge points to them.
  updateEdgeArrow(match) {
    const f = match.player;
    const a = this.edgeArrow;
    if (!f || !f.isPlayer || f.out || f.state === 'dying' || match.phase === 'end') { a.classList.add('hidden'); return; }
    const p = f.chest().project(match.camera);
    const behind = p.z > 1;
    let x = p.x, y = p.y;
    if (behind) { x = -x; y = -y; }
    const inside = !behind && Math.abs(x) < 0.94 && Math.abs(y) < 0.9;
    if (inside) { a.classList.add('hidden'); return; }
    a.classList.remove('hidden');
    const m = Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.8, 1e-3);
    const ex = x / m, ey = y / m;
    const W = innerWidth, H = innerHeight;
    a.style.left = `${(ex * 0.5 + 0.5) * W}px`;
    a.style.top = `${(-ey * 0.5 + 0.5) * H}px`;
    a.style.color = f.def.color;
    a.querySelector('svg').style.transform = `rotate(${Math.atan2(-y, x)}rad)`;
  }

  heartLost(f) {
    const h = this.hudCards.find((x) => x.f === f);
    if (!h) return;
    h.el.classList.remove('shake'); void h.el.offsetWidth; h.el.classList.add('shake');
  }

  announce(text, color = '#ffffff') {
    const a = el('div', 'ann', text);
    a.style.setProperty('--c', color);
    this.announcer.appendChild(a);
    while (this.announcer.children.length > 3) this.announcer.firstChild.remove();
    setTimeout(() => a.classList.add('bye'), 1700);
    setTimeout(() => a.remove(), 2200);
  }

  countdown(text) {
    this.count.textContent = text;
    this.count.classList.remove('go'); void this.count.offsetWidth; this.count.classList.add('go');
    this.count.classList.toggle('fight', text === 'FIGHT!');
  }

  flash(color, t) {
    this.flashEl.style.background = color;
    this.flashEl.getAnimations().forEach((a) => a.cancel());
    this.flashEl.animate([{ opacity: 0.35 }, { opacity: 0 }], { duration: t * 1000, easing: 'ease-out', fill: 'forwards' });
  }

  confetti(color) {
    const box = document.createElement('div');
    box.className = 'confetti';
    const cols = [color, '#ffd21f', '#ffffff', '#ff4057', color];
    for (let i = 0; i < 70; i++) {
      const c = document.createElement('i');
      c.style.left = `${Math.random() * 100}%`;
      c.style.background = cols[i % cols.length];
      c.style.animationDelay = `${Math.random() * 1.2}s`;
      c.style.animationDuration = `${2.2 + Math.random() * 1.6}s`;
      c.style.setProperty('--r', `${(Math.random() - 0.5) * 1440}deg`);
      c.style.setProperty('--x', `${(Math.random() - 0.5) * 160}px`);
      box.appendChild(c);
    }
    this.root.appendChild(box);
    setTimeout(() => box.remove(), 5000);
  }

  showPause(on) { this.pauseEl.classList.toggle('hidden', !on); }

  showEnd(match) {
    const w = match.winner;
    const you = w && w.isPlayer;
    $('.win-title', this.endEl).textContent = you ? 'You win!' : w ? 'Winner!' : 'Draw!';
    $('.win-name', this.endEl).textContent = w ? w.name : '';
    $('.win-name', this.endEl).style.color = w ? w.def.color : '#fff';
    const pi = w ? CHARACTERS.indexOf(w.def) : 0;
    $('.win-portrait', this.endEl).src = this.portraits[pi] || '';
    $('.win-sub', this.endEl).textContent = you ? 'Last stick standing. Nice!' : `You were knocked out. Try again!`;
    this.endEl.classList.remove('hidden');
    this.hud.querySelector('.hud-cards').classList.add('hidden');
    this.count.classList.remove('go');
    if (w) this.confetti(w.def.color);
    if (this.touchEl) this.touchEl.classList.add('hidden');
  }
}
