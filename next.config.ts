import type { NextConfig } from "next";

// Toutes les pages dépendent de l'utilisateur connecté : rendu dynamique classique.
const nextConfig: NextConfig = {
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
