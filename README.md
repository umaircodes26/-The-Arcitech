# The ArciTech

Static HTML, CSS, and JavaScript recreation of the authorized reference site.

## Project structure

| Folder | Contents |
| --- | --- |
| `src/pages/` | HTML for the ten site pages |
| `src/layouts/` | Base HTML document used by every route |
| `src/components/` | Shared header, footer, and site controls |
| `src/css/` | Site styles and reference stylesheets |
| `src/js/` | Browser JavaScript modules and page bootstrap |
| `src/data/` | Page metadata and asset manifests |
| `public/assets/` | Images, videos, fonts, and icons, including cursors |
| `scripts/` | Build, local preview, and verification scripts |
| `dist/` | Generated static site and search index |

## Local development

```sh
npm ci
npm run build
npm run dev
```

The preview uses `http://127.0.0.1:4173/`. Set `PORT` to use a different port. Rebuild after editing the source and refresh the page.

## Deployment

GitHub Pages publishes `dist/` through `.github/workflows/pages.yml`. Set the Pages source to **GitHub Actions**. The workflow reads the Pages base path automatically, builds the site, and deploys on pushes to `main`. For other hosts that serve under a subdirectory, set `ARCITECH_BASE_PATH` during the build.

Run `npm run build` and publish the contents of `dist/` at the site root. Serve each route directory’s `index.html` and allow byte-range requests for the MP4. The map remains a Google Maps embed. The deployed JavaScript, original typefaces, and website artwork are local.

Contact and newsletter delivery require a real endpoint. Set `ARCITECH_FORM_ENDPOINT` before building to connect one. The frontend sends `POST` JSON in the form `{ form, fields }`, where `form` is `contact` or `newsletter`. The endpoint must validate the data and handle delivery. For a different origin, it must allow the deployment origin through CORS. With no endpoint, the forms validate input and display an unavailable status. Search indexes local page content and works on a static host.

## Verification

Run `npm test` while the preview is running. The Playwright check visits all ten pages at desktop, tablet, and mobile sizes. It also checks search, mobile navigation, slideshow controls, video, the lightbox, theme persistence, FAQ, and the form status. Set `ARCITECH_AUDIT_DIR` to the reference screenshot directory to generate comparative pixel bands in `artifacts/verification.json`. Full-page captures are written to the same directory.

`src/data/assets.json` is the provenance list for imported reference media. `src/data/unavailable-assets.json` records image URLs that returned errors during migration. The one-time import script reads saved public reference captures. It is independent of normal builds and deployment.
