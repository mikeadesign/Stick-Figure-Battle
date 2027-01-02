import { expect, test } from 'vitest';
import { FIRST_FOUR, playMatch } from './helpers.js';

// If one fails, its difficulty and seed are in the name, and running it again
// plays exactly the same match.
const matches = ['easy', 'normal', 'hard'].flatMap((difficulty) => [1, 2].map((seed) => ({ difficulty, seed })));

test.each(matches)('free for all match on $difficulty, seed $seed, plays to the end', ({ difficulty, seed }) => {
  const r = playMatch({ seed, difficulty, teams: false });
  expect(r.problems).toEqual([]);
  expect(r.ended).toBe(true);
  expect(r.standing.length).toBeLessThanOrEqual(1);
  if (r.standing.length) expect(r.winner).toBe(r.standing[0]);
}, 60000);

// Bomby and the mystery fighter in place of each of the others in turn
const swaps = ['bomby', 'mystery'].flatMap((who) => FIRST_FOUR.map((id, i) => ({ who, without: id, difficulty: ['easy', 'normal', 'hard', 'normal'][i], seed: i + 1 })));

test.each(swaps)('free for all match with $who instead of $without plays to the end', ({ who, without, difficulty, seed }) => {
  const r = playMatch({ seed, difficulty, teams: false, fighters: FIRST_FOUR.map((id) => (id === without ? who : id)) });
  expect(r.problems).toEqual([]);
  expect(r.ended).toBe(true);
}, 60000);

test('the same seed plays the same match again', () => {
  const first = playMatch({ seed: 3, difficulty: 'normal', teams: false });
  playMatch({ seed: 4, difficulty: 'normal', teams: false });
  expect(playMatch({ seed: 3, difficulty: 'normal', teams: false })).toEqual(first);
}, 60000);
