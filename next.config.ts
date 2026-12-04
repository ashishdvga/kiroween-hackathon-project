import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Decap CMS's own docs and every /admin convention assume a bare "/admin"
  // resolves to the admin page. Files under public/ are served literally by
  // path with no implicit directory-index behaviour, so /admin on its own
  // would 404 without this rewrite (REQ-44.6, ASM-5 / Requirement 205).
  async rewrites() {
    return [{ source: "/admin", destination: "/admin/index.html" }];
  },
};

export default nextConfig;
