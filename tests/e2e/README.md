# Browser acceptance scripts

They drive the real app with Playwright against the emulators, using synthetic images only.

1. `npx firebase emulators:start --only auth,firestore,storage,functions --project dental-portfolio-dev`
2. `VITE_USE_EMULATORS=true npx vite --port 5173`
3. `npm run test:e2e`

| Script | Covers |
|---|---|
| publish.mjs | sign-up, verify, keys and recovery confirmation; a case from Before/After photos; a portfolio; publish; the viewer signed out (desktop and phone); password links; replacing a link revokes the old one; unpublish |
| extras.mjs | plan upgrade, QR code, custom address, photo zoom in the viewer, embedding on another origin, owner PDF export |
| dup.mjs | paste a photo from the clipboard; replace a photo in place; the Case Library workbench (select, preview, duplicate, add to a portfolio) |
| stale.mjs | Copy or Open with unpublished edits asks to publish first |
| overview.mjs | the Overview page's next step at every stage, from a new account to a shared portfolio |
| analytics.mjs | the Analytics page: opens per day for all books and for one, the three periods, a small window |
| editor.mjs | the portfolio editor: every tool, turning pages, moving photos and sections, a small window |
| auto.mjs | the automatic portfolio, Before and After on one page, free placement (editor and shared book), the profile inside Settings |
| wall.mjs | My Portfolios and covers: illustration, own photo, plain, PDF; the shared book's cover; long names, filters, delete |
| bg.mjs | background colour, photo and blur behind the book: preview and shared link |
| legal.mjs | legal pages, the country question, the confirmation before a public book, a reader's report, downloading one's data |

Settings (environment): `PLAYWRIGHT_MODULE` (path to playwright if it is not installed in the project), `CHROME_PATH`, `E2E_BASE` (default http://localhost:5173), `E2E_OUT` (screenshots, default tests/e2e/out, not committed).
