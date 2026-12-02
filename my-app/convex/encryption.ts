import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { encryptedText } from "./schema";
import { getOrgAccess } from "./files";
import { addEncrypted } from "../lib/crypto/paillier";

// The workspace's stored key material (public key + encrypted blobs), or null if not set up.
export const getWorkspaceKeys = query({
    args: { orgID: v.string() },
    async handler(ctx, args) {
        const access = await getOrgAccess(ctx, args.orgID);
        if (!access) return null;

        const keys = await ctx.db.query("workspaceKeys")
            .withIndex("by_orgID", (q) => q.eq("orgID", args.orgID))
            .first();
        if (!keys) return { status: "not-set-up" as const, canSetUp: access.isAdmin };

        return {
            status: "ready" as const,
            keys: {
                salt: keys.salt,
                iterations: keys.iterations,
                keyCheck: keys.keyCheck,
                paillierPublicKey: keys.paillierPublicKey,
                encryptedPaillierPrivateKey: keys.encryptedPaillierPrivateKey,
            },
        };
    },
});

// Stores a new workspace's keys. Only admins (or the owner of a personal space) can do this, once.
export const setUpWorkspaceEncryption = mutation({
    args: {
        orgID: v.string(),
        salt: v.string(),
        iterations: v.number(),
        keyCheck: encryptedText,
        paillierPublicKey: v.object({ n: v.string() }),
        encryptedPaillierPrivateKey: encryptedText,
    },
    async handler(ctx, args) {
        const access = await getOrgAccess(ctx, args.orgID);
        if (!access) throw new ConvexError("You do not have access to this workspace");
        if (!access.isAdmin) throw new ConvexError("Only an admin can set up encryption");

        const existing = await ctx.db.query("workspaceKeys")
            .withIndex("by_orgID", (q) => q.eq("orgID", args.orgID))
            .first();
        if (existing) throw new ConvexError("Encryption is already set up for this workspace");

        if (args.iterations < 100_000) throw new ConvexError("Key derivation is too weak");

        await ctx.db.insert("workspaceKeys", { ...args, createdBy: access.user._id });
    },
});

/**
 * PHE in action: multiplies the Paillier ciphertexts of every encrypted file's size.
 * The result is an encryption of the TOTAL size. The server computes it without being
 * able to read any individual size or the total; the browser decrypts it.
 */
export const getEncryptedStorageTotal = query({
    args: { orgID: v.string() },
    async handler(ctx, args) {
        const access = await getOrgAccess(ctx, args.orgID);
        if (!access) return null;

        const keys = await ctx.db.query("workspaceKeys")
            .withIndex("by_orgID", (q) => q.eq("orgID", args.orgID))
            .first();
        if (!keys) return null;

        const files = await ctx.db.query("files")
            .withIndex("by_orgID", (q) => q.eq("orgID", args.orgID))
            .collect();
        const ciphertexts = files.flatMap((file) => (file.encryption ? [file.encryption.encryptedSize] : []));

        return {
            encryptedTotal: addEncrypted(keys.paillierPublicKey, ciphertexts),
            fileCount: ciphertexts.length,
        };
    },
});

/**
 * PHE in action: for each numeric column of an encrypted CSV, multiplies the
 * ciphertexts of its cells to get an encryption of the column's SUM.
 */
export const getEncryptedColumnTotals = query({
    args: { fileId: v.id("files") },
    async handler(ctx, args) {
        const file = await ctx.db.get(args.fileId);
        if (!file) return null;
        const access = await getOrgAccess(ctx, file.orgID);
        if (!access) return null;

        const keys = await ctx.db.query("workspaceKeys")
            .withIndex("by_orgID", (q) => q.eq("orgID", file.orgID))
            .first();
        if (!keys) return null;

        const chunks = await ctx.db.query("encryptedColumns")
            .withIndex("by_fileId", (q) => q.eq("fileId", file._id))
            .collect();

        const columns = new Map<number, { name: string; decimals: number; values: string[] }>();
        for (const chunk of chunks.sort((a, b) => a.chunk - b.chunk)) {
            const column = columns.get(chunk.columnIndex)
                ?? { name: chunk.name, decimals: chunk.decimals, values: [] };
            column.values.push(...chunk.values);
            columns.set(chunk.columnIndex, column);
        }

        return Array.from(columns.entries())
            .sort(([a], [b]) => a - b)
            .map(([columnIndex, column]) => ({
                columnIndex,
                name: column.name,
                decimals: column.decimals,
                count: column.values.length,
                encryptedSum: addEncrypted(keys.paillierPublicKey, column.values),
                // One stored ciphertext, so the UI can show what the server actually sees.
                sampleCiphertext: column.values[0],
            }));
    },
});
