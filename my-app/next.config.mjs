/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      // Uploaded files served by Convex storage
      { protocol: "https", hostname: "*.convex.cloud" },
      // User avatars from Clerk
      { protocol: "https", hostname: "img.clerk.com" },
    ],
  },
};

export default nextConfig;
