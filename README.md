# Stick Figure Battle Royale

A 3D stick figure brawler that runs in the browser, built with three.js. Pick one of six fighters with super powers and battle three others on a tropical island until one is left standing. The idea, Reaper, Chain Flip, Bomby, and the mystery fighter come from a 7 year old game designer.

## Play

```bash
npm install
npm run dev
```

Open the address Vite prints (usually http://localhost:5173). `npm run build` writes a static build to `dist/` that can be hosted anywhere, including GitHub Pages (see below).

### Controls

| Action | Keyboard | Gamepad | Touch |
| --- | --- | --- | --- |
| Move | WASD or arrow keys | Left stick | Drag anywhere on the left half |
| Jump (press again in the air to flip) | Space | A | JUMP |
| Attack (tap for a punch, punch, kick combo) | J or Z | X | HIT |
| Power 1 | K or X | Y or LB | top button |
| Power 2 (hold to aim the chain) | L or C | B or RB | second button |
| Pause | Esc or P | Start | pause button |

### Playing together

Up to four people can play on one screen, with the computer filling any empty spots so there are always four fighters. The keyboard is one player, and every gamepad can be another.

On the fighter select screen, press A on a gamepad to join. Move left and right to choose a fighter, press A to lock it in, and press B to change your mind (B again leaves). Each fighter can only be picked once. The keyboard player picks by clicking a card or with the arrow keys. When everyone is locked in, press Start or click FIGHT.

**Free for all** is everyone against everyone. The results show up once every human is out.

**Teams** is two against two, Red against Blue. The first two players start on Red. Press X on a gamepad, or click the team button, to switch sides (a team can hold two people at most, and the computer fills the rest). Teammates can't hurt each other with hits or powers, rockets fly right through them, and hitting a teammate who is wrapped in chains breaks them free. Computer teammates will come and free you too. A team wins when both of the other team's fighters are out.

When one person plays alone, the keyboard and every connected gamepad all control the same fighter, so it doesn't matter which controller they pick up. Start pauses and A resumes; on the results screen A plays again and B goes back to fighter select.

### Checking a controller

Press the backquote key (`, above Tab) to open the gamepad check, or add `?pads` to the address to open it on load. It lists every controller the browser sees with its name, who it belongs to right now, each button by number (lit while held, with what the game uses it for) and the stick values. A green "Standard layout" line means the buttons should match the labels. An orange "Unknown layout" line means the browser didn't recognize the controller, so press each button and compare the number that lights up with the key at the bottom. If they don't match, that controller needs its own mapping. Browsers hide controllers until a button is pressed, so press one if the list is empty.

## How a match works

Everyone starts with 3 hearts. Hits raise your damage percent, and the higher it gets the farther you fly when you're hit. Get knocked into the ocean and you lose a heart, then drop back in from the sky. The last fighter with hearts wins. After about 100 seconds the tide starts rising and the island shrinks, so every match ends.

## The fighters

**Reaper.** The weakest fighter. With bare fists he barely hurts anyone. A glowing scythe appears somewhere on the island, and only he can pick it up. With it he unlocks:
- *Ground Smash.* Cracks spread out from him in every direction and the ground opens into a pit around him while he stands on a pillar of rock. The result is random. Orange cracks mean a weak smash: anyone who falls in loses a heart and gets flung far across the island. Red cracks mean a strong smash: anyone who falls in is out. Get out of the ring as it opens to save yourself. Jumping in place is not enough.
- *Swing Shield.* He swings the scythe and a wall of tentacles rises in front of him and blocks punches, dashes, and rockets from the front. It can't stop a power that comes through the ground.

The scythe crumbles after 20 seconds, or when he loses a heart, and a new one appears later.

**Chain Flip.**
- *Backflip Quake.* A huge backflip, and when he lands the whole island shakes. Everyone standing on the ground gets dizzy, and anyone close takes damage. Fighters in the air when he lands are safe.
- *Chain Slam.* Tap to slam the chain down right in front of him. The pull is strong enough to suck him in too, so it's risky. Hold to aim and throw the chain far away. He holds on to it, and the spot where it lands pulls everyone in and wraps them in chains. Being trapped doesn't cost hearts, but trapped fighters can't move until the chains break, and a hit breaks them.

**Blaze.** *Fireball* bursts out all around him, tears open the ground in front of him, and leaves the ground burning for a while. Jump to avoid the crack, and get off the burning ground. *Flame Rocket* throws a rocket straight ahead.

**Zip.** The fastest fighter. *Lightning Dash* zaps him forward and shocks anyone in the way. *Thunder Clap* sends a long, thin crack through the ground in front of him. Jump over it or step aside.

**Bomby.** His head is a bomb with a lit fuse. *Bouncing Bomb* skips a flat bomb along the ground, and nobody knows if it will skip 3, 4, or 5 times before it blows a hole. *Chasing Bomb* follows the closest enemy for 3 seconds. Outrun it, or block it with Swing Shield.

**???** Nobody knows his name. *Head Slam* arcs his head up high and smashes a hole in the ground in front of him, while his long arms drag enemies into it. Jump to save yourself. *Sniff Bite* links him to the closest enemy with a scent trail, and then his neck shoots out and he bites. Step aside when the trail turns red, or block it with Swing Shield.

## Design calls made for the open questions

The character sheets left some questions open. These are the answers the game uses for now. They're easy to change in `src/game/characters.js`.

- **Ground Smash odds:** 22 percent strong, 78 percent weak. Hole radius is about 3.9 m. The Reaper is never caught by his own smash.
- **Swing Shield:** lasts 3.2 seconds, covers the front arc only, and pushes melee attackers back. Ground powers go through it.
- **Scythe:** spawns away from the Reaper, lasts 20 seconds, and drops when he loses a heart.
- **Backflip Quake:** dizzies everyone on the ground for 1.1 seconds and does 7 percent damage within 5.5 m. He can't hurt himself with it.
- **Chain Slam:** trapped fighters stay stuck for 2.6 seconds. A hit from anyone frees them with extra knockback. After escaping, a fighter can't be trapped again for 3 seconds. A close slam can trap Chain Flip himself after a short delay. The thrown chain reaches up to 11 m.
- **Cooldowns:** Ground Smash 10 s, Swing Shield 7 s, Backflip Quake 8 s, Chain Slam 7 s, Fireball 8 s, Flame Rocket 5 s, Lightning Dash 3.2 s, Thunder Clap 8 s, Bouncing Bomb 8 s, Chasing Bomb 5 s, Head Slam 8 s, Sniff Bite 4 s.

## How it's built

Everything is generated in code. There are no models, textures, or sound files.

- `src/world/` holds the island heightfield, water, sky, clouds, trees, grass and rocks. The water shader reads the island's height and shoreline distance from a data texture, so the shallow color, the caustics and the foam rolling onto the sand all follow the real coastline.
- `src/game/rig.js` defines the stick figure as a joint hierarchy with capsule limbs. `poses.js` defines poses as sets of joint angles and keyframed attacks. `fighter.js` handles movement, knockback, ring outs and animation blending. `characters.js` has the six fighters and their powers, `bombs.js` has Bomby's bombs, `mystery.js` has the mystery fighter's slam and bite, and `ai.js` has the computer opponents.
- `src/fx/` holds particles and power effects. The Ground Smash pit uses a stencil mask so the hole looks cut into the island with dirt walls going down, and the fighters who fall in are drawn inside it.
- `src/audio.js` synthesizes every sound and the music loop with Web Audio.
- `tools/` has Playwright scripts that step the game frame by frame in headless Chrome and save screenshots. They're used for visual checks (`?test=1` turns off the live loop and exposes `window.__game`).

## Hosting on GitHub Pages

The workflow in `.github/workflows/pages.yml` builds and deploys on every push to `main`. Turn it on once under the repository's Settings, Pages, Source: GitHub Actions.
