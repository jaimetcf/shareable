import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    signIn: { email: vi.fn() },
    signUp: { email: vi.fn() },
  },
}));

import { AuthScreen } from "@/components/auth-screen";
import { authClient } from "@/lib/auth-client";

const signIn = vi.mocked(authClient.signIn.email);
const signUp = vi.mocked(authClient.signUp.email);

type AuthResult = Awaited<ReturnType<typeof authClient.signIn.email>>;

function ok() {
  return { data: {}, error: null } as unknown as AuthResult;
}

function failure(message?: string) {
  return { data: null, error: { message } } as unknown as AuthResult;
}

beforeEach(() => {
  signIn.mockReset();
  signUp.mockReset();
  router.push.mockReset();
  router.refresh.mockReset();
});

describe("AuthScreen in sign-in mode", () => {
  async function fillAndSubmit(email: string, password: string) {
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Email"), email);
    await user.type(screen.getByLabelText("Password"), password);
    await user.click(screen.getByRole("button", { name: "Sign in" }));
  }

  it("shows the sign-in form without a name field", () => {
    render(<AuthScreen mode="sign-in" />);
    expect(screen.getByText("Welcome back")).toBeInTheDocument();
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute(
      "autocomplete",
      "current-password",
    );
    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute(
      "href",
      "/sign-up",
    );
  });

  it("signs in with the trimmed email and goes home", async () => {
    signIn.mockResolvedValue(ok());
    render(<AuthScreen mode="sign-in" />);

    await fillAndSubmit("  alice@example.com  ", "correct-password");

    expect(signIn).toHaveBeenCalledWith({
      email: "alice@example.com",
      password: "correct-password",
    });
    expect(signUp).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith("/");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("does not trim the password", async () => {
    signIn.mockResolvedValue(ok());
    render(<AuthScreen mode="sign-in" />);

    await fillAndSubmit("alice@example.com", " spaced password ");

    expect(signIn).toHaveBeenCalledWith(
      expect.objectContaining({ password: " spaced password " }),
    );
  });

  it("shows the error message and stays on the page", async () => {
    signIn.mockResolvedValue(failure("Invalid email or password"));
    render(<AuthScreen mode="sign-in" />);

    await fillAndSubmit("alice@example.com", "wrong-password");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid email or password",
    );
    expect(router.push).not.toHaveBeenCalled();
  });

  it("shows a fallback message when the error has none", async () => {
    signIn.mockResolvedValue(failure());
    render(<AuthScreen mode="sign-in" />);

    await fillAndSubmit("alice@example.com", "wrong-password");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong. Try again.",
    );
  });

  it("clears the previous error when submitting again", async () => {
    signIn.mockResolvedValueOnce(failure("Invalid email or password"));
    let finish!: (value: AuthResult) => void;
    signIn.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<AuthScreen mode="sign-in" />);
    const user = userEvent.setup();

    await fillAndSubmit("alice@example.com", "wrong-password");
    await screen.findByRole("alert");

    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    finish(ok());
  });

  it.each(["Email", "Password"])("clears the error when the %s field is edited", async (label) => {
    signIn.mockResolvedValue(failure("Invalid email or password"));
    render(<AuthScreen mode="sign-in" />);
    await fillAndSubmit("alice@example.com", "wrong-password");
    await screen.findByRole("alert");

    const user = userEvent.setup();
    await user.click(screen.getByLabelText(label));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    await user.keyboard("x");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("disables the button while signing in", async () => {
    let finish!: (value: AuthResult) => void;
    signIn.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<AuthScreen mode="sign-in" />);

    await fillAndSubmit("alice@example.com", "correct-password");

    expect(
      await screen.findByRole("button", { name: "Please wait…" }),
    ).toBeDisabled();

    finish(ok());
    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith("/"));
  });
});

describe("AuthScreen in sign-up mode", () => {
  async function fillAndSubmit(name: string, email: string, password: string) {
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Name"), name);
    await user.type(screen.getByLabelText("Email"), email);
    await user.type(screen.getByLabelText("Password"), password);
    await user.click(screen.getByRole("button", { name: "Create account" }));
  }

  it("shows the sign-up form with a name field", () => {
    render(<AuthScreen mode="sign-up" />);
    expect(screen.getByText("Create your account")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toBeRequired();
    expect(screen.getByLabelText("Password")).toHaveAttribute(
      "autocomplete",
      "new-password",
    );
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/sign-in",
    );
  });

  it("signs up with the trimmed name and email and goes home", async () => {
    signUp.mockResolvedValue(ok());
    render(<AuthScreen mode="sign-up" />);

    await fillAndSubmit("  Alice  ", " alice@example.com ", "long-enough-password");

    expect(signUp).toHaveBeenCalledWith({
      name: "Alice",
      email: "alice@example.com",
      password: "long-enough-password",
    });
    expect(signIn).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith("/");
  });

  it("shows the error message when sign-up fails", async () => {
    signUp.mockResolvedValue(failure("User already exists"));
    render(<AuthScreen mode="sign-up" />);

    await fillAndSubmit("Alice", "alice@example.com", "long-enough-password");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "User already exists",
    );
    expect(router.push).not.toHaveBeenCalled();
  });
});
