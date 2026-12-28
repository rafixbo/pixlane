# Pixlane research

Checked 2026-12-28. Star counts and limits below are as verified on that date;
they will drift, which is fine — the shape of the gap is what matters.

## Logic test (before anything was built)

- **Problem:** Shrinking, converting and resizing images is a daily chore, yet
  the easy tools require uploading personal photos to a server and cap free
  use, while the respected local tools are one-image-at-a-time or developer
  libraries.
- **User:** Students fitting photos under form KB limits, creators needing
  every social size, shop owners preparing product photos, developers needing
  icon packs and palettes.
- **Why now:** Browser canvas codecs (JPEG/PNG/WebP, AVIF arriving) and
  installable PWAs make real local batch work possible on a phone, offline,
  with no account. Privacy expectations have also shifted: "your files never
  leave your device" is now a headline feature, not a footnote.
- **One sentence:** Pixlane is the batch image studio people already search
  for ("compress to 100 KB", "resize for Instagram"), rebuilt so nothing is
  uploaded and nothing is capped.

## Trend signals

- **No-upload tools are a visible demand category.** A Hacker News "Show HN"
  post for **NullUpload** — privacy-first, client-side image tools covering
  compress / convert / resize / EXIF strip / batch ZIP — is a direct demand
  signal: people build and upvote tools whose pitch is "nothing leaves your
  browser". Pixlane takes the same privacy stance and goes wider: batch-first
  workflow, target-KB, social/icon packs, palette export and recipes.
- **Local-first / offline PWAs** keep gaining ground as the default answer to
  "why does this need a server?". An installable studio that works in
  airplane mode matches how students and shop owners actually use phones:
  intermittent data, shared devices, no patience for accounts.
- **The incumbent free web flow is capped and server-based.** TinyPNG's free
  web tier allows **20 images per session, 5 MB each**, uploads files to its
  servers, and sells Web Pro at **$39/year** (sources:
  picify.co/blog/tinypng-alternatives and the mippolab.com blog, checked
  December 2026). Every one of those three facts — cap, size limit, upload —
  is a reason a user goes looking for an alternative.
- **Not directly verified in this run:** Reddit and Product Hunt were not
  directly checked for this document. No claims are made from them here; the
  signals above come from GitHub, Hacker News and the cited comparison blogs.

## Competitor table

| Project | Stars (2026-12-28) | What it is | Gap Pixlane fills |
|---|---|---|---|
| [Squoosh](https://github.com/GoogleChromeLabs/squoosh) (GoogleChromeLabs) | 26,344 | Local-first image compressor with WASM codecs, in the browser | One image at a time; no batch queue, no batch ZIP, no target-KB across a set, no social/icon packs |
| [sharp](https://github.com/lovell/sharp) | 32,967 | High-performance Node.js image library | A library for developers, not an end-user app; needs code and a server/CLI workflow |
| [ImageMagick](https://github.com/ImageMagick/ImageMagick) | 18,169 | The classic CLI image suite | Powerful but CLI-only; steep learning curve, no visual before/after, install required |
| [Jimp](https://github.com/jimp-dev/jimp) | 14,730 | Pure-JavaScript image manipulation library | Developer library; no studio UI, no batch workflow for non-programmers |
| [exif-js](https://github.com/exif-js/exif-js) | 4,972 | EXIF metadata reader (last push 2024-05) | Read-only metadata parsing; no privacy report UX, no stripping workflow, unmaintained recently |
| TinyPNG (web service) | — | Popular upload-based compressor | 20 images/session and 5 MB each free, server upload, Web Pro $39/year |

Reading of the table: the star counts prove sustained, large demand for image
tooling at every layer. The respected local option (Squoosh) is deliberately
single-image. The batch options are libraries, a CLI suite, or a capped
upload service. Nobody in this set combines **batch + target-KB + social/icon
packs + palette export + EXIF/GPS report + reusable recipes** in one offline,
no-upload studio. That combination is Pixlane.

## The gap, precisely

1. **Batch as the default**, not an afterthought: queue, per-image state,
   batch ZIP, contact sheet.
2. **Target-KB per image** — the single most searched image chore in
   form-filling contexts — solved by quality search, reported per file.
3. **Packs, not single sizes:** social pack and icon pack turn one source
   into every required size in one pass.
4. **Privacy as a feature with evidence:** EXIF/GPS report before sharing,
   metadata stripped by default, zero uploads, offline PWA.
5. **Designer/developer extras in the same place:** palette with CSS/Tailwind
   export, histogram, SVG optimizer, recipes.
6. **Zero dependencies, auditable:** one static site, one small Node server,
   one CLI sharing the same core modules. Self-hostable via Docker for a
   classroom or office.

## Target users

- **Students** — admission/exam form photos with strict KB and dimension
  limits; often on phones, often on metered data. Target-KB + offline is the
  whole product for them.
- **Creators** — the same artwork in Instagram, X, YouTube and Open Graph
  sizes, plus a watermark, without five separate uploads.
- **Shop owners** — product photos resized and compressed in batch for
  listings and messaging apps, GPS stripped before sharing.
- **Developers** — icon packs, favicons, palette-to-CSS/Tailwind export, SVG
  optimization, and a CLI for inspecting files in a terminal.

## Risks and honest constraints

- Browser canvas codecs bound output quality and format support; AVIF encode
  is browser-dependent and HEIC decode is missing in most browsers. Pixlane
  states these limits in the README instead of hiding them.
- Squoosh's WASM codecs can beat canvas encoders on pure compression ratio
  for a single image. Pixlane competes on workflow (batch, packs, target-KB,
  privacy report), not on beating libwebp at its own game.
- Memory on low-end phones caps practical batch size; the UI must show
  per-image progress and failure rather than freezing silently.
