import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { RemoteImage } from './remote-image';

vi.mock('next/image', () => ({
  default: function MockImage({
    alt,
    placeholder,
    blurDataURL,
    unoptimized,
    onError,
  }: {
    alt: string;
    placeholder?: string;
    blurDataURL?: string;
    unoptimized?: boolean;
    onError?: () => void;
  }) {
    return (
      <button
        type="button"
        aria-label={alt}
        data-placeholder={placeholder}
        data-blur={blurDataURL}
        data-unoptimized={unoptimized ? 'true' : 'false'}
        onClick={() => onError?.()}
      >
        {alt}
      </button>
    );
  },
}));

test('retries a timed-out photo once, then offers another try', () => {
  const onFailedChange = vi.fn<(failed: boolean) => void>();
  render(
    <RemoteImage
      src="https://photos.test/photo.jpg"
      alt="Portrait"
      sizes="100vw"
      onFailedChange={onFailedChange}
    />,
  );

  fireEvent.click(screen.getByRole('button', { name: 'Portrait' }));

  expect(screen.getByRole('button', { name: 'Portrait' })).toBeTruthy();
  expect(screen.queryByText('Still trying…')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Retry photo' })).toBeNull();
  expect(onFailedChange).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Portrait' }));

  expect(screen.queryByRole('button', { name: 'Portrait' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Retry photo' })).toBeTruthy();
  expect(screen.queryByText('Could not load this photo')).toBeNull();
  expect(onFailedChange).toHaveBeenCalledWith(true);

  fireEvent.click(screen.getByRole('button', { name: 'Retry photo' }));

  expect(screen.getByRole('button', { name: 'Portrait' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Retry photo' })).toBeNull();
  expect(onFailedChange).toHaveBeenLastCalledWith(false);
});

test('names the failure in the lightbox', () => {
  render(
    <RemoteImage src="https://photos.test/photo.jpg" alt="Portrait" sizes="100vw" tone="inverse" />,
  );

  fireEvent.click(screen.getByRole('button', { name: 'Portrait' }));
  fireEvent.click(screen.getByRole('button', { name: 'Portrait' }));

  expect(screen.getByText('Could not load this photo')).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Could not load this photo. Retry photo' }),
  ).toBeTruthy();
  expect(screen.queryByText('The server took too long to respond.')).toBeNull();
});

test('loads gallery image routes without the optimizer', () => {
  render(<RemoteImage src="/api/gallery/image/photo-1?size=thumb" alt="Portrait" sizes="100vw" />);

  expect(screen.getByRole('button', { name: 'Portrait' }).dataset.unoptimized).toBe('true');
});

test('shows a tiny jpeg while the full photo loads', () => {
  const blurDataUrl = 'data:image/jpeg;base64,tiny';
  const { container } = render(
    <RemoteImage
      src="https://photos.test/photo.jpg"
      alt="Portrait"
      sizes="100vw"
      blurDataUrl={blurDataUrl}
    />,
  );

  const image = screen.getByRole('button', { name: 'Portrait' });
  expect(image.dataset.placeholder).toBe('blur');
  expect(image.dataset.blur).toBe(blurDataUrl);
  expect(container.querySelector('.skeleton')).toBeNull();
});
