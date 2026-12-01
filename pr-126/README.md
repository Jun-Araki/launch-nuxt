# Expanding launchctl wordmark

Screenshots for [PR #126](https://github.com/kkz6/launch-nuxt/pull/126), source commit `5f9e3f166ff077661ba965f19b07f4a6f35e7d7c`.

The 38 images show actual Vue components with sample accounts and a simulated API in light and dark mode. The organisation name stays visible while the compact `lctl` brand expands to `launchctl` on hover or keyboard focus. Primary captures use the app’s Plus Jakarta Sans font; fallback-font examples are labelled separately.

Browser checks covered intermediate animation, stable hover, keyboard and touch interaction, reduced motion, long names, and 96 responsive combinations at 320, 390, 399, 400, 639 and 640px. Additional layout checks used account-toolbar and subscription-notice fixtures; those temporary elements are not present in the screenshots.
