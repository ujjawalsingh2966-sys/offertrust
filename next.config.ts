import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Bound page-generation workers on small development machines and CI runners.
  experimental: { cpus: 2 },
  // e2e builds into its own folder so they never collide with a concurrent dev/build in `.next`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // PGlite ships wasm assets that must be loaded from node_modules, not bundled.
  // firebase-admin: avoids ERR_REQUIRE_ESM from bundled jose.
  serverExternalPackages: [
    "@electric-sql/pglite",
    "@napi-rs/canvas",
    "tesseract.js",
    "firebase-admin",
  ],
};

export default nextConfig;
