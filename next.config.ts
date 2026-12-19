import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: [
    'mensurable-destroyable-dorie.ngrok-free.dev',
    '*.ngrok-free.dev',
    'localhost:3000',
  ],
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/clips/:path*',
          destination: '/api/clips/:path*',
        },
      ],
    };
  },
};

export default nextConfig;
