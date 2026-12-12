import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/actions/pages", () => ({
  uploadPage: vi.fn(),
  updateKeypass: vi.fn(),
  deletePage: vi.fn(),
}));
vi.mock("@/lib/auth-client", () => ({
  authClient: { signOut: vi.fn() },
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { deletePage, updateKeypass, uploadPage } from "@/app/actions/pages";
import { Dashboard } from "@/components/dashboard";
import { authClient } from "@/lib/auth-client";
import type { PageSummary } from "@/lib/page-types";
import { toast } from "sonner";

const USER = { id: "alice", name: "Alice", email: "alice@example.com" };

const PAGE: PageSummary = {
  id: "3f2b8c1e-9d4a-4b6f-8a2e-1c5d7e9f0a3b",
  fileName: "report.html",
  keypass: "open sesame",
  createdAt: "2026-03-02T14:05:00.000Z",
  createdLabel: "Mar 2, 2026, 2:05 PM UTC",
};

function renderDashboard(pages: PageSummary[] = []) {
  return render(<Dashboard user={USER} pages={pages} />);
}

/**
 * jsdom has no matchMedia. This stand-in reports a narrow or wide screen, and
 * `resize` switches it, telling listeners as a browser would.
 */
const screenSize = vi.hoisted(() => {
  let narrow = false;
  const listeners = new Set<() => void>();
  return {
    set narrow(value: boolean) {
      narrow = value;
    },
    resize(value: boolean) {
      narrow = value;
      for (const listener of listeners) listener();
    },
    matchMedia: (query: string) => ({
      get matches() {
        // Only the dashboard's narrow-screen query is expected.
        return query === "(max-width: 1023.98px)" && narrow;
      },
      media: query,
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    }),
  };
});
window.matchMedia = screenSize.matchMedia as unknown as typeof window.matchMedia;

/**
 * jsdom has no layout, so every element is 0px tall. The dashboard checks
 * whether the list of pages needs scrolling, so give the list made-up heights:
 * taller than its box when `listOverflows` is true.
 */
const layout = { listOverflows: false };
const isPageList = (element: Element) => element.getAttribute("aria-label") === "Hosted pages";
Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
  configurable: true,
  get(this: HTMLElement) {
    return isPageList(this) ? (layout.listOverflows ? 900 : 300) : 0;
  },
});
Object.defineProperty(HTMLElement.prototype, "clientHeight", {
  configurable: true,
  get(this: HTMLElement) {
    return isPageList(this) ? 300 : 0;
  },
});

const SECOND_PAGE: PageSummary = {
  ...PAGE,
  id: "01890a5d-ac96-774b-bcce-b302099a8057",
  fileName: "b.html",
};

function htmlFile(name = "report.html", content = "<h1>Report</h1>") {
  return new File([content], name, { type: "text/html" });
}

beforeEach(() => {
  vi.mocked(uploadPage).mockReset();
  vi.mocked(updateKeypass).mockReset();
  vi.mocked(deletePage).mockReset();
  vi.mocked(authClient.signOut).mockReset();
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.error).mockReset();
  router.push.mockReset();
  router.refresh.mockReset();
  screenSize.narrow = false;
  layout.listOverflows = false;
  // The sort choice is saved in localStorage; start every test without one.
  localStorage.clear();
});

