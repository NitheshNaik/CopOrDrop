import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Dev only: Next 16 treats 127.0.0.1 as a different origin from localhost and blocks its
  // hot-reload socket, which leaves pages unhydrated (no button works). We browse on 127.0.0.1.
  allowedDevOrigins: ["127.0.0.1"],
  images: {
    // Only closet photos served by our own media route may be resized.
    localPatterns: [{ pathname: "/api/media/**", search: "" }],
  },
};

export default nextConfig;
