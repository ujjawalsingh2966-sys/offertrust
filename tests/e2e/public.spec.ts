import { expect, test } from "@playwright/test";

test("genuine letter is verified in the browser, tampered one is not", async ({ page }) => {
  await page.goto("/verify?code=OT-2025-7K3M-Q9XA");
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(page.getByText(/Verified record: this offer code is registered/)).toBeVisible();

  await page.goto("/verify/OT-2025-7K3M-Q9XA");
  await expect(page.getByLabel("Offer code (optional)")).toHaveValue("OT-2025-7K3M-Q9XA");
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(page.getByText(/Verified record: this offer code is registered/)).toBeVisible();

  await page.goto("/verify");
  await page.setInputFiles("#file", "fixtures/genuine.pdf");
  await page.getByRole("button", { name: /check|verify/i }).click();
  await expect(page.getByText(/Verified: this letter matches/)).toBeVisible();

  await page.reload();
  await page.setInputFiles("#file", "fixtures/tampered.pdf");
  await page.getByRole("button", { name: /check|verify/i }).click();
  await expect(page.getByText(/Not registered:|Document does not match|Rejected:/)).toBeVisible();
  await expect(page.getByText(/Verified: this letter matches/)).toHaveCount(0);
});

test("blacklist and transparency render seeded data", async ({ page }) => {
  await page.goto("/blacklist");
  await expect(page.getByRole("heading", { name: "Public blacklist" })).toBeVisible();
  await expect(page.getByText("QuickHire Careers")).toBeVisible();
  await page.goto("/transparency");
  await expect(page.getByRole("heading", { name: "Transparency" })).toBeVisible();
  await expect(page.getByText("Globex Systems").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Offers by pay band" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Not enough data" }).first()).toBeVisible();
});

test("login page lists all five demo role accounts and fills email", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Evaluator demo accounts" })).toBeVisible();
  await expect(page.getByText("asha@students.example")).toBeVisible();
  await expect(page.getByText("hr@acme.example")).toBeVisible();
  await expect(page.getByText("companyadmin@acme.example")).toBeVisible();
  await expect(page.getByText("coordinator@demo-institute.example")).toBeVisible();
  await expect(page.getByText("admin@offertrust.demo")).toBeVisible();
  await page.getByRole("button", { name: "Use HR" }).click();
  await expect(page.getByLabel("Email")).toHaveValue("hr@acme.example");
  await expect(page.getByLabel("Password")).toHaveValue("Demo@12345!");
});

test("homepage shows evaluator demo launchpad and signs in across roles", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Evaluator demo launchpad" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in as Candidate" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in as HR" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in as Company Admin" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in as Coordinator" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in as Platform Admin" })).toBeVisible();
  await page.getByRole("button", { name: "Sign in as Candidate" }).click();
  await expect(page).toHaveURL(/\/candidate$/);
});
