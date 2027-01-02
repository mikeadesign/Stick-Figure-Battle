import { expect, test } from '@playwright/test';

// Any error in the console, crash in the code, or missing file fails the test.
const errors = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(`crash: ${e.message}`));
  page.on('console', (m) => {
    // the game has no tab icon, and Chrome complains about that on its own
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(`console: ${m.text()} ${m.location().url}`);
  });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()}: ${r.url()}`); });
});
test.afterEach(() => { expect(errors).toEqual([]); });

const matchClock = (page) => page.evaluate(() => window.__game.match.time);

// The page running on its own, as a player gets it. q=low is the phone picture
// quality, which a machine without a graphics card can keep up with.
test('loads, starts a match from the menu, takes the keyboard, and pauses', async ({ page }) => {
  await page.goto('/?q=low');
  await page.getByRole('button', { name: 'FIGHT!' }).click();
  await expect(page.locator('.hud-cards')).toBeVisible();
  await page.waitForFunction(() => window.__game.match.phase === 'fight');

  // a computer fighter can knock the player around, so clear them out first
  await page.evaluate(() => { for (const f of window.__game.match.fighters) f.ai = null; });
  await page.waitForFunction(() => { const f = window.__game.match.player; return f.state === 'normal' && f.onGround; });
  const startX = await page.evaluate(() => window.__game.match.player.pos.x);
  await page.keyboard.down('KeyD');
  await page.waitForFunction((x) => window.__game.match.player.pos.x > x + 1, startX);
  await page.keyboard.up('KeyD');

  await page.keyboard.press('Escape');
  await expect(page.getByText('Paused')).toBeVisible();
  const stopped = await matchClock(page);
  await page.waitForTimeout(300);
  expect(await matchClock(page)).toBe(stopped);
  await page.getByRole('button', { name: 'Keep playing' }).click();
  await page.waitForFunction((t) => window.__game.match.time > t, stopped);
});

// ?test=1 lets the test step the clock, so whole matches take seconds. A
// computer brain plays the human's fighter.
test('plays a match to the end, then a rematch', async ({ page }) => {
  const playToEnd = () => page.evaluate(() => {
    const { match: m, AI, step, stage } = window.__game;
    const brain = new AI(m.player, m, 'hard');
    for (let i = 0; m.phase !== 'end' && i < 5 * 60 * 60; i++) {
      step(1, 1 / 60, () => (m.phase === 'fight' ? brain.think(1 / 60) : {}));
      if (i % 300 === 0) stage.render();
    }
    step(200); // the results show up a moment after the last knockout
    stage.render();
    return m.phase;
  });

  await page.goto('/?test=1&q=low');
  await page.getByRole('button', { name: 'FIGHT!' }).click();
  expect(await playToEnd()).toBe('end');

  const again = page.getByRole('button', { name: 'Play again' });
  await expect(again).toBeVisible();
  await again.click();
  await expect(again).toBeHidden();
  expect(await page.evaluate(() => window.__game.match.fighters.map((f) => f.hearts))).toEqual([3, 3, 3, 3]);
  expect(await playToEnd()).toBe('end');
  await expect(again).toBeVisible();
});

// The smallest phones held sideways. Clicking alone would not catch a button
// below the edge, because Playwright scrolls to it in ways a player can't.
test('FIGHT can be reached on a 640 by 360 phone', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/?test=1&q=low&touch');
  const fight = page.getByRole('button', { name: 'FIGHT!' });
  await expect(fight).toBeInViewport({ ratio: 1 });

  // team mode adds the player strip, which leaves a little to scroll
  await page.getByRole('button', { name: 'Teams' }).click();
  await page.mouse.move(320, 180);
  await page.mouse.wheel(0, 400);
  await expect(fight).toBeInViewport({ ratio: 1 });
  await fight.click();
  await expect(page.locator('.hud-cards')).toBeVisible();
});

test('Bomby can be picked in Free for all and in Teams', async ({ page }) => {
  await page.goto('/?test=1&q=low');
  await expect(page.locator('.card')).toHaveCount(6);
  for (const mode of ['Free for all', 'Teams']) {
    if (mode === 'Teams') await page.goto('/?test=1&q=low');
    await page.locator('.card', { hasText: 'Bomby' }).click();
    await page.getByRole('button', { name: mode }).click();
    await page.getByRole('button', { name: 'FIGHT!' }).click();
    await expect(page.locator('.hud-cards')).toBeVisible();
    const match = await page.evaluate(() => {
      const { match: m, step, stage } = window.__game;
      const used = new Set();
      m.fighters.forEach((f) => { if (f !== m.player) f.ai = null; });
      // press both powers and watch his bombs through to the hole
      for (let i = 0; i < 60 * 14; i++) {
        step(1, 1 / 60, () => ({ p1: i % 240 === 0, p2: i % 240 === 120 }));
        if (m.bombs.length) used.add('skipping bomb');
        if (m.holes.length) used.add('hole');
        if (m.projectiles.length) used.add('chasing bomb');
        if (i % 60 === 0) stage.render();
      }
      return { player: m.player.def.id, fighters: new Set(m.fighters.map((f) => f.def.id)).size, teams: !!m.teams, used: [...used].sort() };
    });
    expect(match).toEqual({ player: 'bomby', fighters: 4, teams: mode === 'Teams', used: ['chasing bomb', 'hole', 'skipping bomb'] });
  }
});

test('the mystery fighter can be picked, and both of his powers work', async ({ page }) => {
  await page.goto('/?test=1&q=low');
  const card = page.locator('.card', { hasText: '???' });
  await expect(card).toContainText('Unknown');
  await expect(card).toContainText('No one knows his name');
  await card.click();
  await page.getByRole('button', { name: 'FIGHT!' }).click();
  await expect(page.locator('.hud-cards')).toContainText('???');
  const match = await page.evaluate(() => {
    const { match: m, step, stage } = window.__game;
    const used = new Set(), f = m.player, o = m.fighters[1];
    // the other two wait out of his reach, or he would smell them first
    m.fighters.forEach((x, i) => { if (x !== f) x.ai = null; if (i > 1) x.pos.set(9, m.terrain.heightAt(9, 0), 0); });
    m.colliders = [];
    for (let i = 0; i < 60 * 10; i++) {
      // keep one enemy in front of him
      if (i % 240 === 0 || i % 240 === 120) {
        f.pos.set(-3, m.terrain.heightAt(-3, 0), 0); f.yaw = f.targetYaw = Math.PI / 2;
        o.pos.set(0, m.terrain.heightAt(0, 0), 0); o.vel.set(0, 0, 0); o.state = 'normal';
      }
      const was = o.damage;
      step(1, 1 / 60, () => ({ p1: i % 240 === 0, p2: i % 240 === 120 }));
      if (m.cracks.length) used.add('head slam');
      if (m.bites.length) used.add('bite');
      if (o.damage - was === 14) used.add('slam hit');
      if (o.damage - was === 10) used.add('bite hit');
      if (i % 20 === 0) stage.render();
    }
    return { player: f.def.id, fighters: new Set(m.fighters.map((x) => x.def.id)).size, used: [...used].sort() };
  });
  expect(match).toEqual({ player: 'mystery', fighters: 4, used: ['bite', 'bite hit', 'head slam', 'slam hit'] });
});
