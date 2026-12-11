import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { PAGE_ACCESS_COOKIE, verifyPageAccess } from "@/lib/access";
import { renderMarkdownPage } from "@/lib/markdown";
import { getPageForAccess, isMarkdownFileName, isPageId } from "@/lib/pages";

import { notFoundResponse } from "./not-found-response";

const HTML_SANDBOX =
  "sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads";

// Markdown is a document format, so any script in it is unexpected. Leaving out
// allow-scripts makes the browser block them, including inline event handlers.
const MARKDOWN_SANDBOX =
  "sandbox allow-popups allow-popups-to-escape-sandbox allow-downloads";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isPageId(id)) return notFoundResponse();

  const page = await getPageForAccess(id);
  if (!page) return notFoundResponse();

  const jar = await cookies();
  if (!verifyPageAccess(id, jar.get(PAGE_ACCESS_COOKIE)?.value, page.keypass)) {
    return NextResponse.redirect(new URL(`/p/${id}`, request.url));
  }

  const isMarkdown = isMarkdownFileName(page.fileName);
  const body = isMarkdown ? renderMarkdownPage(page.html, page.fileName) : page.html;

  return new Response(body, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": "inline",
      "Content-Security-Policy": isMarkdown ? MARKDOWN_SANDBOX : HTML_SANDBOX,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
