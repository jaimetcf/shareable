import { expect, test } from "./fixtures";

import { hostPage, signUp, unlock } from "./helpers";

/**
 * A hosted page that tries to reach things it must not, and writes what
 * happened into the page so the test can read it.
 */
const PROBE_HTML = `<!DOCTYPE html>
<title>Probe</title>
<h1>Probe</h1>
<ul>
  <li id="script">script did not run</li>
  <li id="origin"></li>
  <li id="cookie"></li>
  <li id="storage"></li>
  <li id="session"></li>
</ul>
<script>
  const show = (id, text) => (document.getElementById(id).textContent = text);
  show("script", "script ran");
  show("origin", "origin: " + window.origin);
  try {
    show("cookie", "cookie readable: " + JSON.stringify(document.cookie));
  } catch (error) {
    show("cookie", "cookie blocked: " + error.name);
  }
  try {
    localStorage.setItem("probe", "1");
    show("storage", "storage readable");
  } catch (error) {
    show("storage", "storage blocked: " + error.name);
  }
  fetch("/api/auth/get-session", { credentials: "include" })
    .then((response) => response.text())
    .then((text) => show("session", "session readable: " + text))
    .catch((error) => show("session", "session blocked: " + error.name));
</script>`;

test("a hosted page runs in a sandbox that cannot act as the app", async ({ page }) => {
  // The owner is signed in, so the browser holds a real session cookie for the app.
  await signUp(page);
  const hosted = await hostPage(page, { fileName: "probe.html", html: PROBE_HTML });

  // The owner unlocks and opens their own page in the same, signed-in browser.
  await page.goto(hosted.shareUrl);
  await unlock(page, "open sesame");
  await page.waitForURL("**/view");

  // Scripts are allowed to run (allow-scripts)...
  await expect(page.locator("#script")).toHaveText("script ran");
  // ...but in a unique, opaque origin instead of the app's origin.
  await expect(page.locator("#origin")).toHaveText("origin: null");
  // So they can't read the app's cookies or storage...
  await expect(page.locator("#cookie")).toHaveText("cookie blocked: SecurityError");
  await expect(page.locator("#storage")).toHaveText("storage blocked: SecurityError");
  // ...or call the app's API with the user's session.
  await expect(page.locator("#session")).toHaveText("session blocked: TypeError");

  // The browser received the sandbox policy and security headers.
  const response = await page.request.get(`${hosted.shareUrl}/view`);
  const headers = response.headers();
  expect(headers["content-security-policy"]).toMatch(/^sandbox /);
  expect(headers["content-security-policy"]).not.toContain("allow-same-origin");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["cache-control"]).toBe("private, no-store");
  expect(headers["referrer-policy"]).toBe("no-referrer");
  expect(headers["x-robots-tag"]).toBe("noindex");

  // Sanity check: the app's own pages are not sandboxed and the session works there.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your pages" })).toBeVisible();
});
