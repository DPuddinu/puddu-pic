'use server';

import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { setReviewerUnlockCookie } from '@/data/share-session';
import { clearFailureLimit, consumeFailureLimit, isFailureLimited } from '@/data/failure-limit';
import { verifyReviewerPassword } from '@/data/reviewer-password';
import { readClientIp } from '@/data/request-ip';
import { db } from '@/db';
import { galleries } from '@/db/schema';

const REVIEWER_PASSWORD_FAILURE_LIMIT = 8;
const REVIEWER_PASSWORD_FAILURE_WINDOW_MS = 15 * 60 * 1000;

export type UnlockReviewerGalleryResult =
  | { ok: false; status: 401; error: 'That password is wrong.' }
  | { ok: false; status: 429; error: 'Too many attempts. Try again later.' };

function reviewerPasswordFailureKey(galleryId: string, ip: string) {
  return `reviewer-pw-fail:${galleryId}:${ip}`;
}

export async function unlockReviewerGallery(input: {
  token: string;
  password: string;
}): Promise<UnlockReviewerGalleryResult> {
  const token = input.token;
  const password = input.password;
  if (!token) {
    notFound();
  }

  const gallery = await db
    .select()
    .from(galleries)
    .where(eq(galleries.reviewerToken, token))
    .then((rows) => rows[0]);

  if (
    !gallery ||
    gallery.mode !== 'pro' ||
    gallery.status !== 'proof' ||
    gallery.reviewerToken !== token ||
    !gallery.reviewerPasswordHash
  ) {
    notFound();
  }

  const ip = readClientIp(await headers());
  const key = reviewerPasswordFailureKey(gallery.id, ip);
  if (await isFailureLimited(key, REVIEWER_PASSWORD_FAILURE_LIMIT)) {
    return { ok: false, status: 429, error: 'Too many attempts. Try again later.' };
  }

  const passwordOk =
    typeof password === 'string' &&
    (await verifyReviewerPassword(password, gallery.reviewerPasswordHash));

  if (!passwordOk) {
    await consumeFailureLimit(
      key,
      REVIEWER_PASSWORD_FAILURE_LIMIT,
      REVIEWER_PASSWORD_FAILURE_WINDOW_MS,
    );
    return { ok: false, status: 401, error: 'That password is wrong.' };
  }

  await clearFailureLimit(key);
  await setReviewerUnlockCookie({
    galleryId: gallery.id,
    reviewerToken: token,
    unlockVersion: gallery.reviewerUnlockVersion,
  });
  redirect(`/r/${token}/g`);
}
