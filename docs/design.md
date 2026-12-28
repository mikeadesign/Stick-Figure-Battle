# Stick Figure Battle Royale design

## How a match works

Four stick figures fight on a tropical island. Hits raise a fighter's damage percent,
and higher percent means bigger knockback. Getting knocked into the ocean costs one of
three hearts, and the fighter drops back in with damage reset to zero. The last fighter
standing wins. After 100 seconds of fighting the tide rises and the island shrinks, so
matches end. In 36 free for all test matches with four computer fighters, all ended in about
0.9 to 3.5 minutes. Computer fighters play on Easy, Normal, or Hard. Keyboard, gamepad,
and touch all work.

Walking never takes a fighter off dry land into the sea. A fighter who ends up in the
shallows, from a hit or from the rising tide, can always wade back toward land, and can't
wade out past the waterline.

## Local multiplayer

Up to four humans play on one screen. The keyboard is one player and each gamepad is
another. Touch counts as the keyboard player. The computer fills the remaining spots so
there are always four fighters. Each fighter can be picked only once. A Free for all /
Teams switch adds 2v2 play, Red against Blue, with no friendly fire from hits or any
power. Only a basic attack frees a chained teammate. Powers pass through teammates and
don't free them. A computer fighter within 7 m drops what it is doing to run over and hit
a chained teammate free, and notices sooner on Normal and Hard. It can get chained itself
if the pull is still on. With one human, every controller drives that fighter.

## Design rules

The core idea is that the ground is part of the fight.

Every fighter has one ground power that changes or shakes the ground, and one personal
power that is their own trick. Reaper: Ground Smash (ground), Swing Shield (personal).
Chain Flip: Backflip Quake (ground), Chain Slam (personal). New fighters are designed by
answering two questions: what does he do to the ground, and what is his special trick?

Every stage has its own way of breaking down so matches end, and ground powers react to
the stage. The island sinks as the tide rises. The volcano is the next planned stage:
rising lava, Ground Smash holes that open into lava, and Backflip Quake setting off small
eruptions.

Check every new power and stage against these rules before building it.

## Fighters

Reaper is the weakest fighter until he picks up his scythe, and both of his powers are
locked without it. Chain Flip is built around two powers that hit a big area. Both come
from my son's character sheets. Blaze (fireball, flame rocket) and Zip (lightning dash,
thunder clap) were added so a match has four fighters. They don't follow the ground power
rule yet and will be redesigned once my son has weighed in, along with any new fighters
he has drawn. All names are working names, and each one is set in one place, the `name`
field in `src/game/characters.js`.

Ground Smash (Reaper): the scythe slams down and the ground opens in a ring around him
while he stays standing on a rock pillar. The result is random and is rolled when the
scythe lands, about half a second before the hole opens: 22 percent strong, where anyone
in the hole loses all three hearts, and 78 percent weak, where they lose one heart and
get flung across the island, landing at least 11 m from the hole. The cracks are red for
strong and orange for weak. You avoid it by getting out of the ring, not by jumping in
place, because the hole stays open for almost 3 seconds.

Swing Shield (Reaper): lasts 3.2 seconds, covers the front only, and blocks every hit
from the front except Backflip Quake. That includes melee, fireballs, Flame Rocket,
Lightning Dash, and Thunder Clap. A blocked fighter is pushed back, except by a blocked fireball. It looks like a
wall of tentacles.

Scythe: first appears about 3.5 seconds into the fight, at least 5 m away from the
Reaper. It lasts 20 seconds once he picks it up, and is gone when he loses a heart. The
next one appears about 6 seconds after that.

Backflip Quake (Chain Flip): when he lands, every enemy on the ground is dizzy for 1.1
seconds, anywhere on the island, and anyone on the ground within 5.5 m takes 7 percent
damage. Fighters in the air are safe, and Chain Flip can't hurt himself.

Chain Slam (Chain Flip): a trap, not a damage power. A tap slams the chain close, and
that pull lasts 2.2 seconds and can trap Chain Flip himself. A hold aims a throw up to
11 m away. The pull where it lands lasts 2.6 seconds, and he stands still holding the
chain until it ends. The 2.2 second close pull and the 2.6 second thrown pull are
different on purpose. Trapped fighters stay stuck for 2.6 seconds and lose no hearts. A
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
