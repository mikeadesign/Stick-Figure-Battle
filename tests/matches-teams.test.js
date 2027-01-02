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

const swaps = ['bomby', 'mystery'].flatMap((who) => ['easy', 'hard'].map((difficulty) => ({ who, difficulty })));

test.each(swaps)('team match with $who on $difficulty plays to the end', ({ who, difficulty }) => {
  const r = playMatch({ seed: 1, difficulty, teams: true, fighters: [who, 'chain', 'blaze', 'zip'], red: [who, 'chain'] });
  expect(r.problems).toEqual([]);
  expect(r.ended).toBe(true);
  expect(r.teamsLeft).toBeLessThanOrEqual(1);
}, 60000);
