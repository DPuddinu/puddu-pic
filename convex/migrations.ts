import { internalMutation, mutation } from "./_generated/server";

export const fixOrphanedPhotos = mutation({
  args: {},
  handler: async (ctx) => {
    // 1. Find or create a default gallery
    let defaultGallery = await ctx.db
      .query("galleries")
      .withIndex("by_slug", (q) => q.eq("slug", "default"))
      .unique();

    if (!defaultGallery) {
      const id = await ctx.db.insert("galleries", {
        name: "Default Gallery",
        slug: "default",
        createdAt: Date.now(),
      });
      defaultGallery = await ctx.db.get(id);
    }

    if (!defaultGallery) throw new Error("Failed to create default gallery");

    // 2. Find photos without galleryId
    const orphanedPhotos = await ctx.db
      .query("photos")
      .collect();
    
    let count = 0;
    for (const photo of orphanedPhotos) {
      if (!photo.galleryId) {
        await ctx.db.patch(photo._id, {
          galleryId: defaultGallery._id,
        });
        count++;
      }
    }

    return { updated: count };
  },
});
