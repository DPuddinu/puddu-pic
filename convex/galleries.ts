import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

export const create = mutation({
  args: { name: v.string() },
  handler: async (ctx, args) => {
    const slug = args.name
      .toLowerCase()
      .replace(/[^\w\s-]/g, "")
      .replaceAll(/[\s_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
    
    // Check if slug already exists, if so append unique suffix
    const existing = await ctx.db
      .query("galleries")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .first();
    
    const finalSlug = existing ? `${slug}-${Date.now().toString().slice(-4)}` : slug;

    return await ctx.db.insert("galleries", {
      name: args.name,
      slug: finalSlug,
      createdAt: Date.now(),
    });
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const galleries = await ctx.db.query("galleries").order("desc").collect();
    
    // Attach photo counts and maybe a preview image
    return await Promise.all(galleries.map(async (g) => {
      const photos = await ctx.db
        .query("photos")
        .withIndex("by_gallery", (q) => q.eq("galleryId", g._id))
        .collect();
      
      let previewUrl = null;
      const firstPhoto = photos[0];
      if (firstPhoto?.storageId) {
        previewUrl = await ctx.storage.getUrl(firstPhoto.storageId);
      }

      return {
        ...g,
        photoCount: photos.length,
        previewUrl,
      };
    }));
  },
});

export const getBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("galleries")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .unique();
  },
});

export const updateName = mutation({
  args: { id: v.id("galleries"), name: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, { name: args.name });
  },
});

export const remove = mutation({
  args: { id: v.id("galleries") },
  handler: async (ctx, args) => {
    const photos = await ctx.db
      .query("photos")
      .withIndex("by_gallery", (q) => q.eq("galleryId", args.id))
      .collect();
    
    for (const photo of photos) {
      // Delete storage and ratings for each photo
      if (photo.storageId) {
        await ctx.storage.delete(photo.storageId);
      }
      const ratings = await ctx.db
        .query("ratings")
        .withIndex("by_photo", (q) => q.eq("photoId", photo._id))
        .collect();
      for (const rating of ratings) {
        await ctx.db.delete(rating._id);
      }
      await ctx.db.delete(photo._id);
    }

    await ctx.db.delete(args.id);
  },
});
