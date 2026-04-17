import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  photos: defineTable({
    storageId: v.id("_storage"),
    caption: v.optional(v.string()),
    filename: v.optional(v.string()),
    color: v.optional(v.string()),
    createdAt: v.number(),
  }),

  ratings: defineTable({
    photoId: v.id("photos"),
    rating: v.number(), // 1 to 5
    clientFingerprint: v.string(),
  })
    .index("by_photo", ["photoId"])
    .index("by_photo_and_fingerprint", ["photoId", "clientFingerprint"]),
});
