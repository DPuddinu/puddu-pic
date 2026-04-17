import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    return await ctx.storage.generateUploadUrl();
  },
});

export const sendPhoto = mutation({
  args: { 
    storageId: v.id("_storage"), 
    caption: v.optional(v.string()),
    filename: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("photos", {
      storageId: args.storageId,
      caption: args.caption,
      filename: args.filename,
      createdAt: Date.now(),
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
      await ctx.db.patch(existing._id, { rating: args.rating });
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
    const avgRating = allRatings.reduce((acc, r) => acc + r.rating, 0) / totalRatings;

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
    // Delete the storage file first
    const photo = await ctx.db.get(args.photoId);
    if (photo) {
      await ctx.storage.delete(photo.storageId);
      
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

export const listPaginated = query({
  args: { 
    clientFingerprint: v.optional(v.string()),
    paginationOpts: paginationOptsValidator,
    sortOrder: v.optional(v.string()), // newest, rating-high, rating-low
    minRating: v.optional(v.number()),
    color: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    let query = ctx.db.query("photos");

    if (args.color) {
      query = query.withIndex("by_color", (q) => q.eq("color", args.color));
    }

    if (args.sortOrder === "rating-high") {
      query = query.withIndex("by_avgRating").order("desc");
    } else if (args.sortOrder === "rating-low") {
      query = query.withIndex("by_avgRating").order("asc");
    } else {
      query = query.withIndex("by_createdAt").order("desc");
    }

    const photos = await query
      .filter((q) => 
        args.minRating ? q.gte(q.field("avgRating"), args.minRating) : true
      )
      .paginate(args.paginationOpts);

    return {
      ...photos,
      page: await Promise.all(
        photos.page.map(async (photo) => {
          let userRating = 0;
          if (args.clientFingerprint) {
            const rating = await ctx.db
              .query("ratings")
              .withIndex("by_photo_and_fingerprint", (q) =>
                q.eq("photoId", photo._id).eq("clientFingerprint", args.clientFingerprint)
              )
              .unique();
            userRating = rating?.rating ?? 0;
          }

          return {
            ...photo,
            url: await ctx.storage.getUrl(photo.storageId),
            avgRating: photo.avgRating ?? 0,
            userRating,
            totalRatings: photo.totalRatings ?? 0,
          };
        })
      ),
    };
  },
});
