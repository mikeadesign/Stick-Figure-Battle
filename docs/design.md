# Stick Figure Battle Royale design

## How a match works

Four stick figures fight on a tropical island. Hits raise a fighter's damage percent,
and higher percent means bigger knockback. Getting knocked into the ocean costs one of
three hearts, and the fighter drops back in with damage reset to zero. The last fighter
standing wins. After 100 seconds of fighting the tide rises and the island shrinks, so
matches end. In 100 free for all test matches with four computer fighters, all ended in about
0.3 to 3.6 minutes. Computer fighters play on Easy, Normal, or Hard. Keyboard, gamepad,
and touch all work.

Walking never takes a fighter off dry land into the sea. A fighter who ends up in the
shallows, from a hit or from the rising tide, can always wade back toward land, and can't
wade out past the waterline.

## Local multiplayer

Up to four humans play on one screen. The keyboard is one player and each gamepad is
another. Touch counts as the keyboard player. The computer fills the remaining spots so
there are always four fighters. There are six to pick from, so two sit out each match.
Each fighter can be picked only once, and the computer's fighters are drawn at random from
the ones nobody picked. A Free for all /
Teams switch adds 2v2 play, Red against Blue, with no friendly fire from hits or any
power. Only a basic attack frees a chained teammate. Powers pass through teammates and
don't free them. A computer fighter within 7 m drops what it is doing to run over and hit
a chained teammate free, and notices sooner on Normal and Hard. It can get chained itself
if the pull is still on. With one human, every controller drives that fighter.

## Design rules

The core idea is that the ground is part of the fight.

Every fighter has one ground power that changes or shakes the ground, and one personal
power that is their own trick. Reaper: Ground Smash (ground), Swing Shield (personal).
Chain Flip: Backflip Quake (ground), Chain Slam (personal). Zip: Thunder Clap (ground),
Lightning Dash (personal). Blaze: Fireball (ground), Flame Rocket (personal). Bomby:
Bouncing Bomb (ground), Chasing Bomb (personal). The mystery fighter: Head Slam (ground),
Sniff Bite (personal). New fighters are designed by answering two questions: what does he
do to the ground, and what is his special trick?

Every stage has its own way of breaking down so matches end, and ground powers react to
the stage. The island sinks as the tide rises. The volcano is the next planned stage:
rising lava, Ground Smash holes that open into lava, and Backflip Quake setting off small
eruptions.

Check every new power and stage against these rules before building it.

## Fighters

Reaper is the weakest fighter until he picks up his scythe, and both of his powers are
locked without it. Chain Flip is built around two powers that hit a big area. Both come
from my son's character sheets. Blaze and Zip were added so a match has four fighters. Zip
cracks the ground far away in a thin line, and Blaze burns it close by and all around him.
Bomby comes from my son's character sheet too, and is the fifth fighter. His head is a round
bomb with a lit fuse on top, and a big X crosses out his face. He has a thick dark body and
legs, and long thin arms that curve up at the ends. Both of his bombs carry the mushroom
cloud from the drawing. The mystery fighter is the sixth, and also comes from my son's drawing,
`art/sketches/mystery.jpg`. Nobody knows his name, on purpose, so the game shows ??? and his
card calls him unknown.
All names are working names, and each one is set in one place, the `name`
field in `src/game/characters.js`. The mystery fighter's `title`, right beside it, is the line
that says nobody knows his name, so change both if he ever gets one.

Both original fighters are drawn from the sketches in `art/sketches/`. How a fighter is
drawn doesn't change how it plays: hits are measured on joints kept apart from the drawn ones,
so Reaper's longer legs or a tucked pose don't move a hitbox. Bomby's and the mystery
fighter's long arms and legs are the exception, and their punches and kicks reach as far as
they look.

Reaper's look: a ghostly cape of dark purple tentacles hangs from his shoulders, partly
see through, with soft edges and a faint glow. He always wears it, with or without the
scythe. It sways when he stands still and streams behind him when he runs or jumps. His
legs are long, curved tubes that stay a little bent, and the rest of him is thin and weak.
The scythe blade is a sharp crescent that hooks back at the tip.

Chain Flip's look: a thick chain is wrapped in loops around his chest and waist, with a length
hanging down one side. It is the same chain in both powers, and it moves differently in each
so they are easy to tell apart. During Backflip Quake he curls into a tight ball and the loose
end streams off him in a rising spiral, then settles back when he lands. For Chain Slam it
unwinds and shoots from his body to the target in a straight line, for a tap and a hold. The
chain also shows the Chain Slam cooldown: it lies loose around his legs, winds back up from
the chest down, and is only fully wrapped when Chain Slam is ready.

