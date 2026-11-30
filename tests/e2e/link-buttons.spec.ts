import { expect, test } from "@playwright/test";
import { login } from "./helpers";

for (const [scheme, foreground] of [
  ["light", "rgb(255, 255, 255)"],
  ["dark", "rgb(6, 35, 31)"],
] as const) {
  test(`primary link button keeps readable text in ${scheme} mode`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: scheme });
    try {
      const page = await context.newPage();
      await login(page, "asha@students.example");
      const upload = page.getByRole("link", { name: "Upload a letter", exact: true });
      await expect(upload).toHaveCSS("color", foreground);
      const colors = await upload.evaluate((node) => {
        const style = getComputedStyle(node);
        return { foreground: style.color, background: style.backgroundColor };
      });
      expect(colors.foreground).not.toBe(colors.background);
      await upload.click();
      await expect(
        page.getByRole("heading", { name: "Upload an offer letter", exact: true }),
      ).toBeVisible();
    } finally {
      await context.close();
    }
  });
}
