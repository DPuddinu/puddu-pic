export interface RatingState {
  readonly avgRating: number;
  readonly totalRatings: number;
  readonly userRating: number;
}

export function getDisplayRating(state: Pick<RatingState, 'avgRating' | 'userRating'>): number {
  return state.userRating > 0 ? state.userRating : state.avgRating;
}

export function getNextOptimisticRatingState(
  current: RatingState,
  nextRating: number,
): RatingState {
  const previousTotal = current.totalRatings;
  const previousAvg = current.avgRating;
  const previousUserRating = current.userRating;

  if (previousUserRating === 0) {
    const totalRatings = previousTotal + 1;
    const avgRating =
      totalRatings > 0 ? (previousAvg * previousTotal + nextRating) / totalRatings : 0;
    return { avgRating, totalRatings, userRating: nextRating };
  }

  if (previousUserRating === nextRating) {
    const totalRatings = Math.max(previousTotal - 1, 0);
    const avgRating =
      totalRatings > 0 ? (previousAvg * previousTotal - previousUserRating) / totalRatings : 0;
    return { avgRating, totalRatings, userRating: 0 };
  }

  const totalRatings = previousTotal;
  const avgRating =
    totalRatings > 0
      ? (previousAvg * previousTotal - previousUserRating + nextRating) / totalRatings
      : 0;

  return { avgRating, totalRatings, userRating: nextRating };
}
