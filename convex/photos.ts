import { mutation, query, action } from "./_generated/server";
import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";

export const countAllPhotosByGallery = query({
  args: {},
  handler: async (ctx) => {
    const galleries = await ctx.db.query("galleries").collect();
    const result: Record<string, number> = {};
    for (const g of galleries) {
      const photos = await ctx.db
        .query("photos")
        .withIndex("by_gallery", (q) => q.eq("galleryId", g._id))
        .collect();
      result[g.slug] = photos.length;
    }
    return result;
  },
});

export const getStorageUsage = query({
  args: {},
  handler: async (ctx) => {
    const photos = await ctx.db.query("photos").collect();
    return {
      count: photos.length,
      // Cloudflare R2 free tier is 10GB
      limit: 10 * 1024 * 1024 * 1024, // 10GB in bytes
    };
  },
});

export const listAllStorage = action({
  args: {},
  handler: async (ctx) => {
    // There is no ctx.storage.list() in actions, but we can try to find another way.
    // Actually, Convex doesn't provide a way to list all storage files from code.
    // You have to use the dashboard or the CLI.
    return "Cannot list storage from code";
  },
});

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    return await ctx.storage.generateUploadUrl();
  },
});

export const sendPhoto = mutation({
  args: { 
    storageId: v.optional(v.id("_storage")),
    r2Key: v.optional(v.string()),
    galleryId: v.id("galleries"),
    caption: v.optional(v.string()),
    filename: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("photos", {
      storageId: args.storageId,
      r2Key: args.r2Key,
      galleryId: args.galleryId,
      caption: args.caption,
      filename: args.filename,
      createdAt: Date.now(),
      avgRating: 0,
      totalRatings: 0,
    });
  },
});

export const ratePhoto = mutation({
  args: {
    photoId: v.id("photos"),
    rating: v.number(),
    clientFingerprint: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("ratings")
      .withIndex("by_photo_and_fingerprint", (q) =>
        q.eq("photoId", args.photoId).eq("clientFingerprint", args.clientFingerprint)
      )
      .unique();

    if (existing) {
      if (existing.rating === args.rating) {
        await ctx.db.delete(existing._id);
      } else {
        await ctx.db.patch(existing._id, { rating: args.rating });
      }
    } else {
      await ctx.db.insert("ratings", {
        photoId: args.photoId,
        rating: args.rating,
        clientFingerprint: args.clientFingerprint,
      });
    }

    // Update aggregate rating on the photo
    const allRatings = await ctx.db
      .query("ratings")
      .withIndex("by_photo", (q) => q.eq("photoId", args.photoId))
      .collect();

    const totalRatings = allRatings.length;
    const avgRating = totalRatings > 0 
      ? allRatings.reduce((acc, r) => acc + r.rating, 0) / totalRatings
      : 0;

    await ctx.db.patch(args.photoId, {
      avgRating,
      totalRatings,
    });
  },
});

export const updateColor = mutation({
  args: {
    photoId: v.id("photos"),
    color: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.photoId, { color: args.color });
  },
});

export const deletePhoto = mutation({
  args: { photoId: v.id("photos") },
  handler: async (ctx, args) => {
    const photo = await ctx.db.get(args.photoId);
    if (photo) {
      if (photo.storageId) {
        await ctx.storage.delete(photo.storageId);
      }
      // Note: R2 deletion should be handled by an action if needed
      
      // Delete associated ratings
      const ratings = await ctx.db
        .query("ratings")
        .withIndex("by_photo", (q) => q.eq("photoId", args.photoId))
        .collect();
      
      for (const rating of ratings) {
        await ctx.db.delete(rating._id);
      }

      // Delete the photo document
      await ctx.db.delete(args.photoId);
    }
  },
});

export const getAllPhotos = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("photos").collect();
  },
});

