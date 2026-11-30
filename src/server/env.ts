import { z } from "zod";

const schema = z.object({
  APP_URL: z.url(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export type Env = z.infer<typeof schema>;

/** Throws an error naming each missing or invalid variable; values are never included. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  const names = new Set(result.error.issues.map((issue) => String(issue.path[0])));
  const details = [...names].map(
    (name) => `${name} (${source[name] === undefined ? "missing" : "invalid"})`,
  );
  throw new Error(`Invalid environment variables: ${details.join(", ")}`);
}

export const env = parseEnv(process.env);
