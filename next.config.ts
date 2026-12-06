import type { NextConfig } from "next";
import { PrismaPlugin } from "@prisma/nextjs-monorepo-workaround-plugin";

const nextConfig: NextConfig = {
  /* config options here */
  // This app is fully dynamic: every route reads the session cookie and
  // fetches per-user data client-side (RFQs, invites, orders). Nothing here
  // is meaningfully prerenderable, so Cache Components' strict
  // Suspense-boundary requirement (every client hook / fetch needs an
  // explicit streaming boundary) buys nothing and only adds friction -- off.
  cacheComponents: false,
  // Prisma's generator writes its query-engine binary next to the generated
  // client at src/generated/prisma (a custom `output`, outside node_modules,
  // per prisma/schema.prisma). Next's serverless file tracer doesn't walk
  // that location by default, so without this the engine binary silently
  // gets left out of every API route's deployment bundle -- the route still
  // builds and deploys cleanly, it just throws PrismaClientInitializationError
  // ("could not locate the Query Engine") the moment it runs in production.
  outputFileTracingIncludes: {
    "/**/*": ["./src/generated/prisma/**/*"],
  },
  // outputFileTracingIncludes alone isn't enough: when webpack bundles the
  // generated client into a single server chunk, Prisma's own __dirname-based
  // engine lookup then resolves relative to that chunk (.next/server/chunks),
  // not to the real src/generated/prisma folder, so it still can't find the
  // engine binary even though the file is present on disk. This plugin
  // (Prisma's own documented fix for exactly this custom-output scenario)
  // marks the generated client as an external so webpack leaves it as a
  // plain runtime require instead, preserving the correct relative path.
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.plugins = [...config.plugins, new PrismaPlugin()];
    }
    return config;
  },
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
