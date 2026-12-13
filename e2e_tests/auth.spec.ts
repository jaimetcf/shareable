import { expect, test } from "./fixtures";

import { FORM_ERROR, hostPage, newUser, pageRow, signIn, signUp } from "./helpers";

test.describe("signed-out visitors", () => {
  test("are sent from the dashboard to the sign-in page", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL("/sign-in");
    await expect(page.getByRole("main").getByText("Welcome back")).toBeVisible();
  });

  test("can move between sign-in and sign-up", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByRole("link", { name: "Create an account" }).click();
    await expect(page).toHaveURL("/sign-up");
    await expect(page.getByRole("main").getByText("Create your account")).toBeVisible();

    await page.getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL("/sign-in");
  });
});

test.describe("sign-up", () => {
  test("creates an account and opens an empty dashboard", async ({ page }) => {
    const user = await signUp(page);

    await expect(page).toHaveURL("/");
    await expect(page.getByText(user.email)).toBeVisible();
    await expect(page.getByText("Nothing hosted yet.")).toBeVisible();
  });

  test("rejects an email that already has an account", async ({ page, browser }) => {
    const user = await signUp(page);

    const other = await browser.newPage();
    await other.goto("/sign-up");
    await other.getByLabel("Name").fill("Someone else");
    await other.getByLabel("Email").fill(user.email);
    await other.getByLabel("Password").fill(user.password);
    await other.getByRole("button", { name: "Create account" }).click();

    await expect(other.locator(FORM_ERROR)).toBeVisible();
    await expect(other).toHaveURL("/sign-up");
    await other.close();
  });

  test("lets the browser stop a password shorter than 8 characters", async ({ page }) => {
    await page.goto("/sign-up");
    const password = page.getByLabel("Password");
    await password.fill("short");
    expect(await password.evaluate((el: HTMLInputElement) => el.validity.tooShort)).toBe(true);
  });
});

test.describe("sign-in and sign-out", () => {
  test("signs out, then signs back in", async ({ page }) => {
    const user = await signUp(page);

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL("/sign-in");

    await page.goto("/");
    await expect(page).toHaveURL("/sign-in");

    await signIn(page, user);
    await expect(page.getByText(user.email)).toBeVisible();
  });

  test("shows an error for a wrong password", async ({ page, browser }) => {
    const user = await signUp(page);

    const other = await browser.newPage();
    await other.goto("/sign-in");
    await other.getByLabel("Email").fill(user.email);
    await other.getByLabel("Password").fill("not-the-password");
    await other.getByRole("button", { name: "Sign in" }).click();

    await expect(other.locator(FORM_ERROR)).toBeVisible();
    await expect(other).toHaveURL("/sign-in");
    await other.close();
  });

  test("clears the sign-in error when the user edits a field", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(newUser().email);
    await page.getByLabel("Password").fill("wrong-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator(FORM_ERROR)).toBeVisible();

    await page.getByLabel("Password").press("x");
    await expect(page.locator(FORM_ERROR)).toBeHidden();
  });

  test("shows an error for an unknown email", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(newUser("nobody").email);
    await page.getByLabel("Password").fill("whatever-password");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page.locator(FORM_ERROR)).toBeVisible();
    await expect(page).toHaveURL("/sign-in");
  });

  test("sends signed-in users away from the sign-in and sign-up pages", async ({ page }) => {
    await signUp(page);

    await page.goto("/sign-in");
    await expect(page).toHaveURL("/");
    await page.goto("/sign-up");
    await expect(page).toHaveURL("/");
  });

  test("an open dashboard can't change anything once the session is gone", async ({
    page,
    context,
  }) => {
    const user = await signUp(page);
    await hostPage(page, { fileName: "kept.html" });

    // The dashboard is still on screen, but its session no longer exists.
    await context.clearCookies();
    await pageRow(page, "kept.html").getByRole("button", { name: "Remove" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
    await expect(page).toHaveURL("/sign-in");

    await signIn(page, user);
    await expect(pageRow(page, "kept.html")).toBeVisible();
  });

  test("keeps the session in an httpOnly cookie", async ({ page, context }) => {
    await signUp(page);

    const session = (await context.cookies()).find((c) =>
      c.name.includes("session_token"),
    );
    expect(session).toBeDefined();
    expect(session!.httpOnly).toBe(true);
    expect(await page.evaluate(() => document.cookie)).not.toContain("session_token");
  });
});

test.describe("rate limiting", () => {
  test("blocks a 4th sign-in attempt within 10 seconds from the same client", async ({
    page,
  }) => {
    const email = newUser("guesser").email;
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("wrong-password-1");
    const submit = page.getByRole("button", { name: "Sign in" });
    const alert = page.locator(FORM_ERROR);

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await submit.click();
      await expect(alert).toBeVisible();
      await expect(alert).not.toHaveText(/too many requests/i);
      await expect(submit).toBeEnabled();
    }

    await submit.click();
    await expect(alert).toHaveText(/too many requests/i);
  });
});
