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
  // Decap's page fetches ./config.yml with a path relative to the browser's
  // own address bar. A rewrite alone serves the right HTML at "/admin" but
  // does not change what the browser thinks its URL is, so "./config.yml"
  // resolves to "/config.yml" (a 404) instead of "/admin/config.yml". A
  // redirect to the trailing-slash URL first, then a rewrite to the real
  // file, makes the browser's address bar show "/admin/" so the relative
  // fetch resolves correctly (REQ-44.6, ASM-5 / Requirement 205).
  async redirects() {
    return [{ source: "/admin", destination: "/admin/", permanent: false }];
  },
  async rewrites() {
    return [{ source: "/admin/", destination: "/admin/index.html" }];
  },
};

export default nextConfig;
