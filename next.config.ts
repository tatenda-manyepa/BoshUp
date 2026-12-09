import type { NextConfig } from "next";

// BoshUp! is a signed-in dashboard where almost every page reads the session,
// so we use standard dynamic rendering rather than Cache Components.
const nextConfig: NextConfig = {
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
