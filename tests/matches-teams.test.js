import { expect, test } from 'vitest';
import { playMatch } from './helpers.js';

// If one fails, its difficulty and seed are in the name, and running it again
// plays exactly the same match.
const matches = ['easy', 'normal', 'hard'].flatMap((difficulty) => [1, 2].map((seed) => ({ difficulty, seed })));

test.each(matches)('team match on $difficulty, seed $seed, plays to the end', ({ difficulty, seed }) => {
  const r = playMatch({ seed, difficulty, teams: true });
  expect(r.problems).toEqual([]);
  expect(r.ended).toBe(true);
  expect(r.teamsLeft).toBeLessThanOrEqual(1);
}, 60000);

test.each(['easy', 'hard'])('team match with Bomby on %s plays to the end', (difficulty) => {
  const r = playMatch({ seed: 1, difficulty, teams: true, fighters: ['bomby', 'chain', 'blaze', 'zip'], red: ['bomby', 'chain'] });
  expect(r.problems).toEqual([]);
  expect(r.ended).toBe(true);
  expect(r.teamsLeft).toBeLessThanOrEqual(1);
}, 60000);
