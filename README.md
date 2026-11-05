# Unmeta

**Your images. Nothing extra.**

Unmeta inspects and removes supported image metadata from JPEG, PNG, and WebP files. Images are processed locally in the browser, with options for format conversion, quality, resizing, and batch downloads.

The Documents section also inspects and removes supported properties from Word `.docx` files and PDFs.

The application exports as a static website. It requires no backend, database, or accounts.

## Getting started

Requires Node.js 22.12 or newer. Node.js 24 is recommended.

```sh
npm ci
npm run dev
```

Open http://localhost:3000.

## Stack

- Next.js App Router, React, and TypeScript
- Tailwind CSS, Radix UI, Lucide, and Motion
- exifr for supported EXIF, GPS, XMP, and IPTC extraction
- pdf-lib for PDF rewriting and xmldom for Word package XML
- Canvas, ImageBitmap, and OffscreenCanvas for image processing
- Web Workers for background encoding
- JSZip for batch downloads
- Vitest and Playwright for testing

Geist and Geist Mono are bundled locally. Their licenses are included in `public/licenses/`.

## Project structure

```text
src/
  app/             Pages, layouts, styles, and SEO metadata
  components/      Upload, workspace, inspector, and shared UI
  config/          Site configuration
  hooks/           Workspace state and batch processing
  lib/image/       Image validation, inspection, encoding, and downloads
  lib/documents/   Word/PDF validation, property removal, and output verification
  types/           Image and metadata types
  workers/         Background image encoding
scripts/           Static preview server and security header generation
public/            Static assets and hosting header template
tests/             Unit tests and browser integration tests
```

## Image processing

1. Validate the file size, signature bytes, and container dimensions.
2. Inspect supported metadata with exifr and format-specific container parsers.
3. Decode the image, applying EXIF orientation through the browser decoder.
4. Draw the pixels onto a new canvas, preserving the aspect ratio and applying the selected output settings.
5. Encode a new image without copying the original metadata.
6. Inspect the output and compare detected field keys before making it available for download.

Encoding uses a Web Worker and OffscreenCanvas where supported, with a main-thread canvas fallback. Batch processing runs one image at a time to limit peak memory use. Cancelling a batch lets the current image finish and leaves pending images ready to retry.

PNG and WebP outputs preserve transparency. JPEG output uses the selected background color. Resizing never upscales an image. ZIP archives contain processed files only, with duplicate filenames renamed automatically.

Selected files and results remain in browser memory for the session. Removing files or clearing the workspace releases retained references and preview URLs. Images are not uploaded or saved to browser storage.

## Metadata support

| Format | Inspection coverage                                                                                                            |
| ------ | ------------------------------------------------------------------------------------------------------------------------------ |
| JPEG   | Supported EXIF/GPS fields, XMP, IPTC, ICC profile indicators, comments, and limited JUMBF/C2PA indicators                      |
| PNG    | Supported EXIF fields, text and international text, compressed text indicators, ICC profiles, and `caBX` credential indicators |
| WebP   | EXIF, XMP, ICC, and C2PA container indicators, plus raw XMP packet text                                                        |

Compressed PNG text contents and detailed WebP metadata fields are not inspected. C2PA indicators identify possible credential containers; they do not validate signatures or provenance. Unknown vendor structures and pixel-based watermarks are outside the inspector's coverage.

Field counts include readable fields and container indicators, which can overlap. A removed field count means a previously detected key is absent from the output. Browser encoders may introduce technical metadata of their own.

## Limits and compatibility

Limits are configured in `src/lib/image/formats.ts`:

| Limit                       | Value                  |
| --------------------------- | ---------------------- |
| Original file size          | 30 MB per image        |
| Pixel count                 | 32 megapixels          |
| Maximum dimension           | 16,384 pixels per side |
| Images per session          | 30                     |
| Combined original file size | 150 MB                 |
| Retained output size        | 200 MB                 |

Only still JPEG, PNG, and WebP images are supported. Animated PNG/WebP, HEIC, GIF, SVG, AVIF, and RAW files are unsupported.

JPEG and WebP re-encoding can reduce quality. PNG preserves canvas pixel values, but browser decoding and color management can change the original colors or profiles. Encoder support and memory limits vary by browser and device; smaller batches or output dimensions help on devices with limited memory.

Output settings apply to images that have not yet been processed. To change a completed image's settings, remove it and add it again.

## Document processing

The Documents workspace supports Word `.docx` files and PDFs. Files are inspected, cleaned, and verified locally, with individual downloads, batch ZIP downloads, and cancellation of pending work. Documents keep their original format.

| Format       | Metadata removed                                                                                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Word `.docx` | Core properties (author, title, dates, and editor), extended application properties, custom properties, document thumbnails, ZIP comments, and source archive timestamps |
| PDF          | Document information dictionary, XMP metadata streams attached to the document or its objects, and file identifiers                                                      |

