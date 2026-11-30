import { expect, test } from "@playwright/test";
import { login, loggedIn } from "./helpers";

const ORIGIN = "http://localhost:3100";
const json = (data: unknown) => ({ data, headers: { origin: ORIGIN } });

test("candidate sees offers and accepts one", async ({ page }) => {
  await login(page, "asha@students.example");
  await expect(page.getByRole("heading", { name: "My offers" })).toBeVisible();
  page.on("dialog", (d) => void d.accept());
  const card = page.getByRole("listitem").filter({ hasText: "Globex Systems" });
  await card.getByRole("button", { name: /Accept offer/ }).click();
  await expect(card.getByText(/ACCEPTED|Accepted/).first()).toBeVisible();
});

test("HR issues an offer and sees its code", async ({ page }) => {
  await login(page, "hr@acme.example");
  await page.goto("/hr/issue");
  await page.getByLabel("Candidate name").fill("Nisha Patel");
  await page.getByLabel("Candidate email").fill("nisha@students.example");
  await page.getByLabel("Role title").fill("Platform Engineer");
  await page.getByLabel(/Total CTC/).fill("1600000");
  await page.getByLabel(/Fixed/).fill("1000000");
  await page.getByLabel(/Variable/).fill("500000");
  const d = (days: number) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
  await page.getByLabel("Joining date").fill(d(45));
  await page.getByLabel("Offer valid until").fill(d(30));
  await page.getByRole("button", { name: "Issue offer" }).click();
  await expect(page.getByText(/Offer OT-\d{4}-\w{4}-\w{4} created/)).toBeVisible();
});

test("candidate uploading an unknown portal code sees rejection and a specific reason", async ({
  page,
}) => {
  await login(page, "ravi@students.example");
  await page.goto("/candidate/upload");
  await page.setInputFiles('input[type="file"]', "fixtures/scam.pdf");
  await page.getByRole("button", { name: "Check this letter" }).click();
  await expect(page.getByRole("heading", { name: /Result for/ })).toBeVisible();
  await expect(page.getByText("Rejected", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Why" })).toBeVisible();
  await expect(page.getByText(/no issuer registered that code/i).first()).toBeVisible();
});

test("consent: HR requests, candidate approves partially then revokes, HR read is blocked", async ({
  browser,
}) => {
  const hr = await loggedIn(browser, "hr@acme.example");
  const candidate = await loggedIn(browser, "ravi@students.example");
  const created = await hr.page.request.post("/api/consent/requests", {
    ...json({
      candidateEmail: "ravi@students.example",
      fields: ["company", "role", "ctc"],
      purpose: "Confirming competing offers to plan our recruitment.",
      expiresInDays: 7,
    }),
  });
  expect(created.status()).toBe(201);

  const page = candidate.page;
  page.on("dialog", (d) => void d.accept());
  await page.goto("/candidate/consent");
  await page.getByRole("checkbox", { name: /Total CTC/ }).uncheck();
  await page
    .getByRole("checkbox", { name: /Globex|Acme/ })
    .first()
    .check();
  await page
    .getByRole("button", { name: /Approve/ })
    .first()
    .click();
  await expect(page.getByRole("button", { name: /Revoke access for Acme/ })).toBeVisible();

  const read = await hr.page.request.get("/api/consent/shared");
  expect(read.status()).toBe(200);
  expect(await read.text()).not.toMatch(/ctcTotal|"ctc"/);

  await page.reload();
  await page.getByRole("button", { name: /Revoke access for Acme/ }).click();
  await expect(page.getByRole("button", { name: /Revoke access for Acme/ })).toHaveCount(0);
  expect((await hr.page.request.get("/api/consent/shared")).status()).toBe(403);
  await hr.context.close();
  await candidate.context.close();
});

test("admin sees reports and appeals", async ({ page }) => {
  await login(page, "admin@offertrust.demo");
  await page.goto("/admin/reports");
  await expect(page.getByRole("heading", { name: "Fraud reports" })).toBeVisible();
  await expect(page.getByText(/SUBSTANTIATED/i).first()).toBeVisible();
  await page.goto("/admin/appeals");
  await expect(page.getByRole("heading", { name: "Appeals" })).toBeVisible();
  await expect(page.getByText("Open", { exact: true }).first()).toBeVisible();
});

test("a tampered signed letter is rejected with an issuer mismatch", async ({ page }) => {
  await login(page, "ravi@students.example");
  await page.goto("/candidate/upload");
  await page.setInputFiles('input[type="file"]', "fixtures/tampered.pdf");
  await page.getByRole("button", { name: "Check this letter" }).click();
  await expect(page.getByText("Rejected", { exact: true })).toBeVisible();
  await expect(page.getByText(/issuer record mismatch/i)).toBeVisible();
});

test("candidate profile and privacy changes persist across reload", async ({ page }) => {
  await login(page, "asha@students.example");
  await page.goto("/settings");
  await page.getByLabel("Full name").fill("Asha Profile Test");
  await page.getByLabel("Academic program").fill("Computer Science");
  await page.getByLabel("Graduation year").fill("2028");
  await page.getByLabel(/Allow related recruiters/).uncheck();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status")).toContainText("Profile saved.");
  await page.reload();
  await expect(page.getByLabel("Full name")).toHaveValue("Asha Profile Test");
  await expect(page.getByLabel(/Allow related recruiters/)).not.toBeChecked();
});
