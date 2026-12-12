import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import { FORM_ERROR, hostPage, hostPages, newUser, pageRow, signIn, signUp } from "./helpers";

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
    // Scoped to the list: toast messages are list items too.
    await expect(
      page.getByRole("list", { name: "Hosted pages" }).getByRole("listitem"),
    ).toHaveText([/second\.html/, /first\.html/]);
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

test.describe("sorting", () => {
  const sortBy = (page: Page) => page.getByLabel("Sort by");
  const order = (page: Page) => page.getByLabel("Order", { exact: true });
  /**
   * The page cards' file names must show in exactly this order. Scoped to the
   * list, because toast messages ("Page hosted.") are list items too.
   */
  const expectOrder = (page: Page, fileNames: string[]) =>
    expect(page.getByRole("list", { name: "Hosted pages" }).getByRole("listitem")).toHaveText(
      fileNames.map((name) => new RegExp(name.replace(".", "\\."))),
    );

  /** Hosts banana.html, then apple.html, then cherry.md. */
  async function hostFruit(page: Page) {
    await hostPage(page, { fileName: "banana.html" });
    await hostPage(page, { fileName: "apple.html" });
    await hostPage(page, { fileName: "cherry.md", html: "# Cherry" });
    await expect(page.getByText("3 hosted files")).toBeVisible();
  }

  test("shows the sort controls only once there are two pages", async ({ page }) => {
    const controls = page.getByRole("group", { name: "Sort pages" });
    await expect(controls).toHaveCount(0);

    await hostPage(page, { fileName: "one.html" });
    await expect(controls).toHaveCount(0);

    await hostPage(page, { fileName: "two.html" });
    await expect(controls).toBeVisible();
    await expect(sortBy(page)).toHaveValue("date");
    await expect(order(page)).toHaveValue("desc");
  });

  test("sorts the page cards by date added and by file name, both ways", async ({ page }) => {
    await hostFruit(page);

    // Newest first, as before.
    await expectOrder(page, ["cherry.md", "apple.html", "banana.html"]);

    await order(page).selectOption({ label: "Ascending (oldest first)" });
    await expectOrder(page, ["banana.html", "apple.html", "cherry.md"]);

    await sortBy(page).selectOption({ label: "File name" });
    await expect(order(page)).toHaveValue("asc");
    await expectOrder(page, ["apple.html", "banana.html", "cherry.md"]);

    await order(page).selectOption({ label: "Descending (Z–A)" });
    await expectOrder(page, ["cherry.md", "banana.html", "apple.html"]);

    await sortBy(page).selectOption({ label: "Date added" });
    await expect(order(page).locator("option:checked")).toHaveText("Descending (newest first)");
    await expectOrder(page, ["cherry.md", "apple.html", "banana.html"]);
  });

  test("keeps the chosen order while pages are added and removed", async ({ page }) => {
    await hostFruit(page);
    await sortBy(page).selectOption({ label: "File name" });
    await order(page).selectOption({ label: "Ascending (A–Z)" });

    // The new page lands in name order, not at the top.
    await hostPage(page, { fileName: "avocado.html" });
    await expect(page.getByText("4 hosted files")).toBeVisible();
    await expect(sortBy(page)).toHaveValue("name");
    await expectOrder(page, ["apple.html", "avocado.html", "banana.html", "cherry.md"]);

    // Removing a page keeps the order too.
    await pageRow(page, "banana.html").getByRole("button", { name: "Remove" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
    await expectOrder(page, ["apple.html", "avocado.html", "cherry.md"]);

  });

  test("remembers the chosen order after a reload, without hydration errors", async ({
    page,
  }) => {
    await hostFruit(page);
    await sortBy(page).selectOption({ label: "File name" });
    await order(page).selectOption({ label: "Ascending (A–Z)" });

    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.reload();

    await expect(sortBy(page)).toHaveValue("name");
    await expect(order(page)).toHaveValue("asc");
    await expectOrder(page, ["apple.html", "banana.html", "cherry.md"]);
    // The server renders the default order; the saved one is applied after
    // hydration, so React must not report a mismatch.
    expect(errors.filter((text) => /hydrat/i.test(text))).toEqual([]);
  });

  test("remembers the chosen order after signing out and back in", async ({ browser }) => {
    const page = await browser.newPage();
    const user = await signUp(page, newUser("sort"));
    await hostPage(page, { fileName: "banana.html" });
    await hostPage(page, { fileName: "apple.html" });
    await order(page).selectOption({ label: "Ascending (oldest first)" });
    await expectOrder(page, ["banana.html", "apple.html"]);

    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL("**/sign-in");
    await signIn(page, user);

    await expect(order(page)).toHaveValue("asc");
    await expectOrder(page, ["banana.html", "apple.html"]);
    await page.close();
  });

  test("another browser starts with the newest page first", async ({ browser }) => {
    const first = await browser.newPage();
    const user = await signUp(first, newUser("sort"));
    await hostPage(first, { fileName: "banana.html" });
    await hostPage(first, { fileName: "apple.html" });
    await sortBy(first).selectOption({ label: "File name" });
    await order(first).selectOption({ label: "Ascending (A–Z)" });

    // The same account in a separate browser, which has nothing saved.
    const second = await browser.newPage();
    await signIn(second, user);
    await expect(sortBy(second)).toHaveValue("date");
    await expect(order(second)).toHaveValue("desc");
    await expectOrder(second, ["apple.html", "banana.html"]);

    // The first browser keeps its own choice.
    await first.reload();
    await expect(sortBy(first)).toHaveValue("name");
    await expectOrder(first, ["apple.html", "banana.html"]);
    await first.close();
    await second.close();
  });

  test("sorting starts the list from the top", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await hostPages(page, 5);
    const list = page.getByRole("list", { name: "Hosted pages" });
    await list.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
    await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);

    await sortBy(page).selectOption({ label: "File name" });

    await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBe(0);
    await expect(pageRow(page, "page-5.html")).toBeInViewport();
  });

  test("works on a narrow screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await hostFruit(page);
    const controls = page.getByRole("group", { name: "Sort pages" });

    await expect(controls).toBeInViewport({ ratio: 1 });
    await sortBy(page).selectOption({ label: "File name" });
    await order(page).selectOption({ label: "Ascending (A–Z)" });
    await expectOrder(page, ["apple.html", "banana.html", "cherry.md"]);
    // The controls fit without making the window scroll.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollHeight > document.documentElement.clientHeight,
      ),
    ).toBe(false);
  });
});

