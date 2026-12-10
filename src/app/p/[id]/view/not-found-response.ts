// Route Handlers can't render not-found.tsx: calling notFound() in one sends an
// empty 404, which visitors see as a blank page. This is a self-contained copy
// of that screen. Keep its text and colours in line with src/app/not-found.tsx
// and the dark theme in src/app/globals.css.
const NOT_FOUND_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found · Shareable</title>
<style>
  :root { color-scheme: dark; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center;
    background: oklch(0.17 0.016 255); color: oklch(0.96 0.01 90);
    font: 14px/1.43 system-ui, sans-serif; text-align: center;
  }
  main { max-width: 28rem; padding: 0 1rem; }
  h1 { margin: 0.5rem 0 0; font-size: 1.5rem; line-height: 2rem; font-weight: 500; letter-spacing: -0.025em; }
  p { margin: 0; color: oklch(0.74 0.02 255); }
  h1 + p { margin-top: 0.5rem; }
  a {
    display: inline-flex; align-items: center; height: 2rem; margin-top: 1.5rem;
    padding: 0 0.75rem; border-radius: 0.625rem; font-weight: 500; text-decoration: none;
    background: oklch(0.84 0.12 85); color: oklch(0.24 0.03 70);
  }
</style>
</head>
<body>
<main>
<p>404</p>
<h1>Page not found</h1>
<p>That share link does not match a hosted page.</p>
<a href="/">Back home</a>
</main>
</body>
</html>
`;

export function notFoundResponse() {
  return new Response(NOT_FOUND_HTML, {
    status: 404,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'",
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
