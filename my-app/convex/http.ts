import { httpRouter } from "convex/server";

import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";

const http = httpRouter();

// Matches the tokenIdentifier Convex builds from a Clerk session: "<issuer>|<clerk user id>".
function tokenIdentifierFor(clerkUserId: string) {
  return `https://${process.env.CLERK_HOSTNAME}|${clerkUserId}`;
}

http.route({
  path: "/clerk",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const payloadString = await request.text();
    const headers = request.headers;

    let event;
    try {
      event = await ctx.runAction(internal.clerk.fulfill, {
        payload: payloadString,
        headers: {
          "svix-id": headers.get("svix-id") ?? "",
          "svix-timestamp": headers.get("svix-timestamp") ?? "",
          "svix-signature": headers.get("svix-signature") ?? "",
        },
      });
    } catch (err) {
      console.error("Clerk webhook verification failed", err);
      return new Response("Invalid webhook signature", { status: 400 });
    }

    try {
      switch (event.type) {
        case "user.created":
        case "user.updated":
          await ctx.runMutation(internal.users.upsertUser, {
            tokenIdentifier: tokenIdentifierFor(event.data.id),
            name: [event.data.first_name, event.data.last_name].filter(Boolean).join(" ") || undefined,
            image: event.data.image_url,
          });
          break;

        case "organizationMembership.created":
        case "organizationMembership.updated":
          await ctx.runMutation(internal.users.addOrgIdToUser, {
            tokenIdentifier: tokenIdentifierFor(event.data.public_user_data.user_id),
            orgID: event.data.organization.id,
            role: event.data.role === "org:admin" ? "admin" : "member",
          });
          break;

        case "organizationMembership.deleted":
          await ctx.runMutation(internal.users.removeOrgIdFromUser, {
            tokenIdentifier: tokenIdentifierFor(event.data.public_user_data.user_id),
            orgID: event.data.organization.id,
          });
          break;
      }
    } catch (err) {
      // A 500 tells Clerk to retry later, e.g. if a membership arrives before its user.
      console.error(`Failed to handle Clerk webhook "${event.type}"`, err);
      return new Response("Webhook handling failed", { status: 500 });
    }

    return new Response(null, { status: 200 });
  }),
});

export default http;
