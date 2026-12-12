import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import { hostPages, signUp } from "./helpers";

// Headless Chromium hides scrollbars unless told not to, which would make every
// scrollbar 0px wide. Playwright only allows this setting for a whole file.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

test.beforeEach(async ({ page }) => {
  await signUp(page);
});

/**
 * The width of the browser's usual scrollbar, measured on a throwaway element,
 * to check that the slim one really is narrower.
 */
function usualScrollbarWidth(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.cssText = "position:absolute;top:-999px;width:100px;height:100px;overflow:scroll";
    document.body.append(probe);
    const width = probe.offsetWidth - probe.clientWidth;
    probe.remove();
    return width;
  });
}

/** The width of an element's vertical scrollbar. */
function scrollbarWidth(locator: Locator) {
  return locator.evaluate((element) => {
    const style = getComputedStyle(element);
    const borders = parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
    return (element as HTMLElement).offsetWidth - element.clientWidth - borders;
  });
}

for (const [label, size] of [
  ["wide", { width: 1280, height: 720 }],
  ["narrow", { width: 390, height: 844 }],
] as const) {
  test(`the page list's scrollbar is 4px wide, narrower than usual, on a ${label} screen`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await hostPages(page, 5);
    const list = page.getByRole("list", { name: "Hosted pages" });
    expect(await list.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(
      true,
    );

    expect(await scrollbarWidth(list)).toBe(4);
    expect(await usualScrollbarWidth(page)).toBeGreaterThan(4);
  });
}

test("the upload card's scrollbar is also 4px wide in a short window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  const upload = page.getByTestId("upload-panel");
  expect(await upload.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(
    true,
  );

  expect(await scrollbarWidth(upload)).toBe(4);
});
