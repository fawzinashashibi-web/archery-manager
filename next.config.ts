import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Autorise les appareils du réseau Tailscale à charger les ressources du serveur Next.js en développement.
  allowedDevOrigins: ["100.76.119.100"],
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
