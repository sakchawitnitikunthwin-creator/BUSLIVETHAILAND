import type { NextConfig } from "next";

// Static export: the passenger/operator/admin UI is plain static assets on Cloudflare
// (no Worker CPU per page view), and all data comes from the separate Workers API.
const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  reactStrictMode: true,
  transpilePackages: ["@blt/shared"],
  images: { unoptimized: true },
};

export default config;
