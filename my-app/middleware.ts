import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isProtectedRoute = createRouteMatcher(["/dashboard(.*)"]);

export default clerkMiddleware((auth, req) => {
  // Signed-out visitors to the dashboard are sent to the home page, where they can sign in.
  if (isProtectedRoute(req)) {
    auth().protect({ unauthenticatedUrl: new URL("/", req.url).toString() });
  }
});

export const config = {
  matcher: ["/((?!.*\\..*|_next).*)", "/", "/(api|trpc)(.*)"],
};
