import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { collectRoutes, renderTable } from "../../scripts/gen-api-table";

const readme = readFileSync("README.md", "utf8");

function between(start: string, end: string): string {
  const from = readme.indexOf(start);
  const to = readme.indexOf(end);
  if (from < 0 || to < from) throw new Error(`README is missing ${start} ... ${end}`);
  return readme.slice(from + start.length, to);
}

// Cell-wise so Prettier's column padding does not matter.
const rows = (table: string) =>
  table
    .split("\n")
    .filter((l) => l.startsWith("|") && !/^\|\s*(Method|-)/.test(l))
    .map((l) =>
      l
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim().replaceAll("`", ""))
        .join(" | "),
    );

describe("README", () => {
  it("API table matches the route files (run `npm run docs:api` after changing routes)", () => {
    const documented = new Set(rows(between("<!-- API:START -->", "<!-- API:END -->")));
    const actual = new Set(rows(renderTable()));
    const missing = [...actual].filter((r) => !documented.has(r));
    const stale = [...documented].filter((r) => !actual.has(r));
    expect({ missingFromReadme: missing, notInCode: stale }).toEqual({
      missingFromReadme: [],
      notInCode: [],
    });
    expect(collectRoutes().length).toBeGreaterThan(0);
  });

  it("every file path in the coverage and security tables exists", () => {
    const section =
      between("<!-- COVERAGE:START -->", "<!-- COVERAGE:END -->") +
      between("<!-- SECURITY:START -->", "<!-- SECURITY:END -->");
    const paths = [
      ...section.matchAll(/`((?:src|tests|scripts|fixtures|docs|drizzle)\/[^`\s]+)`/g),
    ].map((m) => m[1]!);
    expect(paths.length).toBeGreaterThan(50);
    expect(paths.filter((p) => !existsSync(p))).toEqual([]);
  });

  it("covers all 34 checklist ids and the AI row", () => {
    const ids = [..."ECHVTBX"].flatMap((p) =>
      Array.from(
        { length: { E: 5, C: 6, H: 6, V: 5, T: 4, B: 4, X: 4 }[p]! },
        (_, i) => `${p}${i + 1}`,
      ),
    );
    const table = between("<!-- COVERAGE:START -->", "<!-- COVERAGE:END -->");
    for (const id of [...ids, "AI"]) expect(table).toMatch(new RegExp(`^\\| ${id}\\s+\\|`, "m"));
    expect(ids).toHaveLength(34);
  });

  it("states no test counts or percentages (Requirement 53.8)", () => {
    expect(readme).not.toMatch(/\b\d+\s+(unit |integration |e2e )?(tests?|specs?|test cases)\b/i);
    expect(readme).not.toMatch(/\d\s*%/);
  });
});
