# Pixlane user guide

Pixlane runs entirely in your browser. Open the studio, add images, pick a
job, download. Nothing is uploaded — you can verify this by loading the page
once, turning on airplane mode, and continuing to work.

## Adding images

- **Drag and drop** files anywhere on the studio.
- **Tap/click the drop zone** to browse.
- **Paste** an image from the clipboard (Ctrl/Cmd+V).

Each image joins the queue with its real format (sniffed from the file, not
the extension), dimensions and size. Select a queue card to preview it; the
stats bar always shows batch totals and space saved.

## The tabs

### Compress

The everyday job. Choose an output format (JPEG, PNG, WebP, AVIF where your
browser supports encoding it), a quality, and optional maximum dimensions.
Every queued image is processed with the same settings; download one file or
the whole batch as a ZIP.

Rule of thumb: photographs like JPEG/WebP at quality 75–85; screenshots and
line art like PNG or lossless WebP; AVIF is smallest where available.

### Target KB

Inside Compress, set a maximum size per image (for example 100 KB for an
admission form photo). Pixlane searches quality for each image until the
output fits under your limit, shrinking dimensions only if quality alone
cannot get there. The final size is shown per image before you download —
no guessing, no re-uploading to a form to test.

### Resize & crop

Set exact dimensions or a bounding box (fit-within, never upscaled unless
you ask), crop to an aspect ratio (1:1, 4:5, 16:9, 9:16, free), rotate and
flip. Adjustments — brightness, contrast, saturation, grayscale, sepia —
apply to the selected image or the whole batch. The histogram helps you see
whether you are crushing shadows or blowing highlights.

### Social pack

Pick one image and get every size in one ZIP: Instagram square (1080×1080),
portrait (1080×1350) and story (1080×1920), Facebook post (1200×630), X post
(1600×900), YouTube thumbnail (1280×720), LinkedIn post (1200×627) and Open
Graph (1200×630). Images are fill-cropped to each ratio; check the preview
for faces near the edges before downloading.

### Icon pack

Drop a square logo and generate the full set: 16, 32, 48, 64, 96, 128, 180
(Apple touch), 192, 256, 512 and 1024 px PNGs in one ZIP, ready for favicons,
PWA manifests and app stores. Start from the largest source you have;
upscaling a small icon will look soft and Pixlane will not pretend otherwise.

### Watermark & frame

Add a text watermark (content, position, size, opacity) and/or a frame
(border width and color, rounded corners) to one image or the batch. Useful
for shop product photos and creator previews.

### Palette

Extract the dominant colors from any image. Copy them as:

- CSS variables (`--color-1: #...;`)
- A Tailwind config color block
- A plain hex list

Click any swatch to copy its hex value.

### Privacy (EXIF + GPS)

For JPEG/TIFF photos, Pixlane reads the embedded EXIF locally and shows
camera make/model, capture time, orientation and — most importantly — whether
GPS coordinates are present. A clear warning appears on any image carrying
location data.

Outputs are re-encoded in the browser, which drops EXIF and GPS by
construction. The report exists so you know what the *original* reveals
before you share it anywhere.

### SVG optimizer

Drop an `.svg` file (or use `pixlane svg file.svg -o out.svg` in the
terminal) to minify markup: comments, editor metadata and redundant
whitespace are removed and exact bytes saved are reported. Rendering is
unchanged; always eyeball the preview for exotic SVGs that rely on scripts —
Pixlane does not execute SVG scripts.

### Contact sheet

Tile the whole queue into one labelled image — handy for reviewing a batch,
printing proofs, or sending a single overview instead of twenty files.

## Recipes

Recipes are saved workflows: a named bundle of settings you can apply in one
click and edit afterwards. Built-in examples:

- **Admission photo** — JPEG, target 100 KB, max 600×600, metadata stripped.
- **Shop product** — WebP, max width 1200 px, quality 82, watermark on.
- **Social blast** — social pack from the selected image, PNG + JPEG.
- **Web fast** — WebP, max width 1920 px, target 400 KB.

Save your own from any tab's current settings; recipes live in your browser
(local storage), never on a server.

## Before/after compare

Drag the split slider on the preview to compare original and output at full
resolution, with both sizes labelled. If an output is larger than its
original (it happens with already-optimized files), the queue card flags it
instead of hiding it.

## Filenames and ZIP

Output names keep the original stem with size/format suffixes where useful,
and duplicates are de-duplicated (`photo.webp`, `photo-2.webp`, …) so a ZIP
never silently overwrites a file.

## Offline use

After the first visit, install Pixlane from your browser's "Add to Home
screen" / "Install app" prompt. It then opens and works fully offline —
same studio, same privacy, no network required.

## Limits worth knowing

- AVIF encoding depends on your browser; Pixlane falls back and tells you.
- HEIC photos decode only in some browsers (Safari). Convert elsewhere first
  if your browser cannot open them.
- Animated GIFs re-encode as their first frame.
- Very large batches are bounded by your device's memory; watch the
  per-image state in the queue on low-end phones.
