import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/pages", () => ({ unlockPage: vi.fn() }));

import { unlockPage, type ActionState } from "@/app/actions/pages";
import { KeypassGate } from "@/components/keypass-gate";

const PAGE_ID = "3f2b8c1e-9d4a-4b6f-8a2e-1c5d7e9f0a3b";

function renderGate() {
  return render(<KeypassGate pageId={PAGE_ID} fileName="report.html" />);
}

async function submitKeypass(keypass: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Keypass"), keypass);
  await user.click(screen.getByRole("button", { name: "Open page" }));
}

beforeEach(() => {
  vi.mocked(unlockPage).mockReset();
});

describe("KeypassGate", () => {
  it("shows which file is locked", () => {
    renderGate();
    expect(
      screen.getByRole("dialog", { name: "This page is locked" }),
    ).toHaveTextContent("Enter the keypass to open report.html.");
  });

  it("renders a password field with no error", () => {
    renderGate();
    const input = screen.getByLabelText("Keypass");
    expect(input).toHaveAttribute("type", "password");
    expect(input).toBeRequired();
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("has no close button", () => {
    renderGate();
    expect(screen.queryByRole("button", { name: /close/i })).not.toBeInTheDocument();
  });

  it("sends the page id and keypass to unlockPage", async () => {
    vi.mocked(unlockPage).mockResolvedValue({});
    renderGate();

    await submitKeypass("open sesame");

    expect(unlockPage).toHaveBeenCalledTimes(1);
    const formData = vi.mocked(unlockPage).mock.calls[0][1];
    expect(formData.get("pageId")).toBe(PAGE_ID);
    expect(formData.get("keypass")).toBe("open sesame");
  });

  it("shows the error returned by unlockPage", async () => {
    vi.mocked(unlockPage).mockResolvedValue({
      error: "That keypass does not match this page.",
    });
    renderGate();

    await submitKeypass("wrong");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That keypass does not match this page.",
    );
    expect(screen.getByLabelText("Keypass")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("clears the error when the visitor types again", async () => {
    vi.mocked(unlockPage).mockResolvedValue({
      error: "That keypass does not match this page.",
    });
    renderGate();
    await submitKeypass("wrong");
    await screen.findByRole("alert");

    await userEvent.setup().type(screen.getByLabelText("Keypass"), "o");

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Keypass")).not.toHaveAttribute("aria-invalid");
  });

  it("shows the error again after a second wrong keypass", async () => {
    vi.mocked(unlockPage).mockImplementation(async () => ({
      error: "That keypass does not match this page.",
    }));
    renderGate();
    await submitKeypass("wrong");
    await screen.findByRole("alert");

    await submitKeypass("also wrong");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That keypass does not match this page.",
    );
  });

  it("disables the button while checking", async () => {
    let finish!: (value: ActionState) => void;
    vi.mocked(unlockPage).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    renderGate();

    await submitKeypass("open sesame");

    const button = await screen.findByRole("button", { name: "Checking…" });
    expect(button).toBeDisabled();

    finish({ error: "That keypass does not match this page." });
    expect(
      await screen.findByRole("button", { name: "Open page" }),
    ).toBeEnabled();
  });
});
