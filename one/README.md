# One — product site

A self-contained static module, built like `/any/`: links between its own pages and assets are relative, so the
folder works at `sverkaus.com/one/` and as the root of a subdomain. External resources: `index.html` loads Google
Fonts and links to GitHub and the main Sverkaus site; no external scripts or trackers.

- `index.html` — the page. RU by default (EN for non-Russian browsers), switch via `data-en` / `data-en-html`.
- `help.html` — every step after the download (DMG window, Gatekeeper prompt, «Move to Applications», welcome,
  menu bar, troubleshooting, uninstall). `privacy.html` — short privacy summary.
- `assets/css/one.css` — palette mirrors the app (`PulseTheme.swift`), light and dark.
- `assets/js/one.js` — language, release state, install tabs, copy buttons, the menu-bar demo (fictional numbers).
- `assets/img/` — the app icon exported from `AppIcon.icns` of the One repository.

## Release switch

Until the first signed release exists, two switches stay off:

- `index.html`: `const ONE_RELEASED = false;` shows the build-from-source command (`git clone … && ./install.sh`)
  and hides the Homebrew, DMG and `get.sh` options, which would answer 404.
- `help.html`: `"released": false` in `<script id="release-config">` dims the Homebrew and `get.sh` commands (`.js-release-cmd`).
- `help.html` and `privacy.html`: `"repoPublic": true` in the same config shows the GitHub links
  (the repository is public since 2026-12-16). `privacy.html` has no install commands; its `"released"` only keeps both configs in step.

After the first public release:

1. check that `https://github.com/Gleb4442/one/releases/latest/download/One.dmg` answers 200;
2. set `ONE_RELEASED = true` in `index.html`;
3. set `"released": true, "dmgURL": "https://github.com/Gleb4442/one/releases/latest/download/One.dmg"`
   (and optionally `"version"`) in `help.html` and `privacy.html`; `one.js` treats the page as released only when both are set.

The DMG link always points at the latest release, so later releases need no change here.
The Homebrew command works once `github.com/Gleb4442/homebrew-tap` contains `Casks/one.rb`
(written by `scripts/release.py` in the One repository).
