# One at /one

Static HTML, CSS and JavaScript. The main site serves clean URLs without a trailing slash.
Use the site root for local previews and map /one to one/index.html and /one/privacy to one/privacy.html.

- index.html, assets/css/landing.css and assets/js/landing.js are the product landing page.
  English is the static fallback. Russian strings live in data-ru. The language switch
  shares the sverkaus-one-lang preference with help and privacy.
- The inline SVG illustrates scheduling. It contains no simulated measurements or app UI.
  The icons in assets/img come from the app.
- help.html and privacy.html keep their own styles, script and release configuration.
  Keep release links disabled until a signed artifact is verified. The landing page links
  directly to source and documentation and has no binary download switch.

Check both languages, keyboard navigation, no-script rendering, mobile and desktop layouts
and the GitHub links before release. Keep the legacy redirects in the root Vercel config.
