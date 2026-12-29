import path from "node:path";
import type { NextConfig } from "next";

const projectRoot = path.resolve(__dirname);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: projectRoot,
  turbopack: {
    root: projectRoot,
  },
  experimental: {
    cpus: 1,
    webpackMemoryOptimizations: true,
  },
  webpack: (config, { dev }) => {
    if (dev) {
      // Hindari PackFileCacheStrategy OOM pada mesin RAM terbatas di Windows
      config.cache = false;
    }
    return config;
  },
};

export default nextConfig;
