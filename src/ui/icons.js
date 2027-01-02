// Small inline SVG icons for powers and HUD. Drawn in the same ink style as
// the fighters: thick dark strokes with a single accent color.

const wrap = (inner, vb = '0 0 48 48') => `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="#17171c" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

export const ICONS = {
  smash: wrap(`<path d="M24 6v12M10 14l7 8M38 14l-7 8"/><path d="M6 36l9-4 4 6 5-8 5 8 4-6 9 4" /><path d="M8 42h32" stroke-width="4"/>`),
  shield: wrap(`<path d="M12 42c-4-10 6-14 2-26M22 42c-3-12 7-16 3-30M32 42c-3-10 6-13 2-24M40 40c-2-8 4-10 1-18" stroke="#7b3fe4" stroke-width="4"/>`),
  quake: wrap(`<path d="M34 12a12 12 0 1 0 2 14"/><path d="M36 6v8h-8"/><path d="M6 40l6-4 6 4 6-4 6 4 6-4 6 4"/>`),
  chain: wrap(`<rect x="6" y="18" width="18" height="12" rx="6"/><rect x="24" y="18" width="18" height="12" rx="6"/><path d="M18 24h12"/>`),
  fire: wrap(`<path d="M24 42c-8 0-13-6-12-13 1-6 6-8 6-15 5 3 7 7 7 11 2-2 3-4 3-7 5 4 8 9 7 14-1 6-5 10-11 10z" fill="#ff7a1a"/><path d="M24 42c-3 0-5-2-5-5 0-3 3-4 3-7 3 2 6 4 6 7s-2 5-4 5z" fill="#ffe08a"/>`),
  rocket: wrap(`<path d="M24 4c7 6 9 16 6 26h-12C15 20 17 10 24 4z" fill="#ffffff"/><circle cx="24" cy="17" r="3.5"/><path d="M18 30l-5 6 7-1M30 30l5 6-7-1"/><path d="M20 36c0 4 2 7 4 9 2-2 4-5 4-9" fill="#ff7a1a" stroke="#ff7a1a"/>`),
  dash: wrap(`<path d="M28 4L12 26h11l-4 18 17-24H25z" fill="#ffd21f"/>`),
  clap: wrap(`<path d="M24 6v8M10 10l5 6M38 10l-5 6"/><path d="M14 44c-4-6-4-14 2-20l8-6 8 6c6 6 6 14 2 20z" fill="#bff4ff"/><path d="M24 18v24"/>`),
  mine: wrap(`<path d="M5 36l5-4 4 4M20 36l4-4 5 4" stroke-width="2.5"/><ellipse cx="29" cy="20" rx="15" ry="6.5" fill="#6b7280"/><path d="M22 15c0-5 14-5 14 0" fill="#ff4057"/><path d="M4 14h6M2 21h7" stroke-width="2.5"/>`),
  bomb: wrap(`<circle cx="21" cy="29" r="13" fill="#fff"/><path d="M29 19c2-6 5-8 10-9"/><path d="M41 4l1 5 4 2-4 2-1 5-3-4-4 0 3-4-2-4 4 1z" fill="#ff7a1a" stroke-width="2"/><path d="M15 27c-2-6 14-6 12 0M19 27v8M23 27v8" stroke-width="2.5"/>`),
  headslam: wrap(`<path d="M9 36C6 12 30 2 35 20" stroke-width="4"/><ellipse cx="35" cy="26" rx="7.5" ry="9" fill="#fff"/><path d="M29 28l3-3 3 4 3-4 3 3" stroke-width="2.5"/><path d="M19 43l6-5 4 4 6-4 5 4 5-4"/>`),
  sniffbite: wrap(`<path d="M5 24c4-7 7 7 11 0" stroke="#5aa832" stroke-width="4"/><path d="M19 15c8-8 20-7 25 2l-5 6-4-5-4 6-4-6-4 5z" fill="#fff"/><path d="M19 34c8 8 20 7 25-2l-5-5-4 5-4-6-4 6-4-5z" fill="#fff"/>`),
  heart: `<svg viewBox="0 0 32 30" xmlns="http://www.w3.org/2000/svg"><path d="M16 28C6 20 2 14 2 9a7 7 0 0 1 14-2 7 7 0 0 1 14 2c0 5-4 11-14 19z" fill="#ff4057" stroke="#17171c" stroke-width="3" stroke-linejoin="round"/><path d="M8 8a3 3 0 0 1 4-2" stroke="#fff" stroke-width="2.5" stroke-linecap="round" fill="none" opacity=".8"/></svg>`,
  heartEmpty: `<svg viewBox="0 0 32 30" xmlns="http://www.w3.org/2000/svg"><path d="M16 28C6 20 2 14 2 9a7 7 0 0 1 14-2 7 7 0 0 1 14 2c0 5-4 11-14 19z" fill="#d6d2c8" stroke="#17171c" stroke-width="3" stroke-linejoin="round" opacity=".55"/><path d="M16 7l-3 7 5 3-3 7" stroke="#17171c" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity=".55"/></svg>`,
  lock: wrap(`<rect x="12" y="22" width="24" height="18" rx="3" fill="#d6d2c8"/><path d="M17 22v-6a7 7 0 0 1 14 0v6"/>`),
  sound: wrap(`<path d="M8 19h7l9-8v26l-9-8H8z" fill="#fff"/><path d="M31 17c3 4 3 10 0 14M36 12c6 7 6 17 0 24"/>`),
  mute: wrap(`<path d="M8 19h7l9-8v26l-9-8H8z" fill="#fff"/><path d="M32 18l10 12M42 18L32 30"/>`),
  pause: wrap(`<path d="M17 12v24M31 12v24" stroke-width="6"/>`),
  music: wrap(`<path d="M18 36V12l20-4v24"/><circle cx="13" cy="36" r="5" fill="#fff"/><circle cx="33" cy="32" r="5" fill="#fff"/>`),
};
