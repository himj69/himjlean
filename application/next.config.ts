import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: "32kb",
    },
    // Les liens de l’espace se préchargent au survol : une page préchargée sert 30 s au plus.
    staleTimes: {
      static: 30,
    },
  },
  turbopack: {
    root: projectRoot,
  },
};

export default nextConfig;
