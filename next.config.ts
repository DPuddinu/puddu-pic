import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "quick-mastiff-29.convex.cloud",
      },
    ],
  },
};

export default nextConfig;
