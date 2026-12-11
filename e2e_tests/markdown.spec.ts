import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import { hostPage, signUp, unlock } from "./helpers";

const MARKDOWN = `# Release notes

Jump to [the checklist](#checklist).

| Version | Status |
|---------|--------|
| 1.0     | Stable |

${"Some **important** text.\n\n".repeat(60)}
## Checklist

- [x] Write it
- [ ] Ship it
`;

/** Hosts a Markdown file as `owner`, then opens it as a visitor with no account. */
async function openAsVisitor(owner: Page, visitor: Page, markdown: string) {
  await signUp(owner);
  const hosted = await hostPage(owner, { fileName: "notes.md", html: markdown });
  await visitor.goto(hosted.shareUrl);
  await expect(visitor.getByRole("dialog", { name: "This page is locked" })).toContainText(
    "Enter the keypass to open notes.md.",
  );
  await unlock(visitor, hosted.keypass);
  await expect(visitor).toHaveURL(`${hosted.shareUrl}/view`);
}

test("a visitor unlocks a Markdown file and sees it formatted", async ({ page, browser }) => {
  const visitor = await browser.newPage();
  await openAsVisitor(page, visitor, MARKDOWN);

  await expect(visitor).toHaveTitle("notes.md");
  await expect(visitor.getByRole("heading", { name: "Release notes", level: 1 })).toBeVisible();
  await expect(visitor.getByRole("cell", { name: "Stable" })).toBeVisible();
  await expect(visitor.locator("strong").first()).toHaveText("important");
  await expect(visitor.getByRole("checkbox")).toHaveCount(2);
  await expect(visitor.getByRole("checkbox").first()).toBeChecked();
  await expect(visitor.getByRole("checkbox").last()).not.toBeChecked();
  // The page's own styles are applied inside the sandbox.
  await expect(visitor.locator("table")).toHaveCSS("border-collapse", "collapse");
  await visitor.close();
});

test("links to headings scroll to the section", async ({ page, browser }) => {
  const visitor = await browser.newPage();
  await openAsVisitor(page, visitor, MARKDOWN);

  const checklist = visitor.getByRole("heading", { name: "Checklist" });
  await expect(checklist).not.toBeInViewport();
  await visitor.getByRole("link", { name: "the checklist" }).click();
  await expect(checklist).toBeInViewport();
  await visitor.close();
});

test("scripts in a Markdown file do not run", async ({ page, browser }) => {
  const visitor = await browser.newPage();
  const blocked: string[] = [];
  visitor.on("console", (message) => {
    if (message.text().includes("Blocked script execution")) blocked.push(message.text());
  });

  await openAsVisitor(
    page,
    visitor,
    `# Probe

<p id="script">script did not run</p>
<p id="handler">handler did not run</p>

<script>document.getElementById("script").textContent = "script ran";</script>

<img src="data:," onerror="document.getElementById('handler').textContent = 'handler ran'">
`,
  );

  // The browser reports that it blocked the script, so it did reach the page.
  await expect.poll(() => blocked.length).toBeGreaterThan(0);
  await expect(visitor.locator("#script")).toHaveText("script did not run");
  await expect(visitor.locator("#handler")).toHaveText("handler did not run");
  await visitor.close();
});