The mystery fighter's look: an egg shaped green head with a wide mouth of jagged teeth and no
eyes, a hooded cloak, a thin dark body, long legs, and very long arms that reach out in front
of him. The hood is soft cloth with a deep opening that never covers his face or teeth. The
cloak hangs from his shoulders over his back and sides, sways when he stands, and trails when
he runs or jumps. It is solid charcoal cloth with a slight green tint at the plain edges. It
never glows, shows through, or splits into tentacles, so he can't be mistaken for the Reaper.
It ends above his knees and stays open in front, so his arms and legs are easy to see. His neck
and arms stretch for his powers and snap back afterward. The hood goes with his head and the
cloak stays on his shoulders, so the stretched neck shows between them. In Head Slam the head goes up and over in an arc, and in Sniff Bite it goes out in a
flat straight line, so the two are easy to tell apart.

Ground Smash (Reaper): the scythe slams down and the ground opens in a ring around him
while he stays standing on a rock pillar. The result is random and is rolled the moment
the smash starts: 22 percent strong, where anyone in the hole loses all three hearts, and
78 percent weak, where they lose one heart and get flung across the island, landing at
least 11 m from the hole. A strong roll gives a warning for 0.5 seconds before the cracks
open: the whole scythe turns red and three rising alarm beeps play. A weak roll keeps its
normal look and only makes a soft whoosh. The hole opens about half a second after the
cracks, so there is about 1 second to get out. The warning time is `SMASH_WARNING` in
`src/game/characters.js`, and it sets the windup of both rolls. Hitting the Reaper before
the scythe lands stops the smash. The cracks are red for strong and orange for weak. You
avoid it by getting out of the ring, not by jumping in place, because the hole stays open
for almost 3 seconds.

Computer fighters react to the strong warning by running out of the ring, and jump if the
hole is about to catch them. Easy notices 10 percent of the time, Normal 60 percent, and
Hard 95 percent, and Hard is the fastest to react. One that notices also waits for the
hole to close before chasing or dashing across it. One that is stuck in place, such as
Chain Flip holding a thrown chain, still gets caught.

Swing Shield (Reaper): lasts 3.2 seconds and covers the front only. It stops things that
come at him, not the ground under him. From the front it blocks projectiles and physical
hits: melee, Flame Rocket, Lightning Dash, Chasing Bomb, and Sniff Bite. It never blocks a
ground power, so Ground Smash, Backflip Quake, Thunder Clap, Fireball, Bouncing Bomb, and Head
Slam all go through, burning ground included. A blocked fighter is pushed back, except by a blocked Flame Rocket. The wall
is made of his own cape: the tentacles sweep over his shoulders and around his sides, weave
into a wavy wall in front of him, and flow back into the cape when it ends.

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

Thunder Clap (Zip): he claps, and 0.4 seconds later a thin crack shoots through the ground
straight ahead, in the direction he faces. It is 14 m long and 1.2 m wide, takes half a
second to run its full length, and stops at the water. Enemies standing on that line as it
goes by take 14 percent damage. Fighters in the air are safe, and so is anyone who steps on
it afterward. A hit before the clap lands stops it. Cooldown 8 seconds.

Lightning Dash (Zip): he zaps up to 7 m forward and shocks anyone in the way for 8 percent.
Cooldown 3.2 seconds. The dash never takes him into the sea. It stops at the water's edge, and if
he starts it in the air over the water it carries him to land, or leaves him in the air if none
is in reach. The length is `DASH_LENGTH` in `src/game/characters.js`.

Fireball (Blaze): after 0.4 seconds fire bursts out around him. Every enemy within 3.4 m
takes 7 percent damage, in the air too. At the same moment a short, wide crack opens right
in front of him, 4.5 m long and 2.4 m wide, and enemies standing on it take 14 percent
instead of the burst's 7. Fighters in the air are safe from the crack. The burst leaves the
ground burning in the same 3.4 m circle for 4 seconds. Enemies standing on it take 2
percent every half second until it fades or they leave. It doesn't knock them around or
break chains, and fighters in the air don't take it. A hit before the burst stops all of
it. Cooldown 8 seconds.

Flame Rocket (Blaze): a rocket thrown straight ahead. It flies up to 13 m and does 9
percent damage. Cooldown 7 seconds. The numbers are `FLAME_ROCKET` in `src/game/characters.js`.

Neither Thunder Clap nor Fireball hurts teammates, the burning ground included. Their
numbers are `THUNDER_CLAP` and `FIREBALL` in `src/game/characters.js`.

Bouncing Bomb (Bomby): he throws a flat, round bomb that looks like a land mine and spins
like a frisbee. It skips low along the ground, straight where he aims it, with no steering,
and holding the button changes nothing. It skips 3, 4, or 5 times, each as likely as the
others, and every skip is 2.5 m, so the hole opens 7.5, 10, or 12.5 m away. Each skip leaves
a small crack that does no damage. After the last skip its light turns solid red for 0.3
seconds, then it blows a hole 2.5 m in every direction. Only the hole does damage: 14
percent, once per fighter, with a shove away from it and no heart lost. The hole stays open
for 1.5 seconds. Fighters in the air are safe from the blast, but coming down in the open
hole still hurts. The bomb never hits anyone. It passes through fighters, trees, and rocks,
and if it reaches the water it sinks and there is no hole. Cooldown 8 seconds.

