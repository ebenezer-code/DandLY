import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";


export const supportedFileTypes = v.union(v.literal("image"), v.literal("csv"), v.literal("pdf"), v.literal("docx"));

export const roles = v.union(v.literal("admin"), v.literal("member"));

// AES-GCM output stored as base64 strings.
export const encryptedText = v.object({ iv: v.string(), ciphertext: v.string() });

// Per-file encryption metadata. The file bytes in storage are AES-256-GCM ciphertext.
export const fileEncryption = v.object({
    iv: v.string(),               // AES-GCM nonce for the file bytes
    mimeType: v.string(),         // original type, needed to rebuild the file after decrypting
    encryptedSize: v.string(),    // Paillier ciphertext (hex) of the original size in bytes
});


export default defineSchema({
  files: defineTable({
    name: v.string(),
    type: supportedFileTypes,
    orgID: v.string(),
    fileId: v.id("_storage"),
    userId: v.id("users"),
    isDeleted: v.optional(v.boolean()),
    // Missing on files uploaded before encryption was added.
    encryption: v.optional(fileEncryption),
  }).index("by_orgID", ["orgID"]),

  // One per workspace (org or personal space). Only public or encrypted material is stored.
  workspaceKeys: defineTable({
    orgID: v.string(),
    salt: v.string(),
    iterations: v.number(),
    keyCheck: encryptedText,
    paillierPublicKey: v.object({ n: v.string() }),
    encryptedPaillierPrivateKey: encryptedText,
    createdBy: v.id("users"),
  }).index("by_orgID", ["orgID"]),

  // Paillier-encrypted numeric CSV columns, split into chunks to stay under document limits.
  encryptedColumns: defineTable({
    fileId: v.id("files"),
    orgID: v.string(),
    columnIndex: v.number(),
    name: v.string(),
    decimals: v.number(),
    chunk: v.number(),
    values: v.array(v.string()),
  }).index("by_fileId", ["fileId"]),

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
