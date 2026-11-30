import { afterEach, describe, expect, it, vi } from "vitest";

const valid = { APP_URL: "http://localhost:3000", NODE_ENV: "test" };

// env.ts parses process.env on import, so every test imports it fresh with a controlled environment.
async function loadEnvModule(appUrl: string | undefined) {
  vi.resetModules();
  vi.stubEnv("APP_URL", appUrl);
  return import("../../src/server/env");
}

function errorOf(
  parseEnv: (source: Record<string, string | undefined>) => unknown,
  source: Record<string, string | undefined>,
) {
  try {
    parseEnv(source);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected parseEnv to throw");
}

afterEach(() => vi.unstubAllEnvs());

describe("parseEnv", () => {
  it("accepts a valid environment and defaults NODE_ENV", async () => {
    const { parseEnv } = await loadEnvModule(valid.APP_URL);
    expect(parseEnv(valid).APP_URL).toBe("http://localhost:3000");
    expect(parseEnv({ APP_URL: valid.APP_URL }).NODE_ENV).toBe("development");
  });

  it("names a missing variable", async () => {
    const { parseEnv } = await loadEnvModule(valid.APP_URL);
    expect(errorOf(parseEnv, { NODE_ENV: "test" })).toBe(
      "Invalid environment variables: APP_URL (missing)",
    );
  });

  it("names every invalid variable but never prints its value", async () => {
    const { parseEnv } = await loadEnvModule(valid.APP_URL);
    const message = errorOf(parseEnv, { APP_URL: "s3cret-not-a-url", NODE_ENV: "hunter2" });
    expect(message).toContain("APP_URL (invalid)");
    expect(message).toContain("NODE_ENV (invalid)");
    expect(message).not.toContain("s3cret-not-a-url");
    expect(message).not.toContain("hunter2");
  });
});

describe("secrets and thresholds", () => {
  const keys = {
    DOCUMENT_ENCRYPTION_KEY: "NSW9EbgLX75ytTb0ZyTy9/oqc3s2XbXdITIAopt8DNY=",
    SIGNING_PRIVATE_KEY: "MC4CAQAwBQYDK2VwBCIEICfkYEYp2vDCOPBZObyZmxo62rB7vgGuokrA2YK5H555",
    CRON_SECRET: "860f662e29c26697c0ae7dd6ef3efb9ce6de8dc165a0813c",
  };

  it("defaults K_THRESHOLD to 5 and rejects values below 3", async () => {
    const { parseEnv } = await loadEnvModule(valid.APP_URL);
    expect(parseEnv(valid).K_THRESHOLD).toBe(5);
    expect(parseEnv({ ...valid, K_THRESHOLD: "3" }).K_THRESHOLD).toBe(3);
    expect(errorOf(parseEnv, { ...valid, K_THRESHOLD: "2" })).toContain("K_THRESHOLD (invalid)");
    expect(errorOf(parseEnv, { ...valid, K_THRESHOLD: "abc" })).toContain("K_THRESHOLD (invalid)");
  });

  it("decodes a valid encryption key to 32 bytes", async () => {
    const { parseEnv } = await loadEnvModule(valid.APP_URL);
    expect(parseEnv({ ...valid, ...keys }).DOCUMENT_ENCRYPTION_KEY).toHaveLength(32);
  });

  it("rejects malformed keys without printing them", async () => {
    const { parseEnv } = await loadEnvModule(valid.APP_URL);
    const message = errorOf(parseEnv, {
      ...valid,
      DOCUMENT_ENCRYPTION_KEY: "too-short-secret",
      SIGNING_PRIVATE_KEY: "not-a-key-secret",
      CRON_SECRET: "short",
    });
    expect(message).toContain("DOCUMENT_ENCRYPTION_KEY (invalid)");
    expect(message).toContain("SIGNING_PRIVATE_KEY (invalid)");
    expect(message).toContain("CRON_SECRET (invalid)");
    expect(message).not.toContain("secret");
  });

  it("requires all three secrets in production", async () => {
    const { parseEnv } = await loadEnvModule(valid.APP_URL);
    const production = { APP_URL: valid.APP_URL, NODE_ENV: "production" };
    expect(errorOf(parseEnv, production)).toBe(
      "Invalid environment variables: DOCUMENT_ENCRYPTION_KEY (missing), SIGNING_PRIVATE_KEY (missing), CRON_SECRET (missing)",
    );
    expect(parseEnv({ ...production, ...keys }).NODE_ENV).toBe("production");
  });
});

describe("module load", () => {
  it("exports the parsed environment when valid", async () => {
    const { env } = await loadEnvModule(valid.APP_URL);
    expect(env.APP_URL).toBe(valid.APP_URL);
  });

  it("throws on import without leaking the value when a variable is invalid", async () => {
    const attempt = loadEnvModule("s3cret-not-a-url");
    await expect(attempt).rejects.toThrow("APP_URL (invalid)");
    await expect(attempt).rejects.not.toThrow("s3cret-not-a-url");
  });

  it("throws on import when a variable is missing", async () => {
    await expect(loadEnvModule(undefined)).rejects.toThrow("APP_URL (missing)");
  });
});
