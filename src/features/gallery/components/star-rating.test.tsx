import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { StarRating } from './star-rating';

function RatingHarness() {
  const [rating, setRating] = useState(0);
  return <StarRating rating={rating} onRate={setRating} />;
}

test('click sets the rating', () => {
  render(<RatingHarness />);
  fireEvent.click(screen.getByRole('button', { name: 'Rate 3 stars' }));

  const filled = screen.getAllByRole('button').filter((button) => {
    return button.querySelector('svg')?.getAttribute('class')?.includes('fill-current');
  });
  expect(filled).toHaveLength(3);
});
