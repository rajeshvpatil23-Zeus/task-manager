import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets a second dev server (e.g. a preview on another port) run beside the main one
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["@prisma/client", "bcryptjs"],
  experimental: {
    serverActions: { bodySizeLimit: "1mb" },
    // Keep pages you've just visited in the browser for a minute, so switching boards back and forth
    // is instant. Any change you make (server action + revalidatePath) clears this cache straight away.
    staleTimes: { dynamic: 60, static: 300 },
  },
};

export default nextConfig;
