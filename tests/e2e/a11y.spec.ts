import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { login } from "./helpers";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
async function check(page: import("@playwright/test").Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
    path,
  ).toEqual([]);
}

for (const path of ["/", "/login", "/register", "/verify", "/transparency", "/blacklist"]) {
  test(`axe: public ${path}`, async ({ page }) => check(page, path));
}

const ROLES: Array<[string, string, string[]]> = [
  ["candidate", "asha@students.example", ["/candidate", "/settings"]],
  ["hr", "hr@acme.example", ["/hr"]],
  ["company", "companyadmin@acme.example", ["/company"]],
  ["coordinator", "coordinator@demo-institute.example", ["/coordinator"]],
  ["admin", "admin@offertrust.demo", ["/admin", "/admin/audit", "/admin/orgs"]],
];
for (const [role, email, paths] of ROLES) {
  test(`axe: ${role} pages`, async ({ page }) => {
    await login(page, email);
    for (const p of paths) await check(page, p);
  });
}
