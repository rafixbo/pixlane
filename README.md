<p align="center">
  <img src="docs/assets/banner.png" alt="Pixlane — batch image studio. Private by design." width="100%">
</p>

<p align="center">
  <a href="https://github.com/rafixbo/pixlane/actions/workflows/ci.yml"><img src="https://github.com/rafixbo/pixlane/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://rafixbo.github.io/pixlane/"><img src="https://img.shields.io/badge/demo-GitHub%20Pages-14B8A6" alt="Live demo"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-FF5C39" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-0B1020" alt="Node 20 or newer">
  <img src="https://img.shields.io/badge/dependencies-zero-14B8A6" alt="Zero dependencies">
</p>

# Pixlane

**Compress, convert and resize a whole batch of images — entirely in your browser. Nothing is uploaded, ever.**

**Live demo:** https://rafixbo.github.io/pixlane/

**Android app:** download the APK from the [latest release](https://github.com/rafixbo/pixlane/releases/latest) — budget phones want `pixlane-*-armeabi-v7a.apk`. It is the same studio, fully offline, saving exports to your Downloads folder. Android 5.0 or newer.

## Why Pixlane exists

**The problem.** Everyday image chores — shrinking a photo under a form's KB limit, making a thumbnail in five social sizes, stripping GPS data before sharing, generating an app icon set — usually mean uploading personal photos to a stranger's server, hitting a free-tier cap (one popular service stops at 20 images or 5 MB each per session), or installing a heavy desktop suite for a two-minute job. The best local tools are either one-image-at-a-time or command-line libraries aimed at developers.

**The user.** Students who must fit a photo under an admission form's size limit, creators who need the same image in every social size, shop owners preparing product photos, and developers who need icon packs and color palettes. If you have ever typed "compress image to 100 KB" into a search engine, Pixlane is for you.

**Why now.** Browser canvas codecs (JPEG, PNG, WebP, and increasingly AVIF) plus installable PWAs have quietly become good enough to do real batch work locally, on a phone, with no account and no server. Pixlane puts that power in one offline studio instead of ten single-purpose upload sites.

## Features

| | |
|---|---|
| **Batch compress & convert** | Drop dozens of images, pick JPEG / PNG / WebP / AVIF and a quality, download one ZIP. |
| **Target-KB mode** | "Make each photo at most 100 KB" — Pixlane searches quality per image until it fits, the form-filling superpower. |
| **Social pack** | One image in, every size out: Instagram square/portrait/story, Facebook, X, YouTube thumbnail, LinkedIn, Open Graph. |
| **Icon pack** | Generate a full square icon set (16 px favicon to 1024 px store icon) from one source image. |
| **Crop, rotate, adjust** | Aspect-ratio crop, rotate/flip, brightness, contrast, saturation, grayscale and more, applied to one image or the whole batch. |
| **Watermark & frame** | Text watermark with position/opacity, plus clean borders and rounded corners. |
| **EXIF + GPS privacy report** | See camera, time and location metadata before you share; strip it all in one click, with a clear GPS warning. |
| **Palette + CSS/Tailwind export** | Extract dominant colors from any image and copy them as CSS variables, Tailwind config or plain hex. |
| **Histogram** | Per-channel histogram so adjustments are informed, not guessed. |
| **Before/after compare** | Draggable split slider with live size and savings per image. |
| **Recipes** | One-click saved workflows ("Admission photo 100 KB", "Shop product 1200 px WebP", …) you can reuse and edit. |
| **SVG optimizer** | Minify SVG markup and see exact bytes saved. |
| **Contact sheet** | Tile a batch into one labelled sheet for quick review or printing. |
| **ZIP download** | Everything out as a single archive, sensible filenames, duplicates de-duplicated. |
| **Offline PWA** | Install it, then use it with no network at all. Your images still never leave the device. |
| **CLI** | `inspect`, `presets`, `plan`, `svg`, `serve` from the terminal, sharing the studio's core modules. |
| **Docker** | One command to self-host the studio for a classroom, office or home server. |

## Screenshots

Interface renders of the studio layout (dark and light), plus the before/after split view:

<p align="center">
  <img src="docs/screenshots/studio-dark.png" alt="Pixlane studio, dark theme (interface render)" width="100%">
</p>
<p align="center">
  <img src="docs/screenshots/studio-light.png" alt="Pixlane studio, light theme (interface render)" width="49%">
  <img src="docs/screenshots/before-after.png" alt="Before/after split comparison (interface render)" width="49%">
</p>

## Quick start

### Option 1 — just open it

**https://rafixbo.github.io/pixlane/** — no install, no account. Add it to your home screen to use it offline.

### Option 2 — run it locally

```bash
git clone https://github.com/rafixbo/pixlane.git
cd pixlane
npm start
# Pixlane studio: http://0.0.0.0:4173
```

Node 20 or newer. There is nothing to install: Pixlane has **zero dependencies**, so `npm install` is a no-op and the server is a single file.

### Option 3 — Android APK

Grab `pixlane-<version>-armeabi-v7a.apk` (most budget phones), `-arm64-v8a.apk` (newer phones), or `-universal.apk` from the [releases page](https://github.com/rafixbo/pixlane/releases/latest) and install it. Minimum Android 5.0 (API 21). The APK bundles the studio, works with no network, picks photos with the system picker, and saves exports to Downloads. It is debug-signed for direct installation, not a Play Store build. Source: [`android/`](android/).

### Option 4 — Docker

```bash
docker run --rm -p 4173:4173 ghcr.io/rafixbo/pixlane:latest
# open http://localhost:4173
```

## Usage walkthrough

1. **Add images.** Drag files onto the studio, tap the drop zone, or paste from the clipboard. Each image joins the queue with its format, dimensions and size.
2. **Check privacy first (optional but wise).** Open the Privacy tab: if a photo carries GPS coordinates you will see a warning before anything is shared. Stripping metadata is on by default for outputs.
3. **Pick a job.** Compress/convert the batch, set a target KB per image, build a social pack or icon pack from one image, extract a palette, or run a saved recipe.
4. **Adjust.** Quality, max dimensions, crop ratio, rotation, color tweaks, watermark and frame — with a live before/after split and per-image savings.
5. **Download.** One file, or the whole batch as a ZIP with clean, de-duplicated filenames.

A typical student flow: drop a 4 MB phone photo, choose the "Admission photo" recipe (max 100 KB, JPEG, metadata stripped), download, upload to the form. Thirty seconds, and the original never touched a server.

## CLI reference

The CLI shares the studio's core modules (`public/js/core/`), so its answers match what the studio will do.

```bash
node bin/pixlane.js --help
node bin/pixlane.js inspect photo.jpg poster.png   # format, dimensions, size, EXIF + GPS warning
node bin/pixlane.js presets                        # social presets and icon sizes
node bin/pixlane.js plan photo.jpg --preset open-graph
node bin/pixlane.js plan photo.jpg --max 1200x630  # planned output size + suggested filename
node bin/pixlane.js svg logo.svg -o logo.min.svg   # optimize SVG, report bytes saved
node bin/pixlane.js serve --port 4173              # serve the browser studio
node bin/pixlane.js --version
```

Honest limit: raster re-encoding happens in the browser studio, where the canvas codecs live. The CLI inspects, plans and optimizes SVG; it does not re-encode JPEG/PNG/WebP/AVIF itself.

## Configuration

The server is configured by environment variables only:

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `4173` | Port the studio server listens on. |
| `HOST` | `0.0.0.0` | Interface to bind. Set `127.0.0.1` to keep it local-only. |

Example: `PORT=8080 HOST=127.0.0.1 npm start`

## Architecture

Pixlane is deliberately boring under the hood: static files, pure core modules, no build step, no dependencies.

```mermaid
flowchart LR
    subgraph Browser["Browser (all image work happens here)"]
        UI["Studio UI<br/>queue · preview · controls"]
        Core["Core modules<br/>format · exif · svg · presets<br/>geometry · naming · palette"]
        Canvas["Canvas codecs<br/>JPEG · PNG · WebP · AVIF*"]
        SW["Service worker<br/>offline PWA"]
        UI --> Core
        UI --> Canvas
        SW -. caches .-> UI
    end
    Server["server.js<br/>zero-dep static server"] -->|serves public/ once| Browser
    CLI["bin/pixlane.js<br/>inspect · plan · svg"] --> Core
    Docker["Docker image<br/>ghcr.io/rafixbo/pixlane"] --> Server
```

- `public/` — the studio: HTML/CSS/JS, PWA manifest and service worker. Relative asset paths, so it works from GitHub Pages project URLs and any static host.
- `public/js/core/` — pure, testable modules shared by the UI and the CLI.
- `server.js` — zero-dependency Node static server with gzip, cache policy, security headers and `/api/health`.
- `bin/pixlane.js` — the CLI.
- `test/` — Node's built-in test runner, no test framework to install.

Deeper detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · User guide: [docs/GUIDE.md](docs/GUIDE.md) · Research: [docs/RESEARCH.md](docs/RESEARCH.md)

## Privacy

- **No uploads.** Images are decoded and re-encoded in your browser tab. The server only delivers the studio's own files; it never receives image data.
- **No analytics, no tracking, no accounts.** There is nothing to sign up for and nothing phoning home.
- **Metadata is shown, then stripped.** The EXIF/GPS report exists so you can see what a photo reveals; outputs strip metadata by default.
- **Offline by design.** After the first load the PWA works with the network off — a privacy feature you can verify with airplane mode.

## Honest limits

- **Browser canvas codecs decide quality and formats.** Pixlane uses the encoders your browser ships; results vary slightly between browsers.
- **AVIF depends on the browser.** Where canvas AVIF encoding is unavailable, Pixlane falls back and says so instead of failing silently.
- **No HEIC decode in most browsers.** iPhone HEIC photos generally need converting first (or use Safari, which can decode them).
- **Animated GIFs keep their first frame** when re-encoded through canvas. Pixlane warns rather than pretending otherwise.
- **Very large batches are bounded by device memory**, especially on low-end phones. The queue shows per-image state so a failure is visible, not silent.

## FAQ

**Is my photo really not uploaded?**
Correct. Open your browser's network tab while compressing: the only requests are the studio's own files. Or load the page, switch on airplane mode, and keep working.

**Why is my output bigger than the original?**
Re-encoding an already-optimized image (or converting a photo to PNG) can grow it. Pixlane shows the per-image delta before download and flags growth instead of hiding it.

**Can it hit an exact KB limit for a form?**
Yes — target-KB mode searches quality (and, if needed, dimensions) until each image fits under your limit, then reports the final size per image.

**Does it work on my phone?**
Yes. The studio is mobile-first and installable as a PWA; batch sizes are limited by device memory, not by an account tier.

**Why zero dependencies?**
So the whole thing can be audited in an afternoon, runs anywhere Node 20+ runs, and will still work in ten years. The trade-off is honest: codecs are the browser's, not bundled WASM.

## Roadmap

- [ ] Batch rename templates with EXIF-date tokens
- [ ] Side-by-side quality ladder (same image at 5 quality levels)
- [ ] PDF contact sheet export
- [ ] Optional WASM codecs for browsers without AVIF encode
- [ ] Recipe sharing via URL (settings only, never images)

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first — the short version: keep it zero-dependency, keep English in code and docs, add tests for core-module changes, and never add anything that uploads user images.

## License

[MIT](LICENSE) © 2026 Rafi. Use it, fork it, ship it in your classroom.
