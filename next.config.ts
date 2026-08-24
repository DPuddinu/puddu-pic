import { spawnSync } from "node:child_process";
import withSerwistInit from "@serwist/next";
import type { NextConfig } from "next";

const revision =
  spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf-8" }).stdout?.trim() ||
  crypto.randomUUID();

const withSerwist = withSerwistInit({
  swSrc: "app/sw.ts",
  swDest: "public/sw.js",
  scope: "/edit/",
  disable: process.env.NODE_ENV === "development",
  additionalPrecacheEntries: [
    { url: "/edit", revision },
    { url: "/~offline", revision },
    { url: "/models/mediapipe/selfie_segmenter.tflite", revision },
  ],
});

const nextConfig: NextConfig = {
  reactCompiler: true,
  cacheComponents: true,
  serverExternalPackages: ["@huggingface/transformers", "@mediapipe/tasks-vision"],
  images: {
    formats: ["image/avif", "image/webp"],
    qualities: [75, 90],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 2560, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "pub-a4b6d5ea66ab45bc86f016ed8ca084c7.r2.dev",
      },
    ],
  },
  webpack: (config) => {
    config.ignoreWarnings = [
      ...(config.ignoreWarnings ?? []),
      {
        module: /@mediapipe\/tasks-vision/,
        message: /Critical dependency: the request of a dependency is an expression/,
      },
      {
        message: /Circular dependency between chunks with runtime/,
      },
    ];
    config.resolve.alias = {
      ...config.resolve.alias,
      sharp$: false,
      "onnxruntime-node$": false,
    };
    return config;
  },
};

export default withSerwist(nextConfig);
