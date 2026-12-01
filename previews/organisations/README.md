# Organisation component preview

This preview imports the actual organisation switcher, settings sheet, logo picker,
creation and invitation components from this worktree. The small dashboard shell
and in-memory API are fixtures; they never connect to a server. Reloading resets
sample data. PNG/JPEG selections in the preview remain local; the production API
validates and resizes them before durable database storage.

From the frontend worktree:

```sh
node_modules/.bin/tailwindcss -c tailwind.config.ts -i assets/css/main.css -o previews/organisations/styles.css --content './components/**/*.{vue,ts},./previews/organisations/*.vue' --minify
node previews/organisations/build.mjs
node previews/organisations/check.mjs
```

Open `dist/organisation-preview.html` locally. No preview server is required.

## Backend integration

Pair with `worktrees/organisations-pr-go` on `feat/organisations-review`. Apply migration
`0075_11_30_000000_add_organisation_logo` before deploying the updated backend.
The new `logo_data` column stores bounded thumbnails; existing team IDs and
membership records stay intact.

- POST `/teams/:teamId/logo`: multipart field `logo`, PNG/JPEG up to 2 MiB.
- DELETE `/teams/:teamId/logo`: removes the saved logo.
- Both responses include `data.has_logo` and `data.image_url`.
- PUT `/teams/:teamId`: name-only update; logo changes use the endpoints above.
- Uploads are limited to 4096 pixels per side and 12 megapixels, decoded and
  resized to at most 128 pixels with metadata removed. Thumbnail data is returned
  through authenticated API responses, with no public media endpoint or shared
  filesystem dependency.

No migration has been applied to the running application by this worktree task.

## Billing compatibility

Organisations retain their existing team IDs. Subscription and invoice foreign
keys, legacy billable-type values, and payment-provider `team_id` metadata remain
unchanged. Billing remains separate for each organisation; a new organisation
does not inherit another organisation's paid plan. The billing panel reloads for
the selected organisation, and only its owner can change subscriptions.

## Screenshots

After building the HTML preview, run `node previews/organisations/capture.cjs`.
It captures the actual components with sample data, without a user browser profile
or access to the live API. Set `LAUNCHCTL_PLAYWRIGHT_PATH` to an installed Playwright
module if needed. On Linux the installed Playwright Chromium is used; on macOS
the default is Google Chrome. `LAUNCHCTL_CHROME_PATH` overrides the executable.
The PR screenshot workflow captures these screens on Linux and publishes the
images on a separate review branch, leaving the source branch unchanged.