export const listPaginated = query({
  args: { 
    galleryId: v.id("galleries"),
    clientFingerprint: v.optional(v.string()),
    paginationOpts: paginationOptsValidator,
    sortOrder: v.optional(v.string()), // newest, rating-high, rating-low
    minRating: v.optional(v.number()),
    color: v.optional(v.string()),
    searchTerm: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.searchTerm) {
      const photos = await ctx.db
        .query("photos")
        .withSearchIndex("search_photos", (q) =>
          q.search("filename", args.searchTerm!).eq("galleryId", args.galleryId)
        )
        .filter((q) =>
          q.and(
            args.minRating ? q.gte(q.field("avgRating"), args.minRating) : true,
            args.color ? q.eq(q.field("color"), args.color) : true
          )
        )
        .paginate(args.paginationOpts);

      return {
        ...photos,
        page: await Promise.all(
          photos.page.map(async (photo) => {
            let userRating = 0;
            const fingerprint = args.clientFingerprint;
            if (fingerprint) {
              const rating = await ctx.db
                .query("ratings")
                .withIndex("by_photo_and_fingerprint", (q) =>
                  q.eq("photoId", photo._id).eq("clientFingerprint", fingerprint)
                )
                .unique();
              userRating = rating?.rating ?? 0;
            }

            const url = photo.r2Key
              ? `${process.env.R2_PUBLIC_URL}/${photo.r2Key}`
              : photo.storageId
                ? await ctx.storage.getUrl(photo.storageId)
                : null;

            return {
              ...photo,
              url,
              avgRating: photo.avgRating ?? 0,
              userRating,
              totalRatings: photo.totalRatings ?? 0,
            };
          })
        ),
      };
    }

    const photoQuery = (() => {
      if (args.color) {
        if (args.sortOrder === "rating-high") {
          return ctx.db.query("photos").withIndex("by_gallery_color_avgRating", (q) => q.eq("galleryId", args.galleryId).eq("color", args.color)).order("desc");
        }
        if (args.sortOrder === "rating-low") {
          return ctx.db.query("photos").withIndex("by_gallery_color_avgRating", (q) => q.eq("galleryId", args.galleryId).eq("color", args.color)).order("asc");
        }
        return ctx.db.query("photos").withIndex("by_gallery_color_createdAt", (q) => q.eq("galleryId", args.galleryId).eq("color", args.color)).order("desc");
      }
      if (args.sortOrder === "rating-high") {
        return ctx.db.query("photos").withIndex("by_gallery_avgRating", (q) => q.eq("galleryId", args.galleryId)).order("desc");
      }
      if (args.sortOrder === "rating-low") {
        return ctx.db.query("photos").withIndex("by_gallery_avgRating", (q) => q.eq("galleryId", args.galleryId)).order("asc");
      }
      return ctx.db.query("photos").withIndex("by_gallery_createdAt", (q) => q.eq("galleryId", args.galleryId)).order("desc");
    })();

    const photos = await photoQuery
      .filter((q) => 
        args.minRating ? q.gte(q.field("avgRating"), args.minRating) : true
      )
      .paginate(args.paginationOpts);

    return {
      ...photos,
      page: await Promise.all(
        photos.page.map(async (photo) => {
          let userRating = 0;
          const fingerprint = args.clientFingerprint;
          if (fingerprint) {
            const rating = await ctx.db
              .query("ratings")
              .withIndex("by_photo_and_fingerprint", (q) =>
                q.eq("photoId", photo._id).eq("clientFingerprint", fingerprint)
              )
              .unique();
            userRating = rating?.rating ?? 0;
          }

          const url = photo.r2Key 
            ? `${process.env.R2_PUBLIC_URL}/${photo.r2Key}`
            : photo.storageId ? await ctx.storage.getUrl(photo.storageId) : null;

          return {
            ...photo,
            url,
            avgRating: photo.avgRating ?? 0,
            userRating,
            totalRatings: photo.totalRatings ?? 0,
          };
        })
      ),
    };
  },
});
