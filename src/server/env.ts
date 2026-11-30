import { z } from "zod";
import { decodeKey32 } from "./security/crypto";
import { parsePrivateKey } from "./security/signing";

const REQUIRED_IN_PRODUCTION = ["DOCUMENT_ENCRYPTION_KEY", "SIGNING_PRIVATE_KEY", "CRON_SECRET"];

// Transforms reject with a bare "invalid" issue so error text never carries the secret value.
function checked<T>(parse: (value: string) => T) {
  return z.string().transform((value, ctx) => {
    try {
      return parse(value);
    } catch {
      ctx.issues.push({ code: "custom", message: "invalid", input: value });
      return z.NEVER;
    }
  });
}

const schema = z
  .object({
    APP_URL: z.url(),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    // Optional outside production so tests and local dev boot without secrets; services must fail if absent.
    DOCUMENT_ENCRYPTION_KEY: checked(decodeKey32).optional(),
    SIGNING_PRIVATE_KEY: checked((v) => (parsePrivateKey(v), v)).optional(),
    CRON_SECRET: z.string().min(16).optional(),
    DATABASE_URL: z
      .string()
      .regex(/^(postgres(ql)?|pglite):\/\//)
      .optional(),
    DB_POOL_MAX: z.coerce.number().int().min(1).default(5),
    K_THRESHOLD: z.coerce.number().int().min(3).default(5),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV !== "production") return;
    for (const name of REQUIRED_IN_PRODUCTION) {
      if (value[name as keyof typeof value] === undefined) {
        ctx.addIssue({ code: "custom", path: [name], message: "missing" });
      }
    }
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
