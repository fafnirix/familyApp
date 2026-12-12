import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Zdieľaný balík je v TypeScripte bez buildu.
  transpilePackages: ["@family/shared"],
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
