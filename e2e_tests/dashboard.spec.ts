import { expect, test } from "./fixtures";

import { FORM_ERROR, hostPage, pageRow, signUp } from "./helpers";

test.beforeEach(async ({ page }) => {
  await signUp(page);
});

test.describe("hosting a page", () => {
  test("adds the page to the list", async ({ page }) => {
    await hostPage(page, { fileName: "report.html" });

    await expect(page.getByText("1 hosted file")).toBeVisible();
    const row = pageRow(page, "report.html");
    await expect(row.getByText(/^Added .+ UTC$/)).toBeVisible();
  });

  test("keeps the page after a reload", async ({ page }) => {
    await hostPage(page, { fileName: "kept.html" });

    await page.reload();
    await expect(pageRow(page, "kept.html")).toBeVisible();
  });

  test("lists pages newest first", async ({ page }) => {
    await hostPage(page, { fileName: "first.html" });
    await hostPage(page, { fileName: "second.html" });

    await expect(page.getByText("2 hosted files")).toBeVisible();
    await expect(page.getByRole("listitem")).toHaveText([/second\.html/, /first\.html/]);
  });

  test("accepts .htm files", async ({ page }) => {
    await hostPage(page, { fileName: "legacy.htm" });
    await expect(pageRow(page, "legacy.htm")).toBeVisible();
  });

  test("accepts .md files", async ({ page }) => {
    await hostPage(page, { fileName: "notes.md", html: "# Notes" });
    await expect(pageRow(page, "notes.md")).toBeVisible();
  });

  test("rejects a file that is not HTML or Markdown", async ({ page }) => {
    await page.getByLabel("HTML or Markdown file").setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("plain text"),
    });
    await page.locator("#upload-keypass").fill("open sesame");
    await page.getByRole("button", { name: "Host page" }).click();

    await expect(page.locator(FORM_ERROR)).toHaveText("Only .html and .md files can be hosted.");
    await expect(page.getByText("Nothing hosted yet.")).toBeVisible();
  });

  test("after a failed upload, keeps the error and keypass until the user picks another file", async ({
    page,
  }) => {
    const file = page.getByLabel("HTML or Markdown file");
    const keypass = page.locator("#upload-keypass");
    await file.setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("plain text"),
    });
    await keypass.fill("open sesame");
    await page.getByRole("button", { name: "Host page" }).click();
    await expect(page.locator(FORM_ERROR)).toBeVisible();

    // The browser's file field is empty, and the text below it agrees.
    await expect(file).toHaveValue("");
    await expect(page.getByText("notes.txt")).toBeHidden();
    await expect(keypass).toHaveValue("open sesame");

    // Clicking around doesn't hide the message...
    await page.getByRole("heading", { name: "Your pages" }).click();
    await keypass.click();
    await expect(page.locator(FORM_ERROR)).toBeVisible();

    // ...but choosing another file does, and the kept keypass is used.
    await file.setInputFiles({
      name: "notes.md",
      mimeType: "text/markdown",
      buffer: Buffer.from("# Notes"),
    });
    await expect(page.locator(FORM_ERROR)).toBeHidden();
    await page.getByRole("button", { name: "Host page" }).click();
    await expect(pageRow(page, "notes.md").getByLabel("Keypass", { exact: true })).toHaveValue(
      "open sesame",
    );
    await expect(keypass).toHaveValue("");
  });

  test("editing the keypass clears the upload error", async ({ page }) => {
    await page.getByLabel("HTML or Markdown file").setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("plain text"),
    });
    await page.locator("#upload-keypass").fill("open sesame");
    await page.getByRole("button", { name: "Host page" }).click();
    await expect(page.locator(FORM_ERROR)).toBeVisible();

    await page.locator("#upload-keypass").press("End");
    await expect(page.locator(FORM_ERROR)).toBeVisible();
    await page.locator("#upload-keypass").press("!");
    await expect(page.locator(FORM_ERROR)).toBeHidden();
  });

  test("rejects a file over 1.5 MB", async ({ page }) => {
    await page.getByLabel("HTML or Markdown file").setInputFiles({
      name: "huge.html",
      mimeType: "text/html",
      buffer: Buffer.from(`<p>${"x".repeat(1_500_001)}</p>`),
    });
    await page.locator("#upload-keypass").fill("open sesame");
    await page.getByRole("button", { name: "Host page" }).click();

    await expect(page.locator(FORM_ERROR)).toHaveText("File is too large (max 1.5 MB).");
    await expect(page.getByText("Nothing hosted yet.")).toBeVisible();
  });
});

test.describe("managing a page", () => {
  test("shows and hides the keypass", async ({ page }) => {
    await hostPage(page, { fileName: "report.html", keypass: "open sesame" });
    const row = pageRow(page, "report.html");
    const keypass = row.getByLabel("Keypass", { exact: true });

    await expect(keypass).toHaveAttribute("type", "password");
    await expect(keypass).toHaveValue("open sesame");
    await row.getByRole("button", { name: "Show keypass" }).click();
    await expect(keypass).toHaveAttribute("type", "text");
  });

  test("copies the keypass to the clipboard", async ({ page }) => {
    await hostPage(page, { fileName: "report.html", keypass: "open sesame" });

    await pageRow(page, "report.html").getByRole("button", { name: "Copy keypass" }).click();

    await expect(page.getByText("Keypass copied.")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("open sesame");
  });

  test("gives a share link on this site", async ({ page, baseURL }) => {
    const hosted = await hostPage(page);
    expect(hosted.shareUrl).toBe(`${baseURL}/p/${hosted.id}`);
  });

  test("changes the keypass", async ({ page }) => {
    await hostPage(page, { fileName: "report.html", keypass: "open sesame" });
    const row = pageRow(page, "report.html");

    await row.getByLabel("New keypass for report.html").fill("brand new pass");
    await row.getByRole("button", { name: "Set keypass" }).click();

    await expect(page.getByText("Keypass updated.")).toBeVisible();
    await expect(row.getByLabel("Keypass", { exact: true })).toHaveValue("brand new pass");
    await expect(row.getByLabel("New keypass for report.html")).toHaveValue("");
  });

  test("removes a page after confirmation", async ({ page }) => {
    await hostPage(page, { fileName: "report.html" });

    await pageRow(page, "report.html").getByRole("button", { name: "Remove" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Remove this page?");
    await dialog.getByRole("button", { name: "Remove" }).click();

    await expect(page.getByText("Page removed.")).toBeVisible();
    await expect(page.getByText("Nothing hosted yet.")).toBeVisible();
  });

  test("keeps the page when removal is cancelled", async ({ page }) => {
    await hostPage(page, { fileName: "report.html" });

    await pageRow(page, "report.html").getByRole("button", { name: "Remove" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();

    await expect(page.getByRole("alertdialog")).toBeHidden();
    await expect(pageRow(page, "report.html")).toBeVisible();
  });
});

test.describe("privacy between users", () => {
  test("users only see their own pages", async ({ page, browser }) => {
    await hostPage(page, { fileName: "private-to-alice.html" });

    const bobPage = await browser.newPage();
    await signUp(bobPage);
    await expect(bobPage.getByText("Nothing hosted yet.")).toBeVisible();
    await expect(bobPage.getByText("private-to-alice.html")).toBeHidden();
    await bobPage.close();
  });
});
