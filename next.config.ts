import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // e2e builds into its own folder so they never collide with a concurrent dev/build in `.next`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // PGlite ships wasm assets that must be loaded from node_modules, not bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
