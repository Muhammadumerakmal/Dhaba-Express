import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  output: "standalone",
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "res.cloudinary.com", pathname: "/*/image/upload/**", search: "" },
      { protocol: "https", hostname: "upload.wikimedia.org", pathname: "/wikipedia/commons/thumb/b/be/Punjabi_Chicken_Karahi.JPG/**", search: "" },
      { protocol: "https", hostname: "thumb.wikimedia.org", pathname: "/wikipedia/commons/thumb/2/25/Briyani_food.jpg/**", search: "" },
    ],
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
      ],
    }];
  },
  cacheComponents: true,
  partialPrefetching: true,
  experimental: process.env.DHABA_BUILD_WORKER_THREADS === "1"
    ? { workerThreads: true, useTypeScriptCli: false, cpus: 2 }
    : {},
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
