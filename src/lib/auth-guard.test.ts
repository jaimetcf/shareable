import { beforeEach, describe, expect, it, vi } from "vitest";

import { RedirectError } from "@/test/next-mocks";

vi.mock("@/lib/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("next/navigation", async () =>
  (await import("@/test/next-mocks")).navigationMock(),
);

import { requireSignedOut, requireUser } from "@/lib/auth-guard";
import { getCurrentUser } from "@/lib/session";

const ALICE = { id: "alice", name: "Alice", email: "alice@example.com" };

beforeEach(() => {
  vi.mocked(getCurrentUser).mockReset();
});

describe("requireUser", () => {
  it("returns the signed-in user", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(ALICE);
    await expect(requireUser()).resolves.toEqual(ALICE);
  });

  it("redirects to sign-in when not signed in", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    await expect(requireUser()).rejects.toThrow(new RedirectError("/sign-in"));
  });

  it("checks the session again on every call", async () => {
    vi.mocked(getCurrentUser).mockResolvedValueOnce(ALICE).mockResolvedValueOnce(null);
    await expect(requireUser()).resolves.toEqual(ALICE);
    await expect(requireUser()).rejects.toThrow(new RedirectError("/sign-in"));
  });
});

describe("requireSignedOut", () => {
  it("lets signed-out visitors through", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    await expect(requireSignedOut()).resolves.toBeUndefined();
  });

  it("redirects signed-in users to the dashboard", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(ALICE);
    await expect(requireSignedOut()).rejects.toThrow(new RedirectError("/"));
  });
});

describe("when the session can't be read", () => {
  it.each([
    ["requireUser", requireUser],
    ["requireSignedOut", requireSignedOut],
  ])("%s fails instead of letting anyone through", async (_name, guard) => {
    vi.mocked(getCurrentUser).mockRejectedValue(new Error("database down"));
    await expect(guard()).rejects.toThrow("database down");
  });
});
