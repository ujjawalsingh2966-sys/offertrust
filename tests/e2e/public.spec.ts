import { expect, test } from "@playwright/test";

test("genuine letter is verified in the browser, tampered one is not", async ({ page }) => {
  await page.goto("/verify");
  await page.setInputFiles("#file", "fixtures/genuine.pdf");
  await page.getByRole("button", { name: /check|verify/i }).click();
  await expect(page.getByText(/Verified: this letter matches/)).toBeVisible();

  await page.reload();
  await page.setInputFiles("#file", "fixtures/tampered.pdf");
  await page.getByRole("button", { name: /check|verify/i }).click();
  await expect(page.getByText(/Not registered|does not match/)).toBeVisible();
  await expect(page.getByText(/Verified: this letter matches/)).toHaveCount(0);
});

test("blacklist and transparency render seeded data", async ({ page }) => {
  await page.goto("/blacklist");
  await expect(page.getByRole("heading", { name: "Public blacklist" })).toBeVisible();
  await expect(page.getByText("QuickHire Careers")).toBeVisible();
  await page.goto("/transparency");
  await expect(page.getByRole("heading", { name: "Transparency" })).toBeVisible();
  await expect(page.getByText("Globex Systems").first()).toBeVisible();
});