test.describe("searching", () => {
  const NO_MATCH = "No file names contain the text typed";
  const field = (page: Page) => page.getByRole("searchbox", { name: "Search file names" });
  const cards = (page: Page) =>
    page.getByRole("list", { name: "Hosted pages" }).getByRole("listitem");

  /** Hosts sales-report.html, then notes.md, then Team-Report.html. */
  async function hostReports(page: Page) {
    await hostPage(page, { fileName: "sales-report.html" });
    await hostPage(page, { fileName: "notes.md", html: "# Notes" });
    await hostPage(page, { fileName: "Team-Report.html" });
    await expect(cards(page)).toHaveCount(3);
  }

  test("shows the search field once there is a page", async ({ page }) => {
    await expect(field(page)).toHaveCount(0);
    await hostPage(page, { fileName: "one.html" });
    await expect(field(page)).toBeVisible();
    await expect(field(page)).toHaveValue("");
  });

  test("keeps only the pages whose file name contains the text, until it is cleared", async ({
    page,
  }) => {
    await hostReports(page);

    await field(page).pressSequentially("report");
    await expect(cards(page)).toHaveText([/Team-Report\.html/, /sales-report\.html/]);

    await field(page).fill(".md");
    await expect(cards(page)).toHaveText([/notes\.md/]);

    await field(page).clear();
    await expect(cards(page)).toHaveText([
      /Team-Report\.html/,
      /notes\.md/,
      /sales-report\.html/,
    ]);
  });

  test("also finds file names that sound like the text", async ({ page }) => {
    await hostReports(page);
    await hostPage(page, { fileName: "phone-list.html" });

    await field(page).pressSequentially("fone");
    await expect(cards(page)).toHaveText([/phone-list\.html/]);

    await field(page).fill("sails riport");
    await expect(cards(page)).toHaveText([/sales-report\.html/]);

    await field(page).fill("bone");
    await expect(page.getByText(NO_MATCH, { exact: true })).toBeVisible();
  });

  test("puts a bubble around the matched part of each file name", async ({ page }) => {
    await hostReports(page);
    const marks = cards(page).locator("mark");
    await expect(marks).toHaveCount(0);

    await field(page).fill("port");
    await expect(marks).toHaveText(["port", "port"]);
    await expect(pageRow(page, "Team-Report.html")).toBeVisible();

    // By sound, the whole word is marked.
    await field(page).fill("riport");
    await expect(marks).toHaveText(["Report", "report"]);

    await field(page).clear();
    await expect(cards(page)).toHaveCount(3);
    await expect(marks).toHaveCount(0);
  });

  test("shows a match at the end of a long file name on a narrow screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await hostPage(page, { fileName: `${"long-name-".repeat(8)}budget.html` });

    await field(page).fill("budget");

    const mark = cards(page).locator("mark");
    await expect(mark).toHaveText("budget");
    await expect(mark).toBeInViewport({ ratio: 1 });
  });

  test("shows a message when no file name contains the text", async ({ page }) => {
    await hostReports(page);

    await field(page).pressSequentially("budget");
    await expect(page.getByText(NO_MATCH, { exact: true })).toBeVisible();
    await expect(cards(page)).toHaveCount(0);

    // Correcting the text brings the matching page back.
    await field(page).fill("notes");
    await expect(cards(page)).toHaveText([/notes\.md/]);
    await expect(page.getByText(NO_MATCH)).toHaveCount(0);
  });

  test("waits until 500 ms after the last character", async ({ page }) => {
    await hostReports(page);
    // Control the browser's clock, so the check doesn't depend on test speed.
    await page.clock.install();
    await page.reload();
    await expect(cards(page)).toHaveCount(3);
    await page.clock.pauseAt(Date.now() + 60_000);

    await field(page).press("n");
    await page.clock.runFor(400);
    await field(page).press("o");
    await page.clock.runFor(450);
    // 850 ms after the first character, but only 450 ms after the last.
    await expect(field(page)).toHaveValue("no");
    expect(await cards(page).count()).toBe(3);

    await page.clock.runFor(50);
    await expect(cards(page)).toHaveText([/notes\.md/]);
  });

  test("works together with sorting, uploading and removing", async ({ page }) => {
    await hostReports(page);
    await field(page).fill("report");
    await expect(cards(page)).toHaveCount(2);

    await page.getByLabel("Sort by").selectOption({ label: "File name" });
    await page.getByLabel("Order", { exact: true }).selectOption({ label: "Ascending (A–Z)" });
    await expect(cards(page)).toHaveText([/sales-report\.html/, /Team-Report\.html/]);

    // A new page that matches joins the results, in order.
    await hostPage(page, { fileName: "staff-report.html" });
    await expect(cards(page)).toHaveText([
      /sales-report\.html/,
      /staff-report\.html/,
      /Team-Report\.html/,
    ]);

    // The buttons act on the card they are shown on.
    await pageRow(page, "staff-report.html").getByRole("button", { name: "Remove" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
    await expect(cards(page)).toHaveText([/sales-report\.html/, /Team-Report\.html/]);

    await field(page).clear();
    await expect(cards(page)).toHaveText([
      /notes\.md/,
      /sales-report\.html/,
      /Team-Report\.html/,
    ]);
  });

  test("starts with an empty search after a reload", async ({ page }) => {
    await hostReports(page);
    await field(page).fill("notes");
    await expect(cards(page)).toHaveCount(1);

    await page.reload();

    await expect(cards(page)).toHaveCount(3);
    await expect(field(page)).toHaveValue("");
  });

  test("the search field stays put while the page cards scroll", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await hostPages(page, 5);
    const list = page.getByRole("list", { name: "Hosted pages" });
    const before = await field(page).boundingBox();

    await list.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
    await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    expect(await field(page).boundingBox()).toEqual(before);

    // The results start from the top.
    await field(page).fill("page");
    await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBe(0);
    await expect(cards(page)).toHaveCount(5);
  });

  test("works on a narrow screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await hostReports(page);

    await expect(field(page)).toBeInViewport({ ratio: 1 });
    await field(page).fill("notes");
    await expect(cards(page)).toHaveText([/notes\.md/]);
    await field(page).fill("budget");
    await expect(page.getByText(NO_MATCH, { exact: true })).toBeInViewport({ ratio: 1 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollHeight > document.documentElement.clientHeight,
      ),
    ).toBe(false);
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

test.describe("scrolling", () => {
  const windowScrollY = (page: Page) => page.evaluate(() => window.scrollY);
  const windowCanScroll = (page: Page) =>
    page.evaluate(
      () => document.documentElement.scrollHeight > document.documentElement.clientHeight,
    );
  const scrollTop = (locator: Locator) => locator.evaluate((element) => element.scrollTop);
  const canScroll = (locator: Locator) =>
    locator.evaluate((element) => element.scrollHeight > element.clientHeight);

  test.describe("on a wide screen", () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
    });

    test("scrolls only the page cards, while the upload card stays put", async ({ page }) => {
      await hostPages(page, 5);
      const list = page.getByRole("list", { name: "Hosted pages" });
      const upload = page.getByTestId("upload-panel");
      const heading = page.getByRole("heading", { name: "Your pages" });

      // The cards don't fit, so the list scrolls, but the window doesn't.
      expect(await canScroll(list)).toBe(true);
      expect(await windowCanScroll(page)).toBe(false);

      const uploadBefore = await upload.boundingBox();
      const headingBefore = await heading.boundingBox();
      const newestBefore = await pageRow(page, "page-5.html").boundingBox();

      await list.hover();
      await page.mouse.wheel(0, 400);
      await expect.poll(() => scrollTop(list)).toBeGreaterThan(0);

      // The cards moved up; the window, the upload card and the heading didn't.
      const newestAfter = await pageRow(page, "page-5.html").boundingBox();
      expect(newestAfter!.y).toBeLessThan(newestBefore!.y);
      expect(await windowScrollY(page)).toBe(0);
      expect(await upload.boundingBox()).toEqual(uploadBefore);
      expect(await heading.boundingBox()).toEqual(headingBefore);

      // Scrolled to the end, the oldest card shows and the upload card is unchanged.
      await list.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
      await expect(pageRow(page, "page-1.html")).toBeInViewport();
      await expect(upload).toBeInViewport({ ratio: 1 });
      expect(await upload.boundingBox()).toEqual(uploadBefore);
    });

    test("scrolling over the upload card moves nothing", async ({ page }) => {
      await hostPages(page, 5);
      const list = page.getByRole("list", { name: "Hosted pages" });
      const upload = page.getByTestId("upload-panel");
      const uploadBefore = await upload.boundingBox();

      await upload.hover();
      await page.mouse.wheel(0, 400);

      // Give a wrongly scrolling page time to move before checking it didn't.
      await page.waitForTimeout(300);
      expect(await windowScrollY(page)).toBe(0);
      expect(await scrollTop(list)).toBe(0);
      expect(await upload.boundingBox()).toEqual(uploadBefore);
    });

    test("the upload form still works with the list scrolled down", async ({ page }) => {
      await hostPages(page, 5);
      const list = page.getByRole("list", { name: "Hosted pages" });
      await list.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
      await expect.poll(() => scrollTop(list)).toBeGreaterThan(0);

      await hostPage(page, { fileName: "latest.html" });

      await expect(page.getByText("6 hosted files")).toBeVisible();
      await expect(list.getByRole("listitem").first()).toContainText("latest.html");
      expect(await windowScrollY(page)).toBe(0);
    });

    test("never starts with the upload card folded, even when the list needs scrolling", async ({
      page,
    }) => {
      await hostPages(page, 5);
      await page.reload();

      expect(await canScroll(page.getByRole("list", { name: "Hosted pages" }))).toBe(true);
      await expect(page.getByRole("button", { name: "Upload a page" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Host page" })).toBeVisible();
    });

    test("in a short window, the upload card scrolls on its own so it can still be used", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 420 });
      const upload = page.getByTestId("upload-panel");
      expect(await canScroll(upload)).toBe(true);
      expect(await windowCanScroll(page)).toBe(false);

      await hostPage(page, { fileName: "short.html" });

      await expect(pageRow(page, "short.html")).toBeVisible();
      expect(await windowScrollY(page)).toBe(0);
    });
  });

  test.describe("on a narrow screen", () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
    });

    test("keeps the upload card at the top while the page cards scroll", async ({ page }) => {
      await hostPages(page, 4);
      const list = page.getByRole("list", { name: "Hosted pages" });
      const upload = page.getByTestId("upload-panel");

      // The uploads made the list too long, but the card the user was using
      // stays open: it only starts folded when the dashboard opens.
      await expect(page.getByRole("button", { name: "Upload a page" })).toHaveAttribute(
        "aria-expanded",
        "true",
      );

      // The card is above the list, and only the list scrolls.
      const uploadBefore = await upload.boundingBox();
      expect(uploadBefore!.y).toBeLessThan((await list.boundingBox())!.y);
      expect(await canScroll(list)).toBe(true);
      expect(await windowCanScroll(page)).toBe(false);

      const newestBefore = await pageRow(page, "page-4.html").boundingBox();
      await list.hover();
      await page.mouse.wheel(0, 300);
      await expect.poll(() => scrollTop(list)).toBeGreaterThan(0);

      expect((await pageRow(page, "page-4.html").boundingBox())!.y).toBeLessThan(
        newestBefore!.y,
      );
      expect(await windowScrollY(page)).toBe(0);
      expect(await upload.boundingBox()).toEqual(uploadBefore);

      await list.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
      await expect(pageRow(page, "page-1.html")).toBeInViewport();
      await expect(upload).toBeInViewport({ ratio: 1 });
      expect(await upload.boundingBox()).toEqual(uploadBefore);
    });

    test("folds the upload card by its title to give the list more room", async ({ page }) => {
      await hostPages(page, 4);
      const list = page.getByRole("list", { name: "Hosted pages" });
      const toggle = page.getByRole("button", { name: "Upload a page" });
      const hostButton = page.getByRole("button", { name: "Host page" });

      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await expect(hostButton).toBeVisible();
      const listHeightBefore = (await list.boundingBox())!.height;

      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(hostButton).toBeHidden();
      await expect(page.getByLabel("HTML or Markdown file")).toBeHidden();
      await expect(toggle).toBeInViewport();
      // The list grows into the room the form used.
      await expect
        .poll(async () => (await list.boundingBox())!.height)
        .toBeGreaterThan(listHeightBefore + 150);
      expect(await windowCanScroll(page)).toBe(false);

      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await expect(hostButton).toBeVisible();
      await expect.poll(async () => (await list.boundingBox())!.height).toBe(listHeightBefore);
    });

    test("uploads work after folding and unfolding the card", async ({ page }) => {
      const toggle = page.getByRole("button", { name: "Upload a page" });
      await page.locator("#upload-keypass").fill("kept while folded");
      await toggle.click();
      await toggle.click();
      await expect(page.locator("#upload-keypass")).toHaveValue("kept while folded");

      await hostPage(page, { fileName: "phone.html", keypass: "kept while folded" });

      await expect(pageRow(page, "phone.html").getByLabel("Keypass", { exact: true })).toHaveValue(
        "kept while folded",
      );
    });

    test("in a short window, the upload card takes at most 60% of the height", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 500 });
      const upload = page.getByTestId("upload-panel");

      expect((await upload.boundingBox())!.height).toBeLessThanOrEqual(500 * 0.6 + 8);
      expect(await canScroll(upload)).toBe(true);
      expect(await windowCanScroll(page)).toBe(false);
      await hostPage(page, { fileName: "short-phone.html" });
      await expect(pageRow(page, "short-phone.html")).toBeVisible();
    });

    test("starts with the upload card folded when the page cards wouldn't fit beside it", async ({
      page,
    }) => {
      await hostPages(page, 4);
      await page.reload();
      const toggle = page.getByRole("button", { name: "Upload a page" });
      const list = page.getByRole("list", { name: "Hosted pages" });

      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(page.getByRole("button", { name: "Host page" })).toBeHidden();
      await expect(pageRow(page, "page-4.html")).toBeInViewport();
      expect(await windowCanScroll(page)).toBe(false);

      // The user can still open it.
      const listHeight = (await list.boundingBox())!.height;
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await expect(page.getByRole("button", { name: "Host page" })).toBeVisible();
      expect((await list.boundingBox())!.height).toBeLessThan(listHeight);
    });

    test("starts with the upload card open when it and the page cards fit", async ({ page }) => {
      // A tall phone screen, with room for the open card and one page card.
      await page.setViewportSize({ width: 430, height: 932 });
      await hostPages(page, 1);
      await page.reload();
      const list = page.getByRole("list", { name: "Hosted pages" });

      await expect(pageRow(page, "page-1.html")).toBeVisible();
      await expect(page.getByRole("button", { name: "Upload a page" })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      await expect(page.getByRole("button", { name: "Host page" })).toBeVisible();
      expect(await canScroll(list)).toBe(false);
    });

    test("starts with the upload card open when there are no pages", async ({ page }) => {
      await page.reload();
      // A role query, unlike getByText, skips the hidden copy that Next.js
      // streams in before swapping it into place.
      await expect(page.getByRole("paragraph").filter({ hasText: "Nothing hosted yet." })).toBeVisible();
      await expect(page.getByRole("button", { name: "Upload a page" })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      await expect(page.getByRole("button", { name: "Host page" })).toBeVisible();
    });

    test("a folded card opens again when the window becomes wide", async ({ page }) => {
      await page.getByRole("button", { name: "Upload a page" }).click();
      await expect(page.getByRole("button", { name: "Host page" })).toBeHidden();

      await page.setViewportSize({ width: 1280, height: 720 });

      await expect(page.getByRole("button", { name: "Host page" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Upload a page" })).toHaveCount(0);
      await expect(page.getByText("Upload a page", { exact: true })).toBeVisible();
    });
  });
});
