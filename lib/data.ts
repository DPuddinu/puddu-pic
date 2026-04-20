import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { cacheLife, cacheTag } from "next/cache";

export async function getCachedGalleryBySlug(slug: string) {
  "use cache";
  cacheTag(`gallery-${slug}`);
  cacheLife("minutes");

  return await fetchQuery(api.galleries.getBySlug, { slug });
}

export async function getCachedGalleries() {
  "use cache";
  cacheTag("galleries");
  cacheLife("minutes");

  return await fetchQuery(api.galleries.list);
}
