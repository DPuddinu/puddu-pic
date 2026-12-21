import { describe, expect, it } from 'vitest';
import { ApiError, assertMutationAllowed } from '@/data/api-csrf';

function request(init: { method?: string; headers?: Record<string, string> }) {
  return new Request('http://localhost:3000/api/v1/galleries', {
    method: init.method ?? 'POST',
    headers: init.headers,
  });
}

describe('assertMutationAllowed', () => {
  it('allows bearer mutations without an origin', async () => {
    await expect(
      assertMutationAllowed(
        request({
          headers: { authorization: 'Bearer token' },
        }),
      ),
    ).resolves.toBeUndefined();
  });

  it('allows public mutations without a cookie', async () => {
    await expect(assertMutationAllowed(request({}))).resolves.toBeUndefined();
  });

  it('rejects cookie mutations from another origin', async () => {
    await expect(
      assertMutationAllowed(
        request({
          headers: {
            cookie: 'admin_token=abc',
            host: 'localhost:3000',
            origin: 'https://evil.example',
          },
        }),
      ),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('rejects cookie mutations that only send a bogus bearer token', async () => {
    await expect(
      assertMutationAllowed(
        request({
          headers: {
            cookie: 'admin_token=abc',
            host: 'localhost:3000',
            origin: 'https://evil.example',
            authorization: 'Bearer not-a-real-token',
          },
        }),
      ),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('allows cookie mutations from the same origin', async () => {
    await expect(
      assertMutationAllowed(
        request({
          headers: {
            cookie: 'admin_token=abc',
            host: 'localhost:3000',
            origin: 'http://localhost:3000',
          },
        }),
      ),
    ).resolves.toBeUndefined();
  });

  it('allows cookie mutations when origin is missing and referer matches', async () => {
    await expect(
      assertMutationAllowed(
        request({
          headers: {
            cookie: 'admin_token=abc',
            host: 'localhost:3000',
            referer: 'http://localhost:3000/gallery/demo',
          },
        }),
      ),
    ).resolves.toBeUndefined();
  });

  it('rejects share_session mutations from another origin', async () => {
    await expect(
      assertMutationAllowed(
        request({
          headers: {
            cookie: 'share_session=abc',
            host: 'localhost:3000',
            origin: 'https://evil.example',
          },
        }),
      ),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('rejects reviewer_unlock mutations from another origin', async () => {
    await expect(
      assertMutationAllowed(
        request({
          headers: {
            cookie: 'reviewer_unlock=abc',
            host: 'localhost:3000',
            origin: 'https://evil.example',
          },
        }),
      ),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('rejects reviewer_session mutations from another origin', async () => {
    await expect(
      assertMutationAllowed(
        request({
          headers: {
            cookie: 'reviewer_session=abc',
            host: 'localhost:3000',
            origin: 'https://evil.example',
          },
        }),
      ),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('allows share_session mutations from the same origin', async () => {
    await expect(
      assertMutationAllowed(
        request({
          headers: {
            cookie: 'share_session=abc',
            host: 'localhost:3000',
            origin: 'http://localhost:3000',
          },
        }),
      ),
    ).resolves.toBeUndefined();
  });

  it('allows reviewer_unlock mutations from the same origin', async () => {
    await expect(
      assertMutationAllowed(
        request({
          headers: {
            cookie: 'reviewer_unlock=abc',
            host: 'localhost:3000',
            origin: 'http://localhost:3000',
          },
        }),
      ),
    ).resolves.toBeUndefined();
  });

  it('allows reviewer_session mutations from the same origin', async () => {
    await expect(
      assertMutationAllowed(
        request({
          headers: {
            cookie: 'reviewer_session=abc',
            host: 'localhost:3000',
            origin: 'http://localhost:3000',
          },
        }),
      ),
    ).resolves.toBeUndefined();
  });

  it('rejects share_session mutations that only send a bogus bearer token', async () => {
    await expect(
      assertMutationAllowed(
        request({
          headers: {
            cookie: 'share_session=abc',
            host: 'localhost:3000',
            origin: 'https://evil.example',
            authorization: 'Bearer not-a-real-token',
          },
        }),
      ),
    ).rejects.toBeInstanceOf(ApiError);
  });
});
