import type { NextConfig } from "next";

const apiInternalUrl = process.env.API_INTERNAL_URL || "http://localhost:8080";

const nextConfig: NextConfig = {
  experimental: {
    // E-book PDFs (max 15 MB) are uploaded through the /api/v1 proxy below;
    // the default proxy body limit is 10 MB.
    proxyClientMaxBodySize: "16mb",
  },
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${apiInternalUrl}/api/v1/:path*`,
      },
      {
        source: "/docs",
        destination: `${apiInternalUrl}/docs`,
      },
      {
        source: "/docs/:path*",
        destination: `${apiInternalUrl}/docs/:path*`,
      },
    ];
  },
};

export default nextConfig;
