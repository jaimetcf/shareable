import "server-only";

import GithubSlugger from "github-slugger";
import MarkdownIt from "markdown-it";

// html: true keeps inline HTML such as <details> or <br>, which is common in
// Markdown files. It isn't sanitized here: the view route serves the result in
// a sandbox that blocks all scripts (see src/app/p/[id]/view/route.ts).
const markdown = new MarkdownIt({ html: true, linkify: true });
// Only link explicit URLs: otherwise names like "README.md" become links,
// because .md is also a country domain.
markdown.linkify.set({ fuzzyLink: false });

// Give headings the same ids as GitHub, so "[Setup](#setup)" links work.
markdown.core.ruler.push("heading_ids", (state) => {
  const slugger = new GithubSlugger();
  state.tokens.forEach((token, index) => {
    if (token.type !== "heading_open") return;
    const text = (state.tokens[index + 1].children ?? [])
      .filter((child) => child.type === "text" || child.type === "code_inline")
      .map((child) => child.content)
      .join("");
    token.attrSet("id", slugger.slug(text));
  });
});

// Show "- [ ] todo" and "- [x] done" as checkboxes.
markdown.core.ruler.push("task_lists", (state) => {
  state.tokens.forEach((token, index) => {
    if (token.type !== "inline" || state.tokens[index - 2]?.type !== "list_item_open") return;
    const first = token.children?.[0];
    const match = first?.type === "text" && /^\[([ xX])\]\s/.exec(first.content);
    if (!first || !match) return;

    first.content = first.content.slice(match[0].length);
    const checkbox = new state.Token("html_inline", "", 0);
    checkbox.content = `<input type="checkbox" disabled${match[1] === " " ? "" : " checked"}> `;
    token.children!.unshift(checkbox);
    state.tokens[index - 2].attrJoin("class", "task");
  });
});

const STYLES = `
  :root {
    color-scheme: light dark;
    --text: light-dark(#1f2328, #e6e8eb); --muted: light-dark(#59636e, #9aa4af);
    --background: light-dark(#ffffff, #14181d); --subtle: light-dark(#f3f5f7, #1f252c);
    --border: light-dark(#d1d9e0, #39424c); --link: light-dark(#0969da, #6cb0ff);
  }
  body {
    max-width: 48rem; margin: 0 auto; padding: 2.5rem 1.25rem;
    background: var(--background); color: var(--text);
    font: 16px/1.6 system-ui, sans-serif; overflow-wrap: break-word;
  }
  h1, h2, h3, h4, h5, h6 { margin: 1.75em 0 0.6em; line-height: 1.25; }
  h1, h2 { padding-bottom: 0.3em; border-bottom: 1px solid var(--border); }
  body > :first-child { margin-top: 0; }
  a { color: var(--link); }
  img { max-width: 100%; }
  code, pre { font-family: ui-monospace, Consolas, monospace; font-size: 0.875em; background: var(--subtle); border-radius: 6px; }
  code { padding: 0.15em 0.35em; }
  pre { padding: 1rem; overflow-x: auto; line-height: 1.45; }
  pre code { padding: 0; font-size: 1em; }
  blockquote { margin: 1em 0; padding: 0 1em; color: var(--muted); border-left: 4px solid var(--border); }
  table { display: block; width: max-content; max-width: 100%; overflow-x: auto; border-collapse: collapse; }
  th, td { padding: 0.4em 0.8em; border: 1px solid var(--border); }
  th { background: var(--subtle); }
  hr { border: 0; border-top: 1px solid var(--border); margin: 2em 0; }
  li.task { list-style: none; }
  li.task input { margin: 0 0.35em 0 -1.35em; }
`;

/** Renders Markdown source as a complete, self-contained HTML document. */
export function renderMarkdownPage(source: string, fileName: string) {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${markdown.utils.escapeHtml(fileName)}</title>
<style>${STYLES}</style>
</head>
<body>
${markdown.render(source)}</body>
</html>
`;
}
