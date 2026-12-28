# Stick Figure Battle Royale

A three.js browser battle game. The fighters and their powers come from drawings and
ideas by my seven year old son, so the goal is a game he loves playing, built to a
standard a professional game developer would respect. Full rules, fighters, and the
backlog are in docs/design.md. Read it before any gameplay change, and update it in
the same commit whenever a rule, number, or fighter changes.

## Commands

```bash
npm install       # install
npm run dev       # dev server, usually http://localhost:5173
npm run build     # static build into dist/
npm run preview   # serve the built dist/ locally
npm test          # rules, tuned numbers, and simulated matches, no browser needed
npm run test:browser   # plays the built game in Chrome, run npm run build first
```

There is no lint script. The tests are in `tests/`, and both kinds run on every pull request
and again before the Pages deploy. When a rule or number in docs/design.md changes, change its
test in the same commit.

Adding `?test=1` to the address stops the live loop and
exposes `window.__game`, which steps a match frame by frame. The Python Playwright
scripts in `tools/` use it to save screenshots. They need the dev server running and
Chrome at `/usr/bin/google-chrome`.

Game rules live in `src/game/` (fighters and powers in `characters.js`, match flow in
`match.js`, movement and damage in `fighter.js`, computer fighters in `ai.js`), effects in
`src/fx/`, the island in `src/world/`, and menus and HUD in `src/ui/`. A push to `main`
deploys to GitHub Pages through `.github/workflows/pages.yml`.

## Working rules

Commits and pull requests carry no co author line and no generated footer. Creating
branches, committing locally, pushing a feature branch, and opening a pull request are
fine without asking. Never merge, push to main, or force push unless I have explicitly
allowed it for that piece of work.

Every pull request body includes `Closes #N` for the issue it finishes.

Use US English spelling everywhere, including code comments and commit messages.

Verify changes by actually running the game in a browser and playing a match, not
only by reading the code. Check that it still runs well on phones.

Every fighter and stage follows the design rules in docs/design.md: one ground power
and one personal power per fighter, and every stage breaks down in its own way that
ground powers react to. Check new powers and stages against them before building.

Fighter names are working names. The designer (my son) may replace them, so keep
names easy to change in one place.

Real gamepads have not been tested yet. Only simulated controllers have. The gamepad
check overlay (backquote key, or ?pads in the address) exists for that testing.
