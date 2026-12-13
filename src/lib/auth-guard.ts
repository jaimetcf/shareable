import "server-only";

import { redirect } from "next/navigation";

import { getCurrentUser, type CurrentUser } from "@/lib/session";

/**
 * The app's auth checks. Every Server Component and Server Action that depends
 * on who is signed in calls one of these first, before reading or changing
 * any data.
 *
 * Both leave by redirecting, which works by throwing: don't call them inside a
 * try/catch that would swallow it.
 */

/** For signed-in users only: returns the user, or redirects to sign-in. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return user;
}

/** For signed-out visitors only: redirects signed-in users to the dashboard. */
export async function requireSignedOut(): Promise<void> {
  if (await getCurrentUser()) redirect("/");
}
