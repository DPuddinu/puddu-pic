import { notFound, redirect } from 'next/navigation';
import { readReviewerUnlock } from '@/data/share-session';
import {
  getReviewerPasswordGateAction,
  getShareGalleryAction,
} from '@/features/gallery/actions/get-share-gallery';
import { ReviewerPasswordForm } from '@/features/gallery/components/reviewer-password-form';

export default async function ReviewerPasswordPage({
  params,
}: Readonly<{
  params: Promise<{ reviewerToken: string }>;
}>) {
  const { reviewerToken } = await params;
  const gate = await getReviewerPasswordGateAction({ token: reviewerToken });
  if (!gate) {
    notFound();
  }

  const unlock = await readReviewerUnlock();
  if (unlock && unlock.reviewerToken === reviewerToken) {
    const gallery = await getShareGalleryAction({ token: reviewerToken, kind: 'reviewer' });
    if (gallery) {
      redirect(`/r/${reviewerToken}/g`);
    }
  }

  return (
    <ReviewerPasswordForm token={reviewerToken} galleryName={gate.name} limited={gate.limited} />
  );
}
