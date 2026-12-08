import type { NextConfig } from "next";
import { wgslTurbopackRule } from "@vgpu/wgsl/next";

const nextConfig: NextConfig = {
  // Live demo data is read on every request, so no prerender caching.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"], // open the dev server from a phone on the same Wi-Fi
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
      "*.wgsl": wgslTurbopackRule({ minify: true }), // vgpu: shaders are prepared at build time
    },
  },
};

export default nextConfig;
