import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "quick-mastiff-29.convex.cloud",
      },
      {
        protocol: "https",
        hostname: "pub-a4b6d5ea66ab45bc86f016ed8ca084c7.r2.dev",
      },
    ],
  },
};

export default nextConfig;
