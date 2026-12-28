# Pixlane architecture

Pixlane is a static web studio plus a zero-dependency Node server and CLI.
There is no build step and there are no runtime dependencies anywhere.

## Module map

```
public/
  index.html            Studio shell (semantic HTML, PWA meta)
  manifest.webmanifest  Installable PWA manifest
  sw.js                 Service worker: offline cache of the studio itself
  css/                  Design system: ink/coral/teal, dark + light themes
  js/
    app.js              UI wiring: queue, preview, controls, downloads
    core/
      format.js         sniffFormat(bytes), formatBytes, savingsPercent
      exif.js           parseExif(bytes): camera/time/GPS metadata
      svg.js            optimizeSvg(text), svgDimensions(text)
      presets.js        SOCIAL_PRESETS, ICON_SIZES, RECIPES
      geometry.js       fitWithin, fillCrop, aspectLabel
      naming.js         renderFilename, dedupeNames
server.js               Zero-dependency static server for public/
bin/pixlane.js          CLI: inspect, presets, plan, svg, serve
scripts/
  lint.js               node --check on all JS + secret scan
  make-assets.py        PIL brand assets and interface renders
test/                   Node built-in test runner suites for core modules
```

The core modules are pure functions over bytes/strings/numbers. They run
unchanged in the browser, in Node tests, and in the CLI — that sharing is the
reason the CLI's `plan` output matches the studio's behaviour.

## Processing pipeline

1. **Intake.** Files arrive via drag-and-drop, file picker, or clipboard
   paste. Each file is sniffed by magic bytes (`format.js`), never trusted by
   extension, and queued with format, dimensions and size.
2. **Privacy scan.** JPEG/TIFF files are parsed by `exif.js`. If GPS tags are
   present the queue card and Privacy tab warn before anything else happens.
3. **Plan.** The chosen job (compress, target-KB, social pack, icon pack,
   recipe) plus controls produce a per-image plan: output format, dimensions
   (`geometry.js` fit-within / fill-crop), quality, filename (`naming.js`).
4. **Encode.** The image is decoded once, drawn to canvas with any
   crop/rotate/adjust/watermark/frame operations, and encoded with the
   browser's canvas codecs. Target-KB mode binary-searches quality (then
   dimensions if needed) until the output fits, keeping the best candidate.
5. **Review.** Before/after split slider, per-image size and savings,
   histogram and palette update from the actual output bytes.
6. **Export.** Single download, batch ZIP, social/icon pack ZIP, contact
   sheet, or palette as CSS variables / Tailwind config / hex list.

## Data flow and the privacy boundary

```
User files ──> browser tab memory ──> canvas ──> download / ZIP
                    │
                    └── never crosses the network

Server ──> serves public/ files once ──> browser (then service worker cache)
CLI ──> reads local files the user names ──> prints report / writes SVG
```

- The server only ever serves the studio's own static files. It has no upload
  endpoint, no request body handling for images, and no storage.
- The studio makes no analytics or tracking requests. After first load, the
  service worker serves everything from cache; the full workflow runs
  offline.
- Metadata handling: EXIF is parsed locally for the privacy report; outputs
  are re-encoded through canvas, which drops EXIF/GPS by construction, and
  the UI says so plainly.
- The CLI reads only files named on the command line and writes only the SVG
  output path the user gives.

## PWA and service worker

- `manifest.webmanifest` with 192 px and 512 px icons makes the studio
  installable; theme color matches the ink palette.
- `sw.js` precaches the studio shell (HTML, CSS, JS, icons) and serves it
  cache-first, with a network fallback for updates. HTML and the service
  worker itself are served `no-cache` by `server.js` so updates land
  promptly; fingerprinted-style static assets get long cache lifetimes.
- All asset references are relative, so the same `public/` works at a domain
  root, under a GitHub Pages project path (`/<repo>/`), or from `file://`
  in a pinch.

## Server (`server.js`)

- Node ESM, `node:http` only. `PORT` (default 4173) and `HOST` (default
  `0.0.0.0`) from the environment.
- Correct MIME types, gzip for text assets over 512 bytes, ETag/304 support.
- Cache policy: `no-cache` for HTML, service worker and manifest; one-year
  immutable for CSS/JS/images/fonts; one hour otherwise.
- Security headers: CSP (`default-src 'self'`, images `self blob: data:`,
  no objects, no framing), `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer`, restrictive `Permissions-Policy`.
- Path traversal guard: resolved paths must stay inside `public/`.
- `GET /api/health` returns `{ "ok": true, "name": "pixlane", "version": "1.0.0" }`
  for Docker healthchecks and uptime probes.
- SPA fallback: extensionless routes serve `index.html`; missing files 404.
- Graceful `SIGTERM`/`SIGINT` shutdown. `createServer()` is exported for
  tests; the file also runs directly (`npm start`).

## CLI (`bin/pixlane.js`)

Commands: `inspect`, `presets`, `plan`, `svg`, `serve`, `--help`,
`--version`. It imports the shared core modules from `public/js/core/`
(lazily, with defensive fallbacks so `--help` works in any checkout state)
and adds small header parsers for PNG/JPEG/GIF/WebP/BMP dimensions.

Honest limit, stated in `--help`: raster re-encoding happens in the browser
studio where the canvas codecs live. The CLI inspects, plans output sizes and
filenames, and optimizes SVG.

## Testing

- `npm test` runs Node's built-in test runner over `test/`: core-module unit
  tests (format sniffing, EXIF parsing, SVG optimization, presets, geometry,
  naming) plus server behaviour (health, headers, traversal, SPA fallback).
- `npm run lint` runs `scripts/lint.js`: `node --check` on every JavaScript
  file under `public/js`, `bin`, `scripts`, `test` and `server.js`, then a
  secret-pattern scan over repo text files. Zero dependencies, like
  everything else.
- CI runs lint + tests on Node 20/22/24 and a Docker build/boot/health smoke
  test. Pages deploys `public/` on pushes to `main`. Tagging `v*` publishes
  a source tarball with SHA256SUMS, a GHCR image
  (`ghcr.io/rafixbo/pixlane`) and a GitHub release.

## Design system

Ink `#0B1020`, coral `#FF5C39`, teal `#14B8A6`. One palette, one type scale,
8 px spacing grid, dark and light themes from the same tokens, SVG icons
only (no emoji as UI icons), 44 px minimum touch targets, visible focus
states, and contrast at or above 4.5:1 for text. The logo mark is an
aperture whose blades double as lane stripes; brand assets are generated by
`scripts/make-assets.py`.
