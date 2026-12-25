import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Dev only: Next 16 treats 127.0.0.1 as a different origin from localhost and blocks its
  // hot-reload socket, which leaves pages unhydrated (no button works). We browse on 127.0.0.1.
  allowedDevOrigins: ["127.0.0.1"],
  images: {
    // Our media route resizes (lib/media/thumbs.ts). Next's own optimizer fetches images from
    // inside the server without a Host header, which the localhost guard in src/proxy.ts refuses.
    loader: "custom",
    loaderFile: "./src/lib/media/image-loader.ts",
  },
};

export default nextConfig;
