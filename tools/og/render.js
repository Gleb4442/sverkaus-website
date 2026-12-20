// Renders the link-preview image (og:image) from tools/og/og.html.
// Usage: node tools/og/render.js  -> writes /tmp/og-raw.png (2400x1260);
// then downscale to 1200x630 JPEG, e.g. with Pillow (LANCZOS, quality 88).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
  await p.goto('file://' + __dirname + '/og.html');
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  await p.screenshot({ path: '/tmp/og-raw.png' });
  await b.close();
})();
