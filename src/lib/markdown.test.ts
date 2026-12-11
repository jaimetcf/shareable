import { describe, expect, it } from "vitest";

import { renderMarkdownPage } from "@/lib/markdown";

/** Only the rendered Markdown, without the surrounding document. */
function render(source: string) {
  const page = renderMarkdownPage(source, "notes.md");
  return page.slice(page.indexOf("<body>") + "<body>".length, page.lastIndexOf("</body>")).trim();
}

describe("renderMarkdownPage", () => {
  it("returns a complete HTML document titled with the file name", () => {
    const page = renderMarkdownPage("Hello", "notes.md");
    expect(page).toMatch(/^<!DOCTYPE html>/);
    expect(page).toContain('<meta charset="utf-8">');
    expect(page).toContain("<title>notes.md</title>");
    expect(page).toContain("<p>Hello</p>");
  });

  it("escapes the file name in the title", () => {
    const page = renderMarkdownPage("Hello", "</title><script>x</script>.md");
    expect(page).toContain("<title>&lt;/title&gt;&lt;script&gt;x&lt;/script&gt;.md</title>");
  });

  it("renders tables", () => {
    const html = render("| A | B |\n|---|---|\n| 1 | 2 |");
    expect(html).toContain("<th>A</th>");
    expect(html).toContain("<td>2</td>");
  });

  it("escapes HTML inside code blocks", () => {
    expect(render("```html\n<b>hi</b>\n```")).toBe(
      '<pre><code class="language-html">&lt;b&gt;hi&lt;/b&gt;\n</code></pre>',
    );
  });

  it("keeps inline HTML", () => {
    expect(render("<details><summary>More</summary>Text</details>")).toBe(
      "<details><summary>More</summary>Text</details>",
    );
  });

  it("gives headings GitHub-style ids, numbering repeats", () => {
    const html = render("## Set up `npm`!\n\n## Usage\n\n## Usage");
    expect(html).toContain('<h2 id="set-up-npm">');
    expect(html).toContain('<h2 id="usage">');
    expect(html).toContain('<h2 id="usage-1">');
  });

  it("starts heading numbering afresh for each page", () => {
    render("# Usage");
    expect(render("# Usage")).toBe('<h1 id="usage">Usage</h1>');
  });

  it("renders task lists as disabled checkboxes", () => {
    const html = render("- [ ] todo\n- [x] done\n- plain");
    expect(html).toContain('<li class="task"><input type="checkbox" disabled> todo</li>');
    expect(html).toContain('<li class="task"><input type="checkbox" disabled checked> done</li>');
    expect(html).toContain("<li>plain</li>");
  });

  it("links full URLs but not file names", () => {
    expect(render("See https://example.com and README.md")).toBe(
      '<p>See <a href="https://example.com">https://example.com</a> and README.md</p>',
    );
  });

  it("does not turn javascript: URLs into links", () => {
    expect(render("[click](javascript:alert(1))")).not.toContain("<a");
  });

  it("survives extremely deep nesting", () => {
    // Some Markdown parsers overflow the stack here, which would be a 500 error.
    expect(() => render(">".repeat(100_000))).not.toThrow();
  });
});
