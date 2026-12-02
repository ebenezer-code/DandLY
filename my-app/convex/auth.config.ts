// The Clerk instance's Frontend API hostname, e.g. "your-app.clerk.accounts.dev".
// Set it in the Convex dashboard (Settings → Environment Variables) as CLERK_HOSTNAME.
const clerkHostname = process.env.CLERK_HOSTNAME;
if (!clerkHostname) {
  throw new Error("Missing CLERK_HOSTNAME environment variable in Convex");
}

const authConfig = {
  providers: [
    {
      domain: `https://${clerkHostname}`,
      applicationID: "convex",
    },
  ],
};

export default authConfig;
