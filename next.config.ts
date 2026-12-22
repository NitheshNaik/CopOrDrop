import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    // Only closet photos served by our own media route may be resized.
    localPatterns: [{ pathname: "/api/media/**", search: "" }],
  },
};

export default nextConfig;