describe("Dashboard", () => {
  it("shows the signed-in user's email", () => {
    renderDashboard();
    expect(screen.getByText("alice@example.com")).toBeInTheDocument();
  });

  it("shows an empty state when there are no pages", () => {
    renderDashboard();
    expect(screen.getByText("Nothing hosted yet.")).toBeInTheDocument();
    expect(
      screen.getByText("Upload an HTML or Markdown file to get a share link."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });

  it("uses the singular for one page", () => {
    renderDashboard([PAGE]);
    expect(screen.getByText("1 hosted file")).toBeInTheDocument();
  });

  it("lists every page", () => {
    renderDashboard([
      PAGE,
      { ...PAGE, id: "01890a5d-ac96-774b-bcce-b302099a8057", fileName: "b.html" },
    ]);
    expect(screen.getByText("2 hosted files")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("report.html")).toBeInTheDocument();
    expect(screen.getByText("b.html")).toBeInTheDocument();
  });

  it("keeps the upload card outside the list of pages", () => {
    renderDashboard([
      PAGE,
      { ...PAGE, id: "01890a5d-ac96-774b-bcce-b302099a8057", fileName: "b.html" },
    ]);
    const list = screen.getByRole("list", { name: "Hosted pages" });
    const panel = screen.getByTestId("upload-panel");

    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(panel).getByText("Upload a page")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Host page" })).toBeInTheDocument();
    expect(list).not.toContainElement(panel);
    expect(panel).not.toContainElement(list);
  });

  // jsdom has no layout, so these check the classes that make the layout;
  // e2e_tests/dashboard.spec.ts checks the real scrolling in a browser.
  it("scrolls the list of pages instead of the whole page, on every screen size", () => {
    const { container } = renderDashboard([PAGE]);
    const root = container.firstElementChild!;
    const list = screen.getByRole("list", { name: "Hosted pages" });

    // Not lg: variants, so narrow screens get the same fixed layout.
    expect(root).toHaveClass("h-dvh", "flex-none", "overflow-hidden");
    expect(list).toHaveClass("overflow-y-auto", "min-h-0");
  });

  it("gives both scroll areas the slim scrollbar", () => {
    renderDashboard([PAGE]);
    expect(screen.getByRole("list", { name: "Hosted pages" })).toHaveClass("scrollbar-slim");
    expect(screen.getByTestId("upload-panel")).toHaveClass("scrollbar-slim");
  });

  it("signs out and goes to the sign-in page", async () => {
    vi.mocked(authClient.signOut).mockResolvedValue(
      {} as Awaited<ReturnType<typeof authClient.signOut>>,
    );
    renderDashboard();

    await userEvent.setup().click(screen.getByRole("button", { name: "Sign out" }));

    expect(authClient.signOut).toHaveBeenCalled();
    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith("/sign-in"));
    expect(router.refresh).toHaveBeenCalled();
  });
});

describe("Dashboard sorting", () => {
  // Added in this order: banana, then apple, then cherry.
  const SORT_PAGES: PageSummary[] = [
    {
      ...PAGE,
      id: "0189b7d4-1c2e-7f3a-9d5b-000000000001",
      fileName: "banana.html",
      createdAt: "2026-03-01T09:00:00.000Z",
      createdLabel: "Mar 1, 2026, 9:00 AM UTC",
    },
    {
      ...PAGE,
      id: "0189b7d4-1c2e-7f3a-9d5b-000000000002",
      fileName: "apple.html",
      createdAt: "2026-03-02T09:00:00.000Z",
      createdLabel: "Mar 2, 2026, 9:00 AM UTC",
    },
    {
      ...PAGE,
      id: "0189b7d4-1c2e-7f3a-9d5b-000000000003",
      fileName: "cherry.md",
      createdAt: "2026-03-03T09:00:00.000Z",
      createdLabel: "Mar 3, 2026, 9:00 AM UTC",
    },
  ];

  const sortBy = () => screen.getByLabelText<HTMLSelectElement>("Sort by");
  const order = () => screen.getByLabelText<HTMLSelectElement>("Order");
  /** The file names, top to bottom, as the list shows them. */
  const shownOrder = () =>
    within(screen.getByRole("list", { name: "Hosted pages" }))
      .getAllByRole("listitem")
      .map((item) => within(item).getByText(/\.(html|md)$/).textContent);
  const optionLabels = (select: HTMLSelectElement) =>
    [...select.options].map((option) => option.textContent);

  it("has no sort controls with no pages or a single page", () => {
    const { rerender } = renderDashboard([]);
    expect(screen.queryByRole("group", { name: "Sort pages" })).not.toBeInTheDocument();

    rerender(<Dashboard user={USER} pages={[PAGE]} />);
    expect(screen.queryByRole("group", { name: "Sort pages" })).not.toBeInTheDocument();
  });

  it("shows the sort controls once there are two pages", () => {
    renderDashboard(SORT_PAGES.slice(0, 2));
    const group = screen.getByRole("group", { name: "Sort pages" });
    expect(within(group).getByLabelText("Sort by")).toBeInTheDocument();
    expect(within(group).getByLabelText("Order")).toBeInTheDocument();
  });

  it("starts with the newest page first", () => {
    renderDashboard(SORT_PAGES);

    expect(sortBy()).toHaveValue("date");
    expect(order()).toHaveValue("desc");
    expect(shownOrder()).toEqual(["cherry.md", "apple.html", "banana.html"]);
  });

  it("sorts by date added, oldest first", async () => {
    renderDashboard(SORT_PAGES);

    await userEvent.setup().selectOptions(order(), "Ascending (oldest first)");

    expect(shownOrder()).toEqual(["banana.html", "apple.html", "cherry.md"]);
  });

  it("sorts by file name, A to Z and Z to A", async () => {
    renderDashboard(SORT_PAGES);
    const user = userEvent.setup();

    await user.selectOptions(sortBy(), "File name");
    await user.selectOptions(order(), "Ascending (A–Z)");
    expect(shownOrder()).toEqual(["apple.html", "banana.html", "cherry.md"]);

    await user.selectOptions(order(), "Descending (Z–A)");
    expect(shownOrder()).toEqual(["cherry.md", "banana.html", "apple.html"]);
  });

  it("names each order in terms of what is being sorted", async () => {
    renderDashboard(SORT_PAGES);
    expect(optionLabels(sortBy())).toEqual(["Date added", "File name"]);
    expect(optionLabels(order())).toEqual([
      "Ascending (oldest first)",
      "Descending (newest first)",
    ]);

    await userEvent.setup().selectOptions(sortBy(), "File name");

    expect(optionLabels(order())).toEqual(["Ascending (A–Z)", "Descending (Z–A)"]);
  });

  it("keeps the chosen direction when switching what to sort by", async () => {
    renderDashboard(SORT_PAGES);
    const user = userEvent.setup();

    // Descending by date (the default) becomes descending by name.
    await user.selectOptions(sortBy(), "File name");
    expect(order()).toHaveValue("desc");
    expect(shownOrder()).toEqual(["cherry.md", "banana.html", "apple.html"]);

    await user.selectOptions(order(), "Ascending (A–Z)");
    await user.selectOptions(sortBy(), "Date added");
    expect(order()).toHaveValue("asc");
    expect(shownOrder()).toEqual(["banana.html", "apple.html", "cherry.md"]);
  });

  it("keeps the chosen order when the list refreshes with a new page", async () => {
    const { rerender } = renderDashboard(SORT_PAGES);
    const user = userEvent.setup();
    await user.selectOptions(sortBy(), "File name");
    await user.selectOptions(order(), "Ascending (A–Z)");

    // The server lists pages newest first; the new page lands in name order.
    const added: PageSummary = {
      ...PAGE,
      id: "0189b7d4-1c2e-7f3a-9d5b-000000000004",
      fileName: "avocado.html",
      createdAt: "2026-03-04T09:00:00.000Z",
    };
    rerender(<Dashboard user={USER} pages={[added, ...SORT_PAGES.toReversed()]} />);

    expect(sortBy()).toHaveValue("name");
    expect(order()).toHaveValue("asc");
    expect(shownOrder()).toEqual(["apple.html", "avocado.html", "banana.html", "cherry.md"]);
  });

  it("goes back to the top of the list when the order changes", async () => {
    renderDashboard(SORT_PAGES);
    const list = screen.getByRole("list", { name: "Hosted pages" });
    list.scrollTop = 250;

    await userEvent.setup().selectOptions(sortBy(), "File name");

    expect(list.scrollTop).toBe(0);
  });

  describe("remembering the choice", () => {
    const STORAGE_KEY = "shareable.pageSort";

    it("saves the choice in the browser", async () => {
      renderDashboard(SORT_PAGES);
      const user = userEvent.setup();

      await user.selectOptions(sortBy(), "File name");
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual({ key: "name", order: "desc" });

      await user.selectOptions(order(), "Ascending (A–Z)");
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual({ key: "name", order: "asc" });
    });

    it("starts with the saved choice", () => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ key: "name", order: "asc" }));
      renderDashboard(SORT_PAGES);

      expect(sortBy()).toHaveValue("name");
      expect(order()).toHaveValue("asc");
      expect(shownOrder()).toEqual(["apple.html", "banana.html", "cherry.md"]);
    });

    it("keeps the choice when the dashboard is opened again", async () => {
      const { unmount } = renderDashboard(SORT_PAGES);
      await userEvent.setup().selectOptions(order(), "Ascending (oldest first)");
      unmount();

      renderDashboard(SORT_PAGES);

      expect(sortBy()).toHaveValue("date");
      expect(order()).toHaveValue("asc");
      expect(shownOrder()).toEqual(["banana.html", "apple.html", "cherry.md"]);
    });

    it("keeps the choice even while there are too few pages to show the controls", async () => {
      const { rerender } = renderDashboard(SORT_PAGES);
      const user = userEvent.setup();
      await user.selectOptions(sortBy(), "File name");
      await user.selectOptions(order(), "Ascending (A–Z)");

      rerender(<Dashboard user={USER} pages={[SORT_PAGES[0]]} />);
      expect(screen.queryByRole("group", { name: "Sort pages" })).not.toBeInTheDocument();

      rerender(<Dashboard user={USER} pages={SORT_PAGES} />);
      expect(sortBy()).toHaveValue("name");
      expect(shownOrder()).toEqual(["apple.html", "banana.html", "cherry.md"]);
    });

    it.each([
      ["damaged", "{not json"],
      ["an unknown sort", JSON.stringify({ key: "size", order: "asc" })],
      ["an unknown order", JSON.stringify({ key: "name", order: "up" })],
    ])("starts newest first when the saved choice is %s", (_label, saved) => {
      localStorage.setItem(STORAGE_KEY, saved);
      renderDashboard(SORT_PAGES);

      expect(sortBy()).toHaveValue("date");
      expect(order()).toHaveValue("desc");
      expect(shownOrder()).toEqual(["cherry.md", "apple.html", "banana.html"]);
    });

    it("follows a choice made in another tab", () => {
      renderDashboard(SORT_PAGES);

      // What the browser does when another tab saves a new choice.
      act(() => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ key: "name", order: "asc" }));
        window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
      });

      expect(sortBy()).toHaveValue("name");
      expect(shownOrder()).toEqual(["apple.html", "banana.html", "cherry.md"]);
    });

    it("still sorts when the browser won't save the choice", async () => {
      // A fresh copy of the modules, so this test's unsaved choice can't
      // carry over to the other tests.
      vi.resetModules();
      const { Dashboard: FreshDashboard } = await import("@/components/dashboard");
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      });
      render(<FreshDashboard user={USER} pages={SORT_PAGES} />);
      const user = userEvent.setup();

      await user.selectOptions(sortBy(), "File name");
      await user.selectOptions(order(), "Ascending (A–Z)");

      expect(shownOrder()).toEqual(["apple.html", "banana.html", "cherry.md"]);
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });
  });

  it("keeps each card's own details with it when reordered", async () => {
    renderDashboard(SORT_PAGES);
    const user = userEvent.setup();

    await user.selectOptions(sortBy(), "File name");
    await user.selectOptions(order(), "Ascending (A–Z)");

    const first = within(screen.getByRole("list", { name: "Hosted pages" })).getAllByRole(
      "listitem",
    )[0];
    expect(within(first).getByText("apple.html")).toBeInTheDocument();
    expect(within(first).getByText("Added Mar 2, 2026, 9:00 AM UTC")).toBeInTheDocument();
  });
});

