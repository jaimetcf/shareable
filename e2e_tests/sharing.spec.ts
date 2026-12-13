import type { Browser, Page } from "@playwright/test";
import { Client } from "pg";

import { E2E_DATABASE_URL } from "./e2e-database";
import { expect, test, uniqueClientIp } from "./fixtures";

import { FORM_ERROR, hostPage, pageRow, signUp, unlock, type HostedPage } from "./helpers";

const HTML = "<!DOCTYPE html><title>Report</title><h1>Quarterly report</h1>";

/** A browser window for someone with no account and no cookies. */
async function visitor(browser: Browser) {
  const context = await browser.newContext();
  return { context, page: await context.newPage() };
}

let owner: Page;
let hosted: HostedPage;

test.beforeEach(async ({ page }) => {
  owner = page;
  await signUp(owner);
  hosted = await hostPage(owner, { fileName: "report.html", html: HTML, keypass: "open sesame" });
});

test.describe("the keypass screen (/p/[id])", () => {
  test("asks a visitor for the keypass without showing the page", async ({ browser }) => {
    const { context, page } = await visitor(browser);
    await page.goto(hosted.shareUrl);

    const dialog = page.getByRole("dialog", { name: "This page is locked" });
    await expect(dialog).toContainText("Enter the keypass to open report.html.");
    await expect(page.getByText("Quarterly report")).toBeHidden();
    await expect(page).toHaveTitle("Locked page · Shareable");
    await context.close();
  });

  test("cannot be closed with Escape", async ({ browser }) => {
    const { context, page } = await visitor(browser);
    await page.goto(hosted.shareUrl);
    await page.keyboard.press("Escape");

    await expect(page.getByRole("dialog", { name: "This page is locked" })).toBeVisible();
    await context.close();
  });

  test("tells search engines not to index it", async ({ browser }) => {
    const { context, page } = await visitor(browser);
    await page.goto(hosted.shareUrl);

    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex.*nofollow/,
    );
    await context.close();
  });

  test("rejects a wrong keypass", async ({ browser }) => {
    const { context, page } = await visitor(browser);
    await page.goto(hosted.shareUrl);
    await unlock(page, "wrong keypass");

    await expect(page.locator(FORM_ERROR)).toHaveText("That keypass does not match this page.");
    await expect(page).toHaveURL(hosted.shareUrl);
    expect((await context.cookies()).map((c) => c.name)).not.toContain("shareable_pass");
    await context.close();
  });

  test("clears the wrong-keypass error when the visitor types again", async ({ browser }) => {
    const { context, page } = await visitor(browser);
    await page.goto(hosted.shareUrl);
    await unlock(page, "wrong keypass");
    await expect(page.locator(FORM_ERROR)).toBeVisible();

    await page.getByLabel("Keypass").press("o");
    await expect(page.locator(FORM_ERROR)).toBeHidden();
    await context.close();
  });

  test("shows the not-found page for an unknown page", async ({ page }) => {
    await page.goto(`/p/${crypto.randomUUID()}`);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });

  test("shows the not-found page for a malformed link", async ({ page }) => {
    await page.goto("/p/not-a-page-id");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });

  test("shows the not-found page, with a 404, for the view of an unknown page", async ({
    page,
  }) => {
    const response = await page.goto(`/p/${crypto.randomUUID()}/view`);
    expect(response!.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

    // The owner is signed in, so "Back home" leads to their dashboard.
    await page.getByRole("link", { name: "Back home" }).click();
    await expect(page.getByRole("heading", { name: "Your pages" })).toBeVisible();
  });

  test("shows the not-found page, with a 404, for the view of a malformed link", async ({
    page,
  }) => {
    const response = await page.goto("/p/not-a-page-id/view");
    expect(response!.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });
});

test.describe("unlocking and viewing (/p/[id]/view)", () => {
  test("the right keypass opens the page", async ({ browser }) => {
    const { context, page } = await visitor(browser);
    await page.goto(hosted.shareUrl);
    await unlock(page, "open sesame");

    await expect(page).toHaveURL(`${hosted.shareUrl}/view`);
    await expect(page.getByRole("heading", { name: "Quarterly report" })).toBeVisible();
    await context.close();
  });

  test("serves the HTML exactly as uploaded", async ({ browser }) => {
    const { context, page } = await visitor(browser);
    await page.goto(hosted.shareUrl);
    await unlock(page, "open sesame");
    await page.waitForURL("**/view");

    const response = await page.request.get(`${hosted.shareUrl}/view`);
    expect(await response.text()).toBe(HTML);
    await context.close();
  });

  test("stores access in a cookie scripts cannot read, limited to that page", async ({
    browser,
  }) => {
    const { context, page } = await visitor(browser);
    await page.goto(hosted.shareUrl);
    await unlock(page, "open sesame");
    await page.waitForURL("**/view");

    const cookie = (await context.cookies()).find((c) => c.name === "shareable_pass");
    expect(cookie).toMatchObject({
      httpOnly: true,
      sameSite: "Lax",
      path: `/p/${hosted.id}`,
    });
    const hoursLeft = (cookie!.expires * 1000 - Date.now()) / 3_600_000;
    expect(hoursLeft).toBeGreaterThan(11.9);
    expect(hoursLeft).toBeLessThanOrEqual(12);
    await context.close();
  });

  test("goes straight to the page on a later visit", async ({ browser }) => {
    const { context, page } = await visitor(browser);
    await page.goto(hosted.shareUrl);
    await unlock(page, "open sesame");
    await page.waitForURL("**/view");

    await page.goto(hosted.shareUrl);
    await expect(page).toHaveURL(`${hosted.shareUrl}/view`);
    await expect(page.getByRole("heading", { name: "Quarterly report" })).toBeVisible();
    await context.close();
  });

  test("sends a visitor without access back to the keypass screen", async ({ browser }) => {
    const { context, page } = await visitor(browser);
    await page.goto(`${hosted.shareUrl}/view`);

    await expect(page).toHaveURL(hosted.shareUrl);
    await expect(page.getByRole("dialog", { name: "This page is locked" })).toBeVisible();
    await context.close();
  });

  test("access to one page does not open another", async ({ browser }) => {
    const other = await hostPage(owner, { fileName: "other.html", keypass: "other pass" });
    const { context, page } = await visitor(browser);
    await page.goto(hosted.shareUrl);
    await unlock(page, "open sesame");
    await page.waitForURL("**/view");

    await page.goto(`${other.shareUrl}/view`);
    await expect(page).toHaveURL(other.shareUrl);
    await expect(page.getByRole("dialog", { name: "This page is locked" })).toBeVisible();
    await context.close();
  });

  test("the owner also needs the keypass", async () => {
    await owner.goto(hosted.shareUrl);
    await expect(owner.getByRole("dialog", { name: "This page is locked" })).toBeVisible();
  });
});

test.describe("too many wrong keypasses", () => {
  /** A visitor with an IP address of their own, unlike visitor(). */
  async function visitorElsewhere(browser: Browser) {
    const context = await browser.newContext({
      extraHTTPHeaders: { "x-forwarded-for": uniqueClientIp() },
    });
    return { context, page: await context.newPage() };
  }

  async function setNewKeypass(keypass: string) {
    const row = pageRow(owner, "report.html");
    await row.getByLabel("New keypass for report.html").fill(keypass);
    await row.getByRole("button", { name: "Set keypass" }).click();
    await expect(owner.getByText("Keypass updated.")).toBeVisible();
  }

  test("after 5 wrong keypasses, refuses the right one too, but only for that visitor", async ({
    browser,
  }) => {
    const { context, page } = await visitorElsewhere(browser);
    await page.goto(hosted.shareUrl);
    for (let i = 1; i <= 5; i += 1) {
      await unlock(page, `wrong keypass ${i}`);
      await expect(page.locator(FORM_ERROR)).toHaveText("That keypass does not match this page.");
    }

    await unlock(page, "open sesame");
    await expect(page.locator(FORM_ERROR)).toHaveText(
      "Too many wrong keypasses for this page. Try again in 1 minute.",
    );
    await expect(page).toHaveURL(hosted.shareUrl);
    expect((await context.cookies()).map((c) => c.name)).not.toContain("shareable_pass");

    // Clearing cookies or opening a new window doesn't help.
    await context.clearCookies();
    await page.reload();
    await unlock(page, "open sesame");
    await expect(page.locator(FORM_ERROR)).toContainText("Too many wrong keypasses");

    const other = await visitorElsewhere(browser);
    await other.page.goto(hosted.shareUrl);
    await unlock(other.page, "open sesame");
    await expect(other.page).toHaveURL(`${hosted.shareUrl}/view`);

    await context.close();
    await other.context.close();
  });

  test("a page at its daily limit refuses everyone until the owner sets a new keypass", async ({
    browser,
  }) => {
    // This visitor got in before the limit was reached.
    const early = await visitorElsewhere(browser);
    await early.page.goto(hosted.shareUrl);
    await unlock(early.page, "open sesame");
    await early.page.waitForURL("**/view");

    // Stands in for 100 wrong keypasses from many addresses.
    const db = new Client({ connectionString: E2E_DATABASE_URL });
    await db.connect();
    const result = await db.query(
      `UPDATE unlock_limit SET tries = 100 WHERE page_id = $1 AND scope = 'page'`,
      [hosted.id],
    );
    await db.end();
    expect(result.rowCount).toBe(1);

    const { context, page } = await visitorElsewhere(browser);
    await page.goto(hosted.shareUrl);
    await unlock(page, "open sesame");
    await expect(page.locator(FORM_ERROR)).toHaveText(
      "Too many wrong keypasses for this page. Try again in 24 hours.",
    );

    // Access that was already given keeps working.
    await early.page.reload();
    await expect(early.page.getByRole("heading", { name: "Quarterly report" })).toBeVisible();

    await setNewKeypass("brand new pass");
    await unlock(page, "brand new pass");
    await expect(page).toHaveURL(`${hosted.shareUrl}/view`);

    await context.close();
    await early.context.close();
  });
});

test.describe("owner changes", () => {
  test("changing the keypass locks out visitors who already unlocked it", async ({
    browser,
  }) => {
    const { context, page } = await visitor(browser);
    await page.goto(hosted.shareUrl);
    await unlock(page, "open sesame");
    await page.waitForURL("**/view");

    const row = pageRow(owner, "report.html");
    await row.getByLabel("New keypass for report.html").fill("brand new pass");
    await row.getByRole("button", { name: "Set keypass" }).click();
    await expect(owner.getByText("Keypass updated.")).toBeVisible();

    await page.goto(`${hosted.shareUrl}/view`);
    await expect(page).toHaveURL(hosted.shareUrl);

    await unlock(page, "open sesame");
    await expect(page.locator(FORM_ERROR)).toHaveText("That keypass does not match this page.");
    await unlock(page, "brand new pass");
    await expect(page).toHaveURL(`${hosted.shareUrl}/view`);
    await context.close();
  });

  test("removing the page breaks the share link", async ({ browser }) => {
    const { context, page } = await visitor(browser);
    await page.goto(hosted.shareUrl);
    await unlock(page, "open sesame");
    await page.waitForURL("**/view");

    await pageRow(owner, "report.html").getByRole("button", { name: "Remove" }).click();
    await owner.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
    await expect(owner.getByText("Page removed.")).toBeVisible();

    await page.goto(hosted.shareUrl);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

    // So does a bookmarked view URL, even with the visitor's old access cookie.
    const response = await page.goto(`${hosted.shareUrl}/view`);
    expect(response!.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(page.getByText("Quarterly report")).toBeHidden();
    await context.close();
  });
});
