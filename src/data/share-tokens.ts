import { randomBytes } from 'node:crypto';

export const SHARE_TOKEN_BYTES = 32;

export function createShareToken() {
  return randomBytes(SHARE_TOKEN_BYTES).toString('base64url');
}
