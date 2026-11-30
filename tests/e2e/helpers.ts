import { expect, type Browser, type Page } from "@playwright/test";

export const PASSWORD = "Demo@12345!";
export const HOME: Record<string, RegExp> = {
  candidate: /\/candidate$/,
  hr: /\/hr$/,
  company: /\/company$/,
  coordinator: /\/coordinator$/,
  admin: /\/admin$/,
};

export async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** A fresh browser context (own cookies) logged in as `email`. */
export async function loggedIn(browser: Browser, email: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page, email);
  return { context, page };
}