describe("Dashboard search", () => {
  const NO_MATCH = "No file names contain the text typed";
  // Added in this order: sales-report, then notes, then team-report.
  const SEARCH_PAGES: PageSummary[] = ["sales-report.html", "notes.md", "team-report.html"].map(
    (fileName, index) => ({
      ...PAGE,
      id: `0189b7d4-1c2e-7f3a-9d5b-00000000000${index + 1}`,
      fileName,
      createdAt: `2026-03-0${index + 1}T09:00:00.000Z`,
    }),
  );
  const ALL = ["team-report.html", "notes.md", "sales-report.html"];

  const field = () => screen.getByRole("searchbox", { name: "Search file names" });
  const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const titles = () =>
    screen
      .queryAllByRole("listitem")
      .map((item) => item.querySelector('[data-slot="card-title"]')!);
  /** The file names, top to bottom; empty when there is no list. */
  const shown = () => titles().map((title) => title.textContent);
  /** The marked parts of each file name, top to bottom. */
  const marks = () =>
    titles().map((title) => [...title.querySelectorAll("mark")].map((mark) => mark.textContent));

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("has no search field when there are no pages", () => {
    renderDashboard();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.queryByText(NO_MATCH)).not.toBeInTheDocument();
  });

  it("starts with an empty field and every page listed", () => {
    renderDashboard(SEARCH_PAGES);
    expect(field()).toHaveValue("");
    wait(1000);
    expect(shown()).toEqual(ALL);
  });

  it("searches 500 ms after the last character, not before", () => {
    renderDashboard(SEARCH_PAGES);
    type("notes");
    expect(field()).toHaveValue("notes");

    wait(499);
    expect(shown()).toEqual(ALL);
    wait(1);
    expect(shown()).toEqual(["notes.md"]);
  });

  it("starts the 500 ms again with every character", () => {
    renderDashboard(SEARCH_PAGES);
    type("n");
    wait(400);
    type("no");
    wait(400);
    type("not");
    wait(499);
    expect(shown()).toEqual(ALL);
    wait(1);
    expect(shown()).toEqual(["notes.md"]);
  });

  it("keeps the current results while the next text is being typed", () => {
    renderDashboard(SEARCH_PAGES);
    type("notes");
    wait(500);
    type("report");
    wait(499);
    expect(shown()).toEqual(["notes.md"]);
    wait(1);
    expect(shown()).toEqual(["team-report.html", "sales-report.html"]);
  });

  it("shows a message instead of the list when no file name contains the text", () => {
    renderDashboard(SEARCH_PAGES);
    type("budget");
    wait(499);
    expect(screen.queryByText(NO_MATCH)).not.toBeInTheDocument();
    wait(1);
    expect(screen.getByRole("status")).toHaveTextContent(new RegExp(`^${NO_MATCH}$`));
    expect(screen.queryByRole("list", { name: "Hosted pages" })).not.toBeInTheDocument();
    // The field stays, so the user can correct the text.
    expect(field()).toHaveValue("budget");
  });

  it("also finds file names that sound like the text, after the same wait", () => {
    renderDashboard(SEARCH_PAGES);
    type("riport");
    wait(499);
    expect(shown()).toEqual(ALL);
    wait(1);
    expect(shown()).toEqual(["team-report.html", "sales-report.html"]);
    expect(screen.queryByText(NO_MATCH)).not.toBeInTheDocument();
  });

  it("marks the matched text in each file name, once the search has run", () => {
    renderDashboard(SEARCH_PAGES);
    type("port");
    wait(499);
    expect(marks()).toEqual([[], [], []]);
    wait(1);
    expect(marks()).toEqual([["port"], ["port"]]);
    // The names themselves are unchanged.
    expect(shown()).toEqual(["team-report.html", "sales-report.html"]);

    type("");
    wait(500);
    expect(marks()).toEqual([[], [], []]);
  });

  it("marks the word that sounds like the text", () => {
    renderDashboard(SEARCH_PAGES);
    type("riport");
    wait(500);
    expect(marks()).toEqual([["report"], ["report"]]);
  });

  it("cuts off long file names, except while they have marks to show", () => {
    renderDashboard([PAGE]);
    expect(titles()[0]).toHaveClass("truncate");
    type("report");
    wait(500);
    expect(titles()[0]).not.toHaveClass("truncate");
  });

  it("lists every page again once the field is cleared", () => {
    renderDashboard(SEARCH_PAGES);
    type("budget");
    wait(500);
    type("");
    wait(500);
    expect(screen.queryByText(NO_MATCH)).not.toBeInTheDocument();
    expect(shown()).toEqual(ALL);
  });

  it("also works with a single page", () => {
    renderDashboard([PAGE]);
    type("zzz");
    wait(500);
    expect(screen.getByText(NO_MATCH)).toBeInTheDocument();
    type("report");
    wait(500);
    expect(shown()).toEqual(["report.html"]);
  });

  it("sorts the pages found", () => {
    renderDashboard(SEARCH_PAGES);
    type("report");
    wait(500);
    fireEvent.change(screen.getByLabelText("Order"), { target: { value: "asc" } });
    expect(shown()).toEqual(["sales-report.html", "team-report.html"]);
    expect(field()).toHaveValue("report");
  });

  it("keeps searching when the list refreshes", () => {
    const { rerender } = renderDashboard(SEARCH_PAGES);
    type("report");
    wait(500);
    const added = ["new-report.html", "other.html"].map((fileName, index) => ({
      ...PAGE,
      id: `0189b7d4-1c2e-7f3a-9d5b-00000000001${index}`,
      fileName,
      createdAt: "2026-03-09T09:00:00.000Z",
    }));
    rerender(<Dashboard user={USER} pages={[...SEARCH_PAGES, ...added]} />);
    expect(shown()).toEqual(["new-report.html", "team-report.html", "sales-report.html"]);
  });

  it("shows the message when the last page found is removed", () => {
    const { rerender } = renderDashboard(SEARCH_PAGES);
    type("notes");
    wait(500);
    rerender(
      <Dashboard user={USER} pages={SEARCH_PAGES.filter((p) => p.fileName !== "notes.md")} />,
    );
    expect(screen.getByText(NO_MATCH)).toBeInTheDocument();
  });

  it("goes back to the top of the list when the search runs, and only then", () => {
    renderDashboard(SEARCH_PAGES);
    const list = screen.getByRole("list", { name: "Hosted pages" });
    list.scrollTop = 120;
    wait(1000);
    expect(list.scrollTop).toBe(120);
    type("report");
    wait(499);
    expect(list.scrollTop).toBe(120);
    wait(1);
    expect(list.scrollTop).toBe(0);
  });
});

