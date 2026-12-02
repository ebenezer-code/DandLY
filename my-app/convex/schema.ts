import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";


export const supportedFileTypes = v.union(v.literal("image"), v.literal("csv"), v.literal("pdf"), v.literal("docx"));

export const roles = v.union(v.literal("admin"), v.literal("member"));


export default defineSchema({
  files: defineTable({
    name: v.string(),
    type: supportedFileTypes,
    orgID: v.string(),
    fileId: v.id("_storage"),
    userId: v.id("users"),
    isDeleted: v.optional(v.boolean()),
  }).index("by_orgID", ["orgID"]),

  favorites: defineTable({
    fileId: v.id("files"),
    orgID: v.string(),
    userId: v.id("users"),
  })
    .index("by_userId_orgID_fileId", ["userId", "orgID", "fileId"])
    .index("by_fileId", ["fileId"]),

  users: defineTable({
    tokenIdentifier: v.string(),
    name: v.optional(v.string()),
    image: v.optional(v.string()),
    orgIds: v.array(v.object({ orgID: v.string(), role: roles })),
  }).index("by_tokenIdentifier", ["tokenIdentifier"]),
});
