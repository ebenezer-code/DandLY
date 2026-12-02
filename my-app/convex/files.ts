import { ConvexError, v } from "convex/values";
import { mutation, query, QueryCtx, MutationCtx } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";

import { findUser } from "./users";
import { supportedFileTypes } from "./schema";

export const generateUploadUrl = mutation(async (ctx) => {
    const userIdentity = await ctx.auth.getUserIdentity();
    if (!userIdentity) {
        throw new ConvexError("You must be logged in");
    }
    return await ctx.storage.generateUploadUrl();
});


// Works out whether the signed-in user can use this org, and whether they are an admin of it.
// Returns null (rather than throwing) when there is no access, so queries can return [] safely.
async function getOrgAccess(ctx: QueryCtx | MutationCtx, orgID: string) {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;

    const user = await findUser(ctx, identity.tokenIdentifier);
    if (!user) return null;

    // A user's personal space uses their Clerk user id as the "org" id.
    const isPersonalSpace = user.tokenIdentifier.endsWith(`|${orgID}`);
    const membership = user.orgIds.find((org) => org.orgID === orgID);
    if (!isPersonalSpace && !membership) return null;

    return { user, isAdmin: isPersonalSpace || membership?.role === "admin" };
}

type OrgAccess = NonNullable<Awaited<ReturnType<typeof getOrgAccess>>>;

// The uploader or an org admin can trash, restore and permanently delete a file.
function canManageFile(access: OrgAccess, file: Doc<"files">) {
    return access.isAdmin || file.userId === access.user._id;
}

// Loads a file and checks the user can manage it; throws a readable error otherwise.
async function getManageableFile(ctx: MutationCtx, fileId: Id<"files">) {
    const file = await ctx.db.get(fileId);
    if (!file) {
        throw new ConvexError("File not found");
    }
    const access = await getOrgAccess(ctx, file.orgID);
    if (!access || !canManageFile(access, file)) {
        throw new ConvexError("Only the uploader or an admin can do this");
    }
    return file;
}


export const createFile = mutation({
    args: {
        name: v.string(),
        orgID: v.string(),
        fileId: v.id("_storage"),
        type: supportedFileTypes,
    },
    async handler(ctx, args) {
        const access = await getOrgAccess(ctx, args.orgID);
        if (!access) {
            throw new ConvexError("You do not have access to this organization");
        }

        await ctx.db.insert("files", {
            name: args.name,
            orgID: args.orgID,
            fileId: args.fileId,
            type: args.type,
            userId: access.user._id,
            isDeleted: false,
        });
    },
});


export const getFiles = query({
    args: {
        orgID: v.string(),
        view: v.optional(v.union(v.literal("all"), v.literal("favorites"), v.literal("trash"))),
    },
    async handler(ctx, args) {
        const access = await getOrgAccess(ctx, args.orgID);
        if (!access) {
            return [];
        }
        const view = args.view ?? "all";
        const showTrash = view === "trash";

        const files = await ctx.db.query("files")
            .withIndex("by_orgID", (q) => q.eq("orgID", args.orgID))
            .filter((q) => showTrash
                ? q.eq(q.field("isDeleted"), true)
                : q.neq(q.field("isDeleted"), true))
            .collect();

        const favorites = await ctx.db.query("favorites")
            .withIndex("by_userId_orgID_fileId", (q) => q.eq("userId", access.user._id).eq("orgID", args.orgID))
            .collect();
        const favoriteIds = new Set(favorites.map((favorite) => favorite.fileId));

        const visibleFiles = view === "favorites"
            ? files.filter((file) => favoriteIds.has(file._id))
            : files;

        // Look up each uploader once, for the name and avatar shown on file cards.
        const uploaderIds = Array.from(new Set(visibleFiles.map((file) => file.userId)));
        const uploaders = new Map(
            (await Promise.all(uploaderIds.map((id) => ctx.db.get(id))))
                .filter((user): user is Doc<"users"> => user !== null)
                .map((user) => [user._id, { name: user.name ?? "Unknown user", image: user.image ?? null }])
        );

        return Promise.all(
            visibleFiles.map(async (file) => ({
                ...file,
                url: await ctx.storage.getUrl(file.fileId),
                isFavorite: favoriteIds.has(file._id),
                canManage: canManageFile(access, file),
                uploader: uploaders.get(file.userId) ?? { name: "Unknown user", image: null },
            }))
        );
    },
});


// Moves a file to the trash. It can be restored later.
export const deleteFile = mutation({
    args: { fileId: v.id("files") },
    async handler(ctx, args) {
        const file = await getManageableFile(ctx, args.fileId);
        await ctx.db.patch(file._id, { isDeleted: true });
    },
});


export const restoreFile = mutation({
    args: { fileId: v.id("files") },
    async handler(ctx, args) {
        const file = await getManageableFile(ctx, args.fileId);
        await ctx.db.patch(file._id, { isDeleted: false });
    },
});


// Permanently removes a file: its favorites, the stored file, and the record.
export const deleteFilePermanently = mutation({
    args: { fileId: v.id("files") },
    async handler(ctx, args) {
        const file = await getManageableFile(ctx, args.fileId);

        const favorites = await ctx.db.query("favorites")
            .withIndex("by_fileId", (q) => q.eq("fileId", file._id))
            .collect();
        await Promise.all(favorites.map((favorite) => ctx.db.delete(favorite._id)));

        await ctx.storage.delete(file.fileId);
        await ctx.db.delete(file._id);
    },
});


export const toggleFavorite = mutation({
    args: { fileId: v.id("files") },
    async handler(ctx, args) {
        const file = await ctx.db.get(args.fileId);
        if (!file) {
            throw new ConvexError("File not found");
        }
        const access = await getOrgAccess(ctx, file.orgID);
        if (!access) {
            throw new ConvexError("You do not have access to this file");
        }

        const existing = await ctx.db.query("favorites")
            .withIndex("by_userId_orgID_fileId", (q) =>
                q.eq("userId", access.user._id).eq("orgID", file.orgID).eq("fileId", file._id))
            .first();

        if (existing) {
            await ctx.db.delete(existing._id);
        } else {
            await ctx.db.insert("favorites", { fileId: file._id, orgID: file.orgID, userId: access.user._id });
        }
    },
});
