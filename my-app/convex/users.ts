import { ConvexError, v } from "convex/values";
import { QueryCtx, MutationCtx, internalMutation, mutation } from "./_generated/server";
import { roles } from "./schema";


export async function findUser(ctx: QueryCtx | MutationCtx, tokenIdentifier: string) {
    return ctx.db.query("users").withIndex("by_tokenIdentifier", (q) => q.eq("tokenIdentifier", tokenIdentifier)).first();
}

export async function getUser(ctx: QueryCtx | MutationCtx, tokenIdentifier: string) {
    const user = await findUser(ctx, tokenIdentifier);
    if(!user) {
        throw new ConvexError("user not found!!");
    }
    return user;
}


// Creates the user, or updates their name and avatar if they already exist
// (for example, created earlier by storeUser, or a later user.updated webhook).
export const upsertUser = internalMutation({
    args: { tokenIdentifier: v.string(), name: v.optional(v.string()), image: v.optional(v.string()) },
    async handler(ctx, args) {
        const existing = await findUser(ctx, args.tokenIdentifier);
        if (existing) {
            await ctx.db.patch(existing._id, { name: args.name, image: args.image });
            return;
        }
        await ctx.db.insert("users", {
            tokenIdentifier: args.tokenIdentifier,
            name: args.name,
            image: args.image,
            orgIds: [],
        });
    },
});


// Adds the org to the user, or updates the role if the user is already a member.
export const addOrgIdToUser = internalMutation({
    args: { tokenIdentifier: v.string(), orgID: v.string(), role: roles },
    async handler(ctx, args) {
        const user = await getUser(ctx, args.tokenIdentifier);
        const otherOrgs = user.orgIds.filter((org) => org.orgID !== args.orgID);
        await ctx.db.patch(user._id, {
            orgIds: [...otherOrgs, { orgID: args.orgID, role: args.role }],
        });
    },
});


// Called by the app after sign-in so a user record exists even if the Clerk webhook was missed.
// Org memberships still arrive through the webhook.
export const storeUser = mutation({
    args: {},
    async handler(ctx) {
        const identity = await ctx.auth.getUserIdentity();
        if (!identity) {
            throw new ConvexError("Must be logged in");
        }
        const existing = await findUser(ctx, identity.tokenIdentifier);
        if (existing) {
            return existing._id;
        }
        return ctx.db.insert("users", {
            tokenIdentifier: identity.tokenIdentifier,
            name: identity.name,
            image: identity.pictureUrl,
            orgIds: [],
        });
    },
});


// Removes the org from the user when they leave or are removed from it.
// Does nothing if the user record doesn't exist, so the webhook isn't retried forever.
export const removeOrgIdFromUser = internalMutation({
    args: { tokenIdentifier: v.string(), orgID: v.string() },
    async handler(ctx, args) {
        const user = await findUser(ctx, args.tokenIdentifier);
        if (!user) return;
        await ctx.db.patch(user._id, {
            orgIds: user.orgIds.filter((org) => org.orgID !== args.orgID),
        });
    },
});
