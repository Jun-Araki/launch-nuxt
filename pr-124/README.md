# Organisation UI review

Screenshots for [PR #124](https://github.com/kkz6/launch-nuxt/pull/124), source commit `1e2547bf15289871582624dca1f38bca62a5c2a2`.

The 32 images show actual Vue components with sample accounts and a simulated API in Chromium, in light and dark mode. They cover organisation switching and creation, profile editing and saved logos, read-only membership, invitations, billing, and desktop/mobile layouts. These are component previews, not a live API integration.

Browser checks passed for invitation reset after Cancel, creation-dialog keyboard focus restoration, mobile invitation actions, separate name/logo saves, and subscription state during organisation switching. Billing authorization is covered separately by API regression tests.
