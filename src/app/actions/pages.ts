"use server";

import { and, eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getDb } from "@/db";
import { hostedPage } from "@/db/schema";
import {
  PAGE_ACCESS_COOKIE,
  keypassMatches,
  signPageAccess,
} from "@/lib/access";
import { requireUser } from "@/lib/auth-guard";
import {
  getOwnedPage,
  getPageForAccess,
  isHostableFileName,
  isPageId,
  normalizeFileName,
  validateHtml,
  validateKeypass,
} from "@/lib/pages";
import {
  forgiveUnlockTries,
  resetUnlockTries,
  takeUnlockTry,
  tooManyTriesMessage,
  visitorKey,
} from "@/lib/unlock-limit";

export type ActionState = { error?: string; ok?: boolean };

export async function uploadPage(
  _previous: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const fileName = normalizeFileName(String(formData.get("fileName") ?? ""));
  const html = String(formData.get("html") ?? "");
  const keypass = String(formData.get("keypass") ?? "").trim();

  if (!fileName || !isHostableFileName(fileName)) {
    return { error: "Choose an .html or .md file." };
  }

  const htmlError = validateHtml(html);
  if (htmlError) return { error: htmlError };

  const keypassError = validateKeypass(keypass);
  if (keypassError) return { error: keypassError };

  await getDb().insert(hostedPage).values({
    id: crypto.randomUUID(),
    userId: user.id,
    fileName,
    html,
    keypass,
  });

  revalidatePath("/");
  return { ok: true };
}

export async function deletePage(pageId: string): Promise<ActionState> {
  const user = await requireUser();
  if (!isPageId(pageId)) return { error: "That page was not found." };

  const owned = await getOwnedPage(user.id, pageId);
  if (!owned) return { error: "That page was not found." };

  await getDb()
    .delete(hostedPage)
    .where(and(eq(hostedPage.id, pageId), eq(hostedPage.userId, user.id)));

  revalidatePath("/");
  return { ok: true };
}

export async function updateKeypass(
  pageId: string,
  keypass: string,
): Promise<ActionState> {
  const user = await requireUser();
  if (!isPageId(pageId)) return { error: "That page was not found." };

  const nextKeypass = keypass.trim();
  const keypassError = validateKeypass(nextKeypass);
  if (keypassError) return { error: keypassError };

  const owned = await getOwnedPage(user.id, pageId);
  if (!owned) return { error: "That page was not found." };

  await getDb()
    .update(hostedPage)
    .set({ keypass: nextKeypass, updatedAt: new Date() })
    .where(and(eq(hostedPage.id, pageId), eq(hostedPage.userId, user.id)));
  await resetUnlockTries(pageId);

  revalidatePath("/");
  return { ok: true };
}

export async function unlockPage(
  _previous: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const pageId = String(formData.get("pageId") ?? "");
  const keypass = String(formData.get("keypass") ?? "").trim();

  if (!isPageId(pageId)) {
    return { error: "That page was not found." };
  }

  const page = await getPageForAccess(pageId);
  const visitor = visitorKey(await headers());
  if (page) {
    // Before the keypass is checked, so a refused try never learns whether it
    // was right.
    const refusedUntil = await takeUnlockTry(page.id, visitor);
    if (refusedUntil) return { error: tooManyTriesMessage(refusedUntil) };
  }
  if (!page || !keypassMatches(page.keypass, keypass)) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    return { error: "That keypass does not match this page." };
  }
  await forgiveUnlockTries(page.id, visitor);

  const jar = await cookies();
  jar.set(PAGE_ACCESS_COOKIE, signPageAccess(page.id, page.keypass), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: `/p/${page.id}`,
    maxAge: 60 * 60 * 12,
  });

  redirect(`/p/${page.id}/view`);
}