describe("Dashboard upload card folding", () => {
  const formParts = () => [
    screen.getByLabelText("HTML or Markdown file"),
    // hidden: true also finds it while folded, to check that it is hidden.
    screen.getByRole("button", { name: "Host page", hidden: true }),
    screen.getByText("The file is stored as-is and served only after the keypass matches."),
  ];

  it("on a wide screen, shows the whole card and its title can't fold it", () => {
    renderDashboard([PAGE]);

    expect(screen.queryByRole("button", { name: "Upload a page" })).not.toBeInTheDocument();
    expect(screen.getByText("Upload a page")).toBeVisible();
    for (const part of formParts()) expect(part).toBeVisible();
  });

  it("on a narrow screen, starts unfolded, with the title as a toggle, when the page cards fit", () => {
    screenSize.narrow = true;
    renderDashboard([PAGE]);

    const toggle = screen.getByRole("button", { name: "Upload a page" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(toggle.getAttribute("aria-controls")!)).toContainElement(
      screen.getByRole("button", { name: "Host page" }),
    );
    for (const part of formParts()) expect(part).toBeVisible();
  });

  it("on a narrow screen, folds and unfolds the card when its title is clicked", async () => {
    screenSize.narrow = true;
    renderDashboard([PAGE]);
    const user = userEvent.setup();
    const toggle = screen.getByRole("button", { name: "Upload a page" });

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toBeVisible();
    for (const part of formParts()) expect(part).not.toBeVisible();
    // The list of pages is still there.
    expect(screen.getByRole("list", { name: "Hosted pages" })).toBeVisible();

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    for (const part of formParts()) expect(part).toBeVisible();
  });

  it("can be folded and unfolded with the keyboard", async () => {
    screenSize.narrow = true;
    renderDashboard([PAGE]);
    const user = userEvent.setup();
    const toggle = screen.getByRole("button", { name: "Upload a page" });

    toggle.focus();
    await user.keyboard("{Enter}");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.keyboard(" ");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });

  it("keeps what was typed while folded", async () => {
    screenSize.narrow = true;
    renderDashboard([PAGE]);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Keypass", { selector: "#upload-keypass" }), "half typed");

    await user.click(screen.getByRole("button", { name: "Upload a page" }));
    await user.click(screen.getByRole("button", { name: "Upload a page" }));

    expect(screen.getByLabelText("Keypass", { selector: "#upload-keypass" })).toHaveValue(
      "half typed",
    );
  });

  it("shows the whole card again when a folded narrow screen becomes wide", async () => {
    screenSize.narrow = true;
    renderDashboard([PAGE]);
    await userEvent.setup().click(screen.getByRole("button", { name: "Upload a page" }));
    for (const part of formParts()) expect(part).not.toBeVisible();

    act(() => screenSize.resize(false));

    expect(screen.queryByRole("button", { name: "Upload a page" })).not.toBeInTheDocument();
    for (const part of formParts()) expect(part).toBeVisible();
  });

  describe("starting folded", () => {
    const toggle = () => screen.getByRole("button", { name: "Upload a page" });

    it("on a narrow screen, starts folded when the page cards wouldn't fit beside the open card", () => {
      screenSize.narrow = true;
      layout.listOverflows = true;
      renderDashboard([PAGE, SECOND_PAGE]);

      expect(toggle()).toHaveAttribute("aria-expanded", "false");
      for (const part of formParts()) expect(part).not.toBeVisible();
      expect(screen.getByRole("list", { name: "Hosted pages" })).toBeVisible();
    });

    it("on a narrow screen, starts unfolded when there are no pages", () => {
      screenSize.narrow = true;
      renderDashboard([]);

      expect(toggle()).toHaveAttribute("aria-expanded", "true");
      for (const part of formParts()) expect(part).toBeVisible();
    });

    it("on a wide screen, never folds, even when the list needs scrolling", () => {
      layout.listOverflows = true;
      renderDashboard([PAGE, SECOND_PAGE]);

      expect(screen.queryByRole("button", { name: "Upload a page" })).not.toBeInTheDocument();
      for (const part of formParts()) expect(part).toBeVisible();
    });

    it("can be unfolded, and stays unfolded when the list changes", async () => {
      screenSize.narrow = true;
      layout.listOverflows = true;
      const { rerender } = renderDashboard([PAGE, SECOND_PAGE]);

      await userEvent.setup().click(toggle());
      expect(toggle()).toHaveAttribute("aria-expanded", "true");

      const third = { ...PAGE, id: "0189b7d4-1c2e-7f3a-9d5b-6e8f0a1b2c3d", fileName: "c.html" };
      rerender(<Dashboard user={USER} pages={[third, PAGE, SECOND_PAGE]} />);
      expect(toggle()).toHaveAttribute("aria-expanded", "true");
      for (const part of formParts()) expect(part).toBeVisible();
    });

    it("doesn't fold the card when an upload makes the list too long", () => {
      screenSize.narrow = true;
      const { rerender } = renderDashboard([PAGE]);
      expect(toggle()).toHaveAttribute("aria-expanded", "true");

      // The new page no longer fits, but the user is using the form.
      layout.listOverflows = true;
      rerender(<Dashboard user={USER} pages={[SECOND_PAGE, PAGE]} />);

      expect(toggle()).toHaveAttribute("aria-expanded", "true");
      for (const part of formParts()) expect(part).toBeVisible();
    });

    it("applies the same rule each time a wide screen becomes narrow", () => {
      layout.listOverflows = true;
      renderDashboard([PAGE, SECOND_PAGE]);

      act(() => screenSize.resize(true));
      expect(toggle()).toHaveAttribute("aria-expanded", "false");

      act(() => screenSize.resize(false));
      for (const part of formParts()) expect(part).toBeVisible();

      act(() => screenSize.resize(true));
      expect(toggle()).toHaveAttribute("aria-expanded", "false");

      // With room for the page cards, it stays open.
      act(() => screenSize.resize(false));
      layout.listOverflows = false;
      act(() => screenSize.resize(true));
      expect(toggle()).toHaveAttribute("aria-expanded", "true");
    });
  });

  it("offers the toggle once a wide screen becomes narrow", () => {
    renderDashboard([PAGE]);
    expect(screen.queryByRole("button", { name: "Upload a page" })).not.toBeInTheDocument();

    act(() => screenSize.resize(true));

    expect(screen.getByRole("button", { name: "Upload a page" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });
});

describe("Dashboard upload form", () => {
  async function upload(file: File, keypass = "open sesame") {
    // applyAccept: false lets the test pick a file the input's accept= filter
    // would hide, to check the component's own file-type check.
    const user = userEvent.setup({ applyAccept: false });
    const fileInput = screen.getByLabelText<HTMLInputElement>("HTML or Markdown file");
    // jsdom can't see files picked through user-event, so its native
    // `required` check would block the submit. That check is the browser's
    // job; skip it here to test the component's own validation.
    fileInput.form!.noValidate = true;
    await user.upload(fileInput, file);
    await user.type(screen.getByLabelText("Keypass", { selector: "#upload-keypass" }), keypass);
    await user.click(screen.getByRole("button", { name: "Host page" }));
  }

  it("shows the chosen file name", async () => {
    renderDashboard();
    expect(screen.getByText("Max 1.5 MB. .html, .htm or .md")).toBeInTheDocument();

    await userEvent.setup().upload(screen.getByLabelText("HTML or Markdown file"), htmlFile());

    expect(screen.getByText("report.html")).toBeInTheDocument();
  });

  it("reads the file and sends its HTML, name and keypass to uploadPage", async () => {
    vi.mocked(uploadPage).mockResolvedValue({ ok: true });
    renderDashboard();

    await upload(htmlFile("report.html", "<h1>Report</h1>"), "open sesame");

    await vi.waitFor(() => expect(uploadPage).toHaveBeenCalledTimes(1));
    const formData = vi.mocked(uploadPage).mock.calls[0][1];
    expect(formData.get("html")).toBe("<h1>Report</h1>");
    expect(formData.get("fileName")).toBe("report.html");
    expect(formData.get("keypass")).toBe("open sesame");
    expect(formData.has("file")).toBe(false);
  });

  it("accepts .htm files with an uppercase extension", async () => {
    vi.mocked(uploadPage).mockResolvedValue({ ok: true });
    renderDashboard();

    await upload(htmlFile("REPORT.HTM"));

    await vi.waitFor(() => expect(uploadPage).toHaveBeenCalled());
  });

  it("sends a Markdown file's source and name to uploadPage", async () => {
    vi.mocked(uploadPage).mockResolvedValue({ ok: true });
    renderDashboard();

    // Browsers often report no type for .md files, so only the name counts.
    await upload(new File(["# Notes"], "notes.md", { type: "" }));

    await vi.waitFor(() => expect(uploadPage).toHaveBeenCalledTimes(1));
    const formData = vi.mocked(uploadPage).mock.calls[0][1];
    expect(formData.get("html")).toBe("# Notes");
    expect(formData.get("fileName")).toBe("notes.md");
  });

  it("lets the file picker offer HTML and Markdown files", () => {
    renderDashboard();
    const accept = screen.getByLabelText("HTML or Markdown file").getAttribute("accept")!;
    expect(accept.split(",")).toEqual(expect.arrayContaining([".html", ".htm", ".md"]));
  });

  it("rejects a file that is not HTML or Markdown without calling the server", async () => {
    renderDashboard();

    await upload(new File(["hello"], "notes.txt", { type: "text/plain" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Only .html and .md files can be hosted.",
    );
    expect(uploadPage).not.toHaveBeenCalled();
  });

  it("rejects an empty file without calling the server", async () => {
    renderDashboard();

    await upload(htmlFile("empty.html", ""));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Choose an .html or .md file.",
    );
    expect(uploadPage).not.toHaveBeenCalled();
  });

  it("shows the server's error", async () => {
    vi.mocked(uploadPage).mockResolvedValue({
      error: "File is too large (max 1.5 MB).",
    });
    renderDashboard();

    await upload(htmlFile());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "File is too large (max 1.5 MB).",
    );
    expect(toast.success).not.toHaveBeenCalled();
  });

  describe("after a failed upload", () => {
    const ERROR = "Only .html and .md files can be hosted.";
    const keypassField = () =>
      screen.getByLabelText("Keypass", { selector: "#upload-keypass" });

    beforeEach(async () => {
      renderDashboard();
      await upload(new File(["hello"], "notes.txt", { type: "text/plain" }));
      await screen.findByRole("alert");
    });

    it("keeps the keypass and clears the old file name", () => {
      expect(keypassField()).toHaveValue("open sesame");
      expect(screen.queryByText("notes.txt")).not.toBeInTheDocument();
      expect(screen.getByText("Max 1.5 MB. .html, .htm or .md")).toBeInTheDocument();
    });

    it("keeps the error when the user clicks without changing anything", async () => {
      const user = userEvent.setup();
      await user.click(document.body);
      await user.click(keypassField());
      expect(screen.getByRole("alert")).toHaveTextContent(ERROR);
    });

    it("clears the error when another file is chosen", async () => {
      await userEvent
        .setup()
        .upload(screen.getByLabelText("HTML or Markdown file"), htmlFile());
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByText("report.html")).toBeInTheDocument();
    });

    it("clears the error when the keypass is edited", async () => {
      await userEvent.setup().type(keypassField(), "!");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(keypassField()).toHaveValue("open sesame!");
    });

    it("shows the same error again when the next upload fails too", async () => {
      await upload(new File(["hello"], "again.txt", { type: "text/plain" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(ERROR);
    });
  });

  it("confirms, resets the form and refreshes after a successful upload", async () => {
    vi.mocked(uploadPage).mockResolvedValue({ ok: true });
    renderDashboard();

    await upload(htmlFile());

    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith("Page hosted."));
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Keypass", { selector: "#upload-keypass" })).toHaveValue("");
    expect(screen.getByText("Max 1.5 MB. .html, .htm or .md")).toBeInTheDocument();
  });

  it("shows a pending state while uploading", async () => {
    let finish!: (value: { ok: true }) => void;
    vi.mocked(uploadPage).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    renderDashboard();

    await upload(htmlFile());

    expect(
      await screen.findByRole("button", { name: "Uploading…" }),
    ).toBeDisabled();
    finish({ ok: true });
    expect(await screen.findByRole("button", { name: "Host page" })).toBeEnabled();
  });
});

describe("Dashboard page row", () => {
  function row() {
    return within(screen.getByRole("listitem"));
  }

  it("shows the file name and when it was added", () => {
    renderDashboard([PAGE]);
    expect(row().getByText("report.html")).toBeInTheDocument();
    expect(row().getByText("Added Mar 2, 2026, 2:05 PM UTC")).toBeInTheDocument();
  });

  it("hides the keypass until shown, and can hide it again", async () => {
    const user = userEvent.setup();
    renderDashboard([PAGE]);
    const keypass = row().getByLabelText("Keypass");

    expect(keypass).toHaveAttribute("type", "password");
    expect(keypass).toHaveValue("open sesame");

    await user.click(row().getByRole("button", { name: "Show keypass" }));
    expect(keypass).toHaveAttribute("type", "text");

    await user.click(row().getByRole("button", { name: "Hide keypass" }));
    expect(keypass).toHaveAttribute("type", "password");
  });

  describe("copying", () => {
    it("copies the keypass", async () => {
      const user = userEvent.setup();
      const writeText = vi.spyOn(navigator.clipboard, "writeText");
      renderDashboard([PAGE]);

      await user.click(row().getByRole("button", { name: "Copy keypass" }));

      expect(writeText).toHaveBeenCalledWith("open sesame");
      expect(toast.success).toHaveBeenCalledWith("Keypass copied.");
    });

    it("copies the share link", async () => {
      const user = userEvent.setup();
      const writeText = vi.spyOn(navigator.clipboard, "writeText");
      renderDashboard([PAGE]);

      await user.click(row().getByRole("button", { name: "Share link" }));

      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/p/${PAGE.id}`,
      );
      expect(toast.success).toHaveBeenCalledWith("Link copied.");
    });

    it("reports when the clipboard is unavailable", async () => {
      const user = userEvent.setup();
      vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(
        new Error("denied"),
      );
      renderDashboard([PAGE]);

      await user.click(row().getByRole("button", { name: "Copy keypass" }));

      expect(toast.error).toHaveBeenCalledWith("Could not copy to the clipboard.");
      expect(toast.success).not.toHaveBeenCalled();
    });
  });

  describe("changing the keypass", () => {
    function newKeypassInput() {
      return row().getByLabelText("New keypass for report.html");
    }

    it("enables the button only once 4 non-space characters are typed", async () => {
      const user = userEvent.setup();
      renderDashboard([PAGE]);
      const button = row().getByRole("button", { name: "Set keypass" });

      expect(button).toBeDisabled();
      await user.type(newKeypassInput(), "   abc   ");
      expect(button).toBeDisabled();
      await user.type(newKeypassInput(), "d");
      expect(button).toBeEnabled();
    });

    it("saves the new keypass, clears the field and refreshes", async () => {
      vi.mocked(updateKeypass).mockResolvedValue({ ok: true });
      const user = userEvent.setup();
      renderDashboard([PAGE]);

      await user.type(newKeypassInput(), "brand new");
      await user.click(row().getByRole("button", { name: "Set keypass" }));

      expect(updateKeypass).toHaveBeenCalledWith(PAGE.id, "brand new");
      await vi.waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith("Keypass updated."),
      );
      expect(newKeypassInput()).toHaveValue("");
      expect(router.refresh).toHaveBeenCalled();
    });

    it("shows the server's error and keeps what was typed", async () => {
      vi.mocked(updateKeypass).mockResolvedValue({
        error: "That page was not found.",
      });
      const user = userEvent.setup();
      renderDashboard([PAGE]);

      await user.type(newKeypassInput(), "brand new");
      await user.click(row().getByRole("button", { name: "Set keypass" }));

      await vi.waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith("That page was not found."),
      );
      expect(newKeypassInput()).toHaveValue("brand new");
      expect(router.refresh).not.toHaveBeenCalled();
    });
  });

  describe("removing", () => {
    it("asks for confirmation before deleting", async () => {
      const user = userEvent.setup();
      renderDashboard([PAGE]);

      await user.click(row().getByRole("button", { name: "Remove" }));

      const dialog = await screen.findByRole("alertdialog");
      expect(dialog).toHaveTextContent("Remove this page?");
      expect(dialog).toHaveTextContent(
        "report.html will be deleted and the share link will stop working.",
      );
      expect(deletePage).not.toHaveBeenCalled();
    });

    it("does nothing when cancelled", async () => {
      const user = userEvent.setup();
      renderDashboard([PAGE]);

      await user.click(row().getByRole("button", { name: "Remove" }));
      await user.click(
        within(await screen.findByRole("alertdialog")).getByRole("button", {
          name: "Cancel",
        }),
      );

      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(deletePage).not.toHaveBeenCalled();
    });

    it("deletes the page when confirmed", async () => {
      vi.mocked(deletePage).mockResolvedValue({ ok: true });
      const user = userEvent.setup();
      renderDashboard([PAGE]);

      await user.click(row().getByRole("button", { name: "Remove" }));
      await user.click(
        within(await screen.findByRole("alertdialog")).getByRole("button", {
          name: "Remove",
        }),
      );

      expect(deletePage).toHaveBeenCalledWith(PAGE.id);
      await vi.waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith("Page removed."),
      );
      expect(router.refresh).toHaveBeenCalled();
    });

    it("reports a failed delete", async () => {
      vi.mocked(deletePage).mockResolvedValue({
        error: "That page was not found.",
      });
      const user = userEvent.setup();
      renderDashboard([PAGE]);

      await user.click(row().getByRole("button", { name: "Remove" }));
      await user.click(
        within(await screen.findByRole("alertdialog")).getByRole("button", {
          name: "Remove",
        }),
      );

      await vi.waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith("That page was not found."),
      );
      expect(router.refresh).not.toHaveBeenCalled();
    });
  });
});
