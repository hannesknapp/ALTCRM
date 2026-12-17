import path from "node:path";
import { defineConfig } from "vitest/config";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";

// Worker tests run inside workerd with local D1, R2, KV and the Workspace Durable Object.
export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        remoteBindings: false,
        miniflare: {
          r2Buckets: ["FILES"],
          bindings: {
            TEST_MIGRATIONS: migrations,
            DEV_MODE: "false",
            OWNER_EMAIL: "",
            CF_API_TOKEN: "",
            APP_URL: "https://hq.test",
            MCP_RESOURCE: "https://hq.test/mcp",
          },
        },
      }),
    ],
    resolve: { alias: { "@shared": path.resolve(import.meta.dirname, "src/shared") } },
    test: {
      include: ["test/**/*.test.ts"],
      setupFiles: ["./test/setup.ts"],
    },
  };
});
