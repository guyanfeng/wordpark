import type { NextConfig } from "next";

const productionBuild = process.env.NODE_ENV === "production";
if (productionBuild && process.env.NEXT_PUBLIC_API_BASE?.trim()) {
  throw new Error(
    "NEXT_PUBLIC_API_BASE must be empty for production builds; demo mode is limited to `npm run dev`.",
  );
}
if (productionBuild && process.env.DEMO_MODE) {
  throw new Error("DEMO_MODE cannot be used for a production build.");
}

const nextConfig: NextConfig = {
  agentRules: false,
  output: "export",
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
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
