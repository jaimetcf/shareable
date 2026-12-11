import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
  createdLabel: "Mar 2, 2026, 2:05 PM UTC",
};

function renderDashboard(pages: PageSummary[] = []) {
  return render(<Dashboard user={USER} pages={pages} />);
}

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
