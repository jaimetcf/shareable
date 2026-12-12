import { expect, type Locator, type Page } from "@playwright/test";

export const PASSWORD = "correct-horse-battery";

/**
 * The app's form error messages (`<p role="alert">`). Plain `getByRole("alert")`
 * would also match Next.js's hidden route announcer.
 */
export const FORM_ERROR = 'p[role="alert"]';

export type TestUser = { name: string; email: string; password: string };

/** A new user with an email no other test (or earlier run) uses. */
export function newUser(label = "user"): TestUser {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    name: `E2E ${label}`,
    email: `e2e-${label}-${id}@example.com`,
    password: PASSWORD,
  };
}

/** Creates an account through the sign-up form and waits for the dashboard. */
export async function signUp(page: Page, user: TestUser = newUser()) {
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill(user.name);
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Your pages" })).toBeVisible();
  return user;
}

/** Signs in through the sign-in form and waits for the dashboard. */
export async function signIn(page: Page, user: TestUser) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your pages" })).toBeVisible();
}

export type HostedPage = { id: string; fileName: string; keypass: string; shareUrl: string };

/**
 * Uploads an HTML or Markdown file from the dashboard and returns its share link.
 * The link is read the way a user gets it: with the "Share link" button.
 */
export async function hostPage(
  page: Page,
  {
    fileName = "report.html",
    html = "<!DOCTYPE html><title>Report</title><h1>Quarterly report</h1>",
    keypass = "open sesame",
  }: { fileName?: string; html?: string; keypass?: string } = {},
): Promise<HostedPage> {
  await page.getByLabel("HTML or Markdown file").setInputFiles({
    name: fileName,
    mimeType: fileName.endsWith(".md") ? "text/markdown" : "text/html",
    buffer: Buffer.from(html),
  });
  await page.locator("#upload-keypass").fill(keypass);
  await page.getByRole("button", { name: "Host page" }).click();

  // Wait for the new row rather than the "Page hosted." toast: after several
  // uploads, earlier toasts with the same text can still be on screen.
  const row = pageRow(page, fileName);
  await expect(row).toBeVisible();

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await row.getByRole("button", { name: "Share link" }).click();
  let shareUrl = "";
  await expect
    .poll(async () => (shareUrl = await page.evaluate(() => navigator.clipboard.readText())))
    .toMatch(/\/p\/[0-9a-f-]{36}$/);

  const id = new URL(shareUrl).pathname.split("/").pop()!;
  return { id, fileName, keypass, shareUrl };
}

/**
 * Uploads `count` small pages, page-1.html first, and waits for each row.
 * Quicker than calling hostPage() in a loop: it skips reading the share link.
 */
export async function hostPages(page: Page, count: number) {
  for (let i = 1; i <= count; i += 1) {
    const fileName = `page-${i}.html`;
    await page.getByLabel("HTML or Markdown file").setInputFiles({
      name: fileName,
      mimeType: "text/html",
      buffer: Buffer.from(`<h1>${fileName}</h1>`),
    });
    await page.locator("#upload-keypass").fill("open sesame");
    await page.getByRole("button", { name: "Host page" }).click();
    await expect(pageRow(page, fileName)).toBeVisible();
  }
  await expect(page.getByText(`${count} hosted ${count === 1 ? "file" : "files"}`)).toBeVisible();
}

/** The dashboard row for a hosted file. */
export function pageRow(page: Page, fileName: string): Locator {
  return page.getByRole("listitem").filter({ hasText: fileName });
}

/** Enters a keypass on the locked-page screen. */
export async function unlock(page: Page, keypass: string) {
  await page.getByLabel("Keypass").fill(keypass);
  await page.getByRole("button", { name: "Open page" }).click();
}
