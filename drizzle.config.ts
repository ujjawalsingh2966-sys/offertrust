import { defineConfig } from "drizzle-kit";

// `generate` only diffs the schema files, so no database credentials are needed.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema/index.ts",
  out: "./drizzle",
});
