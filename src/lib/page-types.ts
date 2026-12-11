export type PageSummary = {
  id: string;
  fileName: string;
  keypass: string;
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