Chasing Bomb (Bomby): a quick throw at the closest enemy within 14 m. The round bomb chases
that fighter for 3 seconds and then fizzles out without hurting anyone. It flies at 6.3 m a
second, a little slower than the slowest fighter runs, so anyone can outrun it. It does 8
percent to the first enemy it touches, even one it wasn't chasing. It pops harmlessly on
trees and rocks and sinks in the water. With no enemy in range it flies straight ahead.
Cooldown 6 seconds.

Neither bomb hurts teammates, and Chasing Bomb never picks one and flies through them. The
numbers are `BOUNCING_BOMB` and `CHASING_BOMB` in `src/game/characters.js`.

Head Slam (the mystery fighter): his neck stretches, his head arcs up high overhead, and 0.5
seconds after he starts it slams into the ground ahead of him. That opens a hole in a short lane
straight in front of him, 5.5 m long and 2.4 m wide, and enemies standing there take 14 percent
damage with a shove and lose no heart. At the same moment his arms shoot forward and grab
enemies standing beside the lane, up to 4.5 m ahead and 2.5 m to each side. They are dragged to
the middle of the hole in a quarter of a second and take the same 14 percent. Nobody takes it
twice. Fighters in the air as it lands are safe from the hole and the arms, and so is anyone
who steps there afterward. A hit before it lands stops it, and a hit during the drag makes him
let go. The Reaper can't be dragged off his rock pillar. Cooldown 8 seconds.

Sniff Bite (the mystery fighter): he smells the closest enemy within 7.5 m, in any direction. A
green scent trail links the two for half a second while he turns to follow them. For the last
0.15 seconds the trail is red and his aim is locked, so that is the moment to step aside or jump.
Then his neck shoots out 7.5 m, flat and straight, and he bites the first enemy in the way for 10
percent. Trees and rocks stop it. With no enemy in range there is no trail and he strikes
straight ahead. A hit before the strike stops it. Cooldown 4 seconds.

Neither power hurts, grabs, or smells teammates, and the bite passes through them. The numbers
are `HEAD_SLAM` and `SNIFF_BITE` in `src/game/characters.js`.

Computer fighters notice a coming crack as often as a strong Ground Smash: 10 percent of
the time on Easy, 60 on Normal, and 95 on Hard. One that notices steps out of its path if
there is time and jumps over it if not. All of them run off burning ground after a moment
and walk around it instead of through it. They notice Bomby's skipping bomb just as often,
get out of its path, and stay out of the open hole. They notice a coming Head Slam at the same
rates and step aside or jump, and one with a scent trail on it notices at those rates too and runs
sideways out of the bite's line.

Computer fighters use every power as soon as it is ready and the moment fits, on the same odds:
35 percent of the time on Easy, 60 on Normal, and 85 on Hard, each time they make a decision.
Two are different: Sniff Bite has 60 percent of those odds, and Swing Shield goes up in answer to
an attack. A computer Zip strikes from about 5.5 m
away, runs out of reach while both of his powers recharge, and comes back 0.6 seconds before one
is ready. He doesn't dash across ground that a Ground Smash is opening.

## Balance

A player should be able to win with any fighter. The goal is that each one wins 20 to 30 percent
of matches between computer fighters, where an even share is 25. In Teams each of the two winners
counts as half a win, so an even share is 25 there too. Count at least 600 matches, spread evenly
over Easy, Normal, and Hard, Free for all and Teams, and every mix of four fighters, because
smaller runs move by several percent on luck alone.

A heavier fighter is knocked back less. Weights: Chain Flip 1.05, the mystery fighter 1.08, Blaze
1.0, Zip 0.95, Bomby 0.95, and Reaper 0.85. Each is the `weight` field in
`src/game/characters.js`.

Measured on January 2, 2027, over 1,440 matches: Blaze 28, Reaper 28, Zip 27, the mystery fighter
23, Chain Flip 22, and Bomby 22. The difficulty still matters a lot for two of them. The Reaper
wins 46 percent on Easy and 14 on Hard, because fighters on Easy rarely get out of his Ground
Smash. Zip is the other way around, 9 percent on Easy and 47 on Hard, because hitting and running
takes quick reactions.

## Backlog, in order

1. Catch up power cards between rounds. Losers of a round pick an upgrade card, so a
seven year old playing his dad stays in it. Needs a multi round match first. Open
questions: best of three or first to a set number of wins, who picks, how many cards
are offered (three suggested), whether cards last the whole match, and how computer
fighters pick. Done when multi round matches exist, losers pick cards between rounds,
picks visibly change play, and team mode handles it sensibly.

2. Make the drawings the art style. A pencil line look on fighters, paper texture in
menus and HUD, and the original sketch on each fighter's select card. Prototype on one
fighter first. Stretch goal: turn a photographed sketch into a skin or weapon. The
original sketches are saved in art/sketches/ (reaper.jpg, chain-flip.jpg, and mystery.jpg
so far), outside the build, so they do not ship until this work uses them. Done when the game
reads as hand drawn at a glance and still performs well on phones.

Not planned for now: online play, and coin or upgrade grinds.

Still open: test real controllers with the gamepad check overlay and add a mapping for
any controller whose buttons don't match.
