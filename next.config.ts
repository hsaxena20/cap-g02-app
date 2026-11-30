import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // This app is fully dynamic: every route reads the session cookie and
  // fetches per-user data client-side (RFQs, invites, orders). Nothing here
  // is meaningfully prerenderable, so Cache Components' strict
  // Suspense-boundary requirement (every client hook / fetch needs an
  // explicit streaming boundary) buys nothing and only adds friction -- off.
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
