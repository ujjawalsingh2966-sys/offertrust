import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PUBLIC_NAV, ROLE_HOME, ROLE_NAV } from "../../src/lib/nav";

const APP = join(__dirname, "../../src/app");

/** Every page.tsx under src/app as a URL path; route groups "(x)" vanish, "[id]" stays a param. */
function routes(dir = APP, base = ""): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) {
      if (e.name === "page.tsx") out.push(base || "/");
      continue;
    }
    if (e.name === "api") continue;
    const seg = e.name.startsWith("(") ? "" : `/${e.name}`;
    out.push(...routes(join(dir, e.name), base + seg));
  }
  return out;
}
const PAGES = new Set(routes());

describe("nav", () => {
  const all = [
    ...Object.entries(ROLE_NAV).map(([k, v]) => [k, v] as const),
    ["PUBLIC", PUBLIC_NAV] as const,
  ];
  it.each(all)("%s links only to existing pages, with no duplicates", (_role, items) => {
    for (const i of items) expect(PAGES, i.href).toContain(i.href);
    expect(new Set(items.map((i) => i.href)).size).toBe(items.length);
    expect(new Set(items.map((i) => i.label)).size).toBe(items.length);
  });
  it("every role home exists", () => {
    for (const h of Object.values(ROLE_HOME)) expect(PAGES).toContain(h);
  });
  it("page scan finds the app", () => expect(existsSync(APP) && PAGES.size > 20).toBe(true));
});
