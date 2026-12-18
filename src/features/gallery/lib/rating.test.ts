import { expect, test } from 'vitest';
import { getDisplayRating, getNextOptimisticRatingState } from './rating';

test('display rating prefers the user vote, otherwise the average', () => {
  expect(getDisplayRating({ avgRating: 4.2, userRating: 5 })).toBe(5);
  expect(getDisplayRating({ avgRating: 4.2, userRating: 0 })).toBe(4.2);
  expect(getDisplayRating({ avgRating: 0, userRating: 0 })).toBe(0);
});

test('optimistic rating updates average when inserting, changing, or clearing', () => {
  expect(getNextOptimisticRatingState({ avgRating: 4, totalRatings: 1, userRating: 0 }, 5)).toEqual(
    { avgRating: 4.5, totalRatings: 2, userRating: 5 },
  );

  expect(
    getNextOptimisticRatingState({ avgRating: 4.5, totalRatings: 2, userRating: 5 }, 3),
  ).toEqual({ avgRating: 3.5, totalRatings: 2, userRating: 3 });

  expect(
    getNextOptimisticRatingState({ avgRating: 3.5, totalRatings: 2, userRating: 3 }, 3),
  ).toEqual({ avgRating: 4, totalRatings: 1, userRating: 0 });
});
