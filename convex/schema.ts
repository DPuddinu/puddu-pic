import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  photos: defineTable({
    storageId: v.optional(v.id("_storage")),
    r2Key: v.optional(v.string()),
    galleryId: v.optional(v.id("galleries")),
    caption: v.optional(v.string()),
    filename: v.optional(v.string()),
    color: v.optional(v.string()),
    avgRating: v.optional(v.number()),
    totalRatings: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_gallery", ["galleryId"])
    .index("by_createdAt", ["createdAt"])
    .index("by_avgRating", ["avgRating"])
    .index("by_color", ["color"])
    .index("by_gallery_createdAt", ["galleryId", "createdAt"])
    .index("by_gallery_avgRating", ["galleryId", "avgRating"])
    .index("by_gallery_color_createdAt", ["galleryId", "color", "createdAt"])
    .index("by_gallery_color_avgRating", ["galleryId", "color", "avgRating"])
    .searchIndex("search_photos", {
      searchField: "filename",
      filterFields: ["galleryId"],
    }),

  galleries: defineTable({
    name: v.string(),
    slug: v.string(),
    createdAt: v.number(),
  }).index("by_slug", ["slug"]),

  ratings: defineTable({
    photoId: v.id("photos"),
    rating: v.number(), // 1 to 5
    clientFingerprint: v.string(),
  })
    .index("by_photo", ["photoId"])
    .index("by_photo_and_fingerprint", ["photoId", "clientFingerprint"]),
});
