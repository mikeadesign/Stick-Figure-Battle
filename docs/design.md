# Stick Figure Battle Royale design

## How a match works

Four stick figures fight on a tropical island. Hits raise a fighter's damage percent,
and higher percent means bigger knockback. Getting knocked into the ocean costs one of
three hearts, and the fighter drops back in with damage reset to zero. The last fighter
standing wins. After 100 seconds of fighting the tide rises and the island shrinks, so
matches end. In 36 test matches with four computer fighters, every match ended, in about
1.5 to 3.7 minutes. Computer fighters play on Easy, Normal, or Hard. Keyboard, gamepad,
and touch all work.

## Local multiplayer

Up to four humans play on one screen. The keyboard is one player and each gamepad is
another. Touch counts as the keyboard player. The computer fills the remaining spots so
there are always four fighters. Each fighter can be picked only once. A Free for all /
Teams switch adds 2v2 play, Red against Blue, with no friendly fire from hits or any
power. A basic attack on a chained teammate frees them, and computer teammates do this
too when they are within 7 m. Powers pass through teammates and don't free them. With
one human, every controller drives that fighter.

## Fighters

Reaper is the weakest fighter until he picks up his scythe, and both of his powers are
locked without it. Chain Flip is built around two powers that hit a big area. Both come
from my son's character sheets. Blaze (fireball, flame rocket) and Zip (lightning dash,
thunder clap) were added so a match has four fighters. All names are working names. They
are set in `src/game/characters.js`, except that the scythe pickup message in
`src/game/match.js` has the name Reaper typed into it.

Ground Smash (Reaper): the scythe slams down and the ground opens in a ring around him
while he stays standing on a rock pillar. The result is random and is rolled when the
scythe lands, about half a second before the hole opens: 22 percent strong, where anyone
in the hole loses all three hearts, and 78 percent weak, where they lose one heart. The
cracks are red for strong and orange for weak. After a weak smash, a fighter who was
standing on the ground pops up and lands about 1 m from where they fell in. Only a
fighter caught just above the ground is flung across the island. The hole stays dangerous
for almost 3 seconds, so jumping straight up isn't enough. Jumping out of the ring as it
opens avoids it.

Swing Shield (Reaper): lasts 3.2 seconds, covers the front only, and blocks melee,
fireballs, Flame Rocket, Lightning Dash, and Thunder Clap. It does not block Backflip
Quake. A blocked fighter is pushed back, except by a blocked fireball. It looks like a
wall of tentacles.

Scythe: first appears about 3.5 seconds into the fight, at least 5 m away from the
Reaper. It lasts 20 seconds once he picks it up, and is gone when he loses a heart. The
next one appears about 6 seconds after that.

Backflip Quake (Chain Flip): when he lands, every enemy on the ground is dizzy for 1.1
seconds, anywhere on the island, and anyone on the ground within 5.5 m takes 7 percent
damage. Fighters in the air are safe, and Chain Flip can't hurt himself.

Chain Slam (Chain Flip): a trap, not a damage power. A tap slams the chain close, and
that pull lasts 2.2 seconds and can trap Chain Flip himself. A hold aims a throw up to
11 m away. He stands still holding the chain for about 3 seconds, but the pull at the
landing spot doesn't stop when he moves again. The chain stays attached and the pull stays
on, with no swirl drawn on the ground, until his next Chain Slam or the end of the match. Trapped fighters stay stuck for 2.6 seconds and lose no hearts. A
hit frees them. After escaping, a fighter can't be trapped again for 3 seconds.

## Backlog, in order

1. Telegraph the Ground Smash roll. Keep the odds, but roll before the smash. On a
strong roll the scythe glows red with a sound cue for about half a second before the
cracks open. The weak roll gets no glow or a calmer color. Done when a strong roll is
always visibly and audibly warned, the odds are unchanged, and computer fighters react
to the warning on Normal and Hard.

2. Catch up power cards between rounds. Losers of a round pick an upgrade card, so a
seven year old playing his dad stays in it. Needs a multi round match first. Open
questions: best of three or first to a set number of wins, who picks, how many cards
are offered (three suggested), whether cards last the whole match, and how computer
fighters pick. Done when multi round matches exist, losers pick cards between rounds,
picks visibly change play, and team mode handles it sensibly.

3. Make the drawings the art style. A pencil line look on fighters, paper texture in
menus and HUD, and the original sketch on each fighter's select card. Prototype on one
fighter first. Stretch goal: turn a photographed sketch into a skin or weapon. The
original sketches need to be supplied as image files. Done when the game reads as hand
drawn at a glance and still performs well on phones.

Not planned for now: online play, coin or upgrade grinds, and more fighters before the
current four feel clearly distinct.

Still open: test real controllers with the gamepad check overlay and add a mapping for
any controller whose buttons don't match.
