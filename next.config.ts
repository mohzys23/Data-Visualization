import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Ensure bundled gzipped dataset and GISCO NUTS catalogs are traced into Vercel serverless functions
  outputFileTracingIncludes: {
    "/api/**": ["./data/processed/**/*", "./data/geography/**/*"],
  },
};

export default nextConfig;
