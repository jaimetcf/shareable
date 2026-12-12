export type PageSummary = {
  id: string;
  fileName: string;
  keypass: string;
  /** When the page was hosted, as an ISO 8601 timestamp in UTC (for sorting). */
  createdAt: string;
  /** The same moment for people to read, such as "Mar 2, 2026, 2:05 PM UTC". */
  createdLabel: string;
};

// Safe on both the client and the server, so the upload form and the server
// action agree on which files can be hosted.

export function isHtmlFileName(name: string) {
  const lower = name.toLowerCase();
  return lower.endsWith(".html") || lower.endsWith(".htm");
}

export function isMarkdownFileName(name: string) {
  return name.toLowerCase().endsWith(".md");
}

export function isHostableFileName(name: string) {
  return isHtmlFileName(name) || isMarkdownFileName(name);
}
