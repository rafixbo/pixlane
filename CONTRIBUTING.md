# Contributing to Pixlane

Thanks for helping make image chores private and painless. Pixlane is small
on purpose; these rules keep it that way.

## Ground rules

1. **Zero dependencies.** No npm packages, no CDN scripts, no build step.
   If a feature seems to need a library, open an issue first and let's find
   the platform-native way (canvas, Web APIs, Node built-ins).
2. **Nothing uploads.** Any change that sends user images — or any user data —
   over the network will be declined. Analytics and tracking too.
3. **English only** in code, comments, UI strings, docs and commit messages.
4. **Honest limits.** If a browser cannot do something (AVIF encode, HEIC
   decode), the UI must say so plainly instead of failing silently.
5. **Core logic stays pure.** Format sniffing, EXIF parsing, SVG optimizing,
   presets, geometry and naming live in `public/js/core/` as pure functions
   shared by the UI, CLI and tests. DOM code stays in the UI layer.

## Development setup

```bash
git clone https://github.com/rafixbo/pixlane.git
cd pixlane
npm start        # studio at http://0.0.0.0:4173
npm test         # Node built-in test runner
npm run lint     # syntax check + secret scan
node bin/pixlane.js --help
```

Node 20 or newer. There is nothing to install.

Brand assets are generated, not hand-edited:

```bash
python3 scripts/make-assets.py   # requires Pillow
```

## Pull requests

- One logical change per PR, with a clear description of the user-visible
  effect.
- Add or update tests in `test/` for any core-module behaviour change.
- Run `npm run lint` and `npm test` before pushing; CI runs both on Node
  20/22/24 plus a Docker smoke test.
- UI changes: check dark and light themes, a narrow phone viewport, keyboard
  focus visibility, and 44 px minimum touch targets. Screenshots in the PR
  description help a lot.
- Keep asset references relative (`css/app.css`, not `/css/app.css`) so the
  GitHub Pages project site keeps working.

## Reporting bugs

Include your browser and version, the image format involved (not the image
itself, unless it is safe to share), what you expected, and what happened.
For privacy or security concerns, see [SECURITY.md](SECURITY.md).

## Code style

- ES modules, `const` by default, small functions, descriptive names.
- No emoji as UI icons; use inline SVG with `currentColor`.
- Comments explain *why*, not *what*. Delete commented-out code.
