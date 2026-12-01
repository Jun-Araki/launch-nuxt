# Organisation UI review

Screenshots for [PR #124](https://github.com/kkz6/launch-nuxt/pull/124), source commit `88acb2189162a99b5fb1bd45162d1772bdb2321e`.

The 36 images show actual Vue components with sample accounts and a simulated API in Chromium, in light and dark mode. They cover organisation switching and creation, profile editing and saved logos, read-only membership, invitations, billing, and desktop/mobile layouts at 1440px, 390px, and 320px. These are component previews, not a live API integration.

Browser checks passed for invitation reset after Cancel, creation-dialog keyboard focus restoration, mobile invitation actions and member controls within card bounds, separate name/logo saves, and subscription state during organisation switching. Billing authorization is covered separately by API regression tests.
