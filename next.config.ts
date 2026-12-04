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
  // Serves the admin page at a bare "/admin" (no trailing slash). An earlier
  // attempt also redirected "/admin" to "/admin/", but Next's default
  // trailing-slash normalisation (trailingSlash: false) strips that slash
  // straight back off, producing a redirect loop (ERR_TOO_MANY_REDIRECTS).
  // The rewrite alone is enough: public/admin/index.html sets
  // <base href="/admin/"> so Decap's relative "./config.yml" fetch resolves
  // against "/admin/" regardless of what the address bar shows, with no
  // redirect involved (REQ-44.6, ASM-5 / Requirement 205).
  async rewrites() {
    return [{ source: "/admin", destination: "/admin/index.html" }];
  },
};

export default nextConfig;