Word processing removes property parts and their package references, then rebuilds the archive with neutral timestamps. Body XML, formatting, media, and review content are retained. PDF processing rewrites the file and discards unreachable objects, including old property dictionaries, metadata streams, and incremental-history objects. The output is inspected again before download.

Document processing uses a separate Web Worker, with a main-thread fallback when workers are unavailable. The document libraries load on demand. No document preview is embedded in the page.

Documents are limited to 20 MB each. Word archives are limited to 4,096 entries, 100 MB of expanded content, 25 MB per part, 8 MB per XML part, and 2 MB per property part. Both declared sizes and actual decompression are bounded. PDFs are limited to 500 pages and 100,000 parsed objects. The workspace supports up to 30 documents, 150 MB of originals, and 200 MB of retained results.

Legacy `.doc`, macro-enabled Word files, signed documents, encrypted files, and ZIP64 Word archives are unsupported. Save an unsigned, unencrypted `.docx` or PDF copy before using the tool.

Document cleaning removes supported properties, not document content. Comments, tracked changes, revision authors, annotations, form values, custom XML, hidden text, hyperlinks, and embedded files may retain information. Individual PDF XMP fields are not parsed; the detected streams are removed as a whole. Rewriting may change PDF/A conformance or linearization. Editors may add metadata again when saving a cleaned document.

## Testing

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Browser tests run against the static export, including its production security headers, using a local server on port 3100. Build the application before running them. To use an installed Chrome browser, set `PLAYWRIGHT_CHANNEL=chrome`.

The test suite covers file validation, metadata parsing and comparison, output sizing, filenames, worker processing, canvas fallback, EXIF orientation, transparency, downloads, ZIP archives, cancellation, clipboard and drag-and-drop input, workspace reset, responsive navigation, and local-only image processing. Image and document fixtures are generated in the tests. Document tests verify property removal, package integrity, unchanged Word body content, PDF page streams and form values, rejection of unsafe inputs, downloads, cancellation, and browser-local processing.

Format the source with:

```sh
npm run format
```

## Install and use offline

Unmeta is an installable progressive web app. Open the site over HTTPS and use **Install app** in the footer or your browser’s install menu. On iPhone and iPad, use **Share → Add to Home Screen**.

The footer shows **Available offline** after the first successful offline setup. App pages, fonts, icons, and all image/document processing libraries are cached, including tools that have not been opened yet. Images, documents, metadata, and generated results stay in memory and are never cached. Browser storage limits or clearing site data can remove the offline files; reopen the site online to prepare them again.

Updates download in the background and wait for all Unmeta windows to close before activating. Finish processing and download your results before closing. The app does not force a reload or interrupt a workspace.

`src/app/manifest.ts` defines the app manifest. The postbuild step generates `out/sw.js` from `scripts/service-worker.js` and a versioned list of exported static files. Cache versions include resource hashes, the worker template, and the hosting headers. Installation verifies each resource’s integrity. Service workers are registered only in production builds; use the exported site on HTTPS or localhost to test offline behavior.

## Configuration

Copy `.env.example` to `.env.local` to configure optional values. Public environment variables are read at build time.

| Variable                    | Purpose                                                        |
| --------------------------- | -------------------------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL`      | Production HTTPS origin for canonical URLs and sitemap entries |
| `NEXT_PUBLIC_GITHUB_URL`    | Repository link in the navigation; hidden when unset           |
| `NEXT_PUBLIC_CONTACT_EMAIL` | Contact link on the privacy and terms pages; hidden when unset |

Without `NEXT_PUBLIC_SITE_URL`, canonical URLs and sitemap entries are omitted.

## Deployment

```sh
npm run build
```

Deploy the generated `out/` directory to a static hosting provider. No Node.js server is needed in production.

For Cloudflare Pages, configure:

- **Build command:** `npm run build`
- **Output directory:** `out`
- **Node.js version:** 24
- **Environment variables:** the applicable values from the configuration table

Trailing-slash routes export as standalone directories, including `privacy/index.html` and `terms/index.html`.

### Security headers

`public/_headers` supplies the hosting header template. After each build, `scripts/security-headers.mjs` hashes the exported inline scripts and generates `out/_headers` for Cloudflare Pages and Netlify-compatible hosts. Other hosts can configure equivalent response headers.

The production Content Security Policy restricts connections and assets to the site and required local resources. Inline scripts use hashes; inline styles remain enabled for animation styles. Rebuild after changing exported HTML so the hashes stay in sync. Development uses Next.js's development server rather than the production header policy.

## License

Unmeta is licensed under the [ISC License](LICENSE).

Third-party packages retain their respective licenses. See [Third-party notices](THIRD_PARTY_NOTICES.md) for dependency attributions and license texts. Geist and Geist Mono are licensed under the SIL Open Font License 1.1. License files are also included in the static export under `/licenses/`.

The generated headers also disable HTTP caching for `sw.js` and revalidate the manifest so browsers can discover app updates.
