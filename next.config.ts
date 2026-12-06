import type { NextConfig } from "next";

// Plain Next 16 on Node, with proxy.ts for sign-in.
const nextConfig: NextConfig = {
  serverExternalPackages: ["@libsql/client"],
  // The repo keeps its own agent notes; the dev server writes none.
  agentRules: false,
  // The build a page was made in, written into its code, so a page left open across a release can tell (app/production-line/release-watch.ts).
  env: { TSDPL_BUILD: process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || process.env.TSDPL_BUILD || "" },
};

export default nextConfig;
