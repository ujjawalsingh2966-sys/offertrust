import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DARK, LIGHT, PAIRS, contrast } from "../../src/lib/design-tokens";

describe("design tokens", () => {
  for (const [name, palette] of [
    ["light", LIGHT],
    ["dark", DARK],
  ] as const) {
    it.each(PAIRS)(`${name}: %s on %s is at least %s:1`, (fg, bg, min) => {
      expect(contrast(palette[fg], palette[bg])).toBeGreaterThanOrEqual(min);
    });
  }

  it("computes known ratios", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 0);
  });

  it("globals.css declares the same values", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    const [theme, dark] = css.split("prefers-color-scheme: dark");
    for (const [palette, block] of [
      [LIGHT, theme],
      [DARK, dark],
    ] as const) {
      for (const [k, v] of Object.entries(palette)) {
        expect(block).toContain(`--color-${k}: ${v};`);
      }
    }
  });
});
