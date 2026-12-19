import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "postgres"],
  // the schema is read at runtime: make sure Vercel ships it with every function
  outputFileTracingIncludes: { "/**": ["./db/schema.sql"] },
};

export default nextConfig;
