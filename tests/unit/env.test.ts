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
