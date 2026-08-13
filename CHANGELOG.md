# Changelog

## 1.0.2

### Fixed

- **Successful payment opened an external browser (Chrome/Safari) instead of
  completing in-app.** `<PaystackCheckout>` hardcoded `originWhitelist` to
  `['https://*.paystack.com', 'https://paystack.com']`, but the SDK's own
  default `callbackUrl` (`https://paystack-rn-checkout.localhost/callback`)
  is not under either of those origins. `react-native-webview` runs its own
  whitelist check on every navigation *before* the SDK's
  `onNavigationStateChange`-based success detection ever runs it — when a
  navigation's origin isn't whitelisted, `react-native-webview` doesn't just
  block it, it falls back to `Linking.openURL(url)`, handing the callback
  redirect to the OS (opening Chrome/Safari) instead of letting the SDK
  intercept it. This affected every consumer using the SDK's default
  `callbackUrl`.

  `originWhitelist` is now computed from `callbackUrl`'s origin and merged
  with the Paystack domains, so a custom `callbackUrl` is also whitelisted
  automatically.

## 1.0.1

### Fixed

- **Blank checkout screen caused by disabled DOM storage.** The `<WebView>`
  inside `PaystackCheckout` shipped with `domStorageEnabled={false}` and
  `cacheEnabled={false}`. Paystack's hosted checkout page reads/writes
  `localStorage` during its own boot sequence; with DOM storage disabled, the
  page's bootstrap script throws before rendering any checkout UI. Because
  this happens after the network request already succeeded, `onLoadEnd` fires
  and the loading overlay disappears — but neither `onError` nor
  `onHttpError` fires, since it's a JS runtime error inside the page rather
  than a network/HTTP failure. The result was an indefinite blank screen with
  no signal to the host app that anything went wrong.

  `domStorageEnabled` and `cacheEnabled` now default to `true`.
  `thirdPartyCookiesEnabled` and `sharedCookiesEnabled` also now default to
  `true`, since the same class of failure could plausibly occur during the
  3-D Secure / bank OTP redirect step of a card payment, which depends on
  cookies and cross-origin resources.

### Added

- `webViewProps` prop on `<PaystackCheckout />` — lets consumers override the
  underlying `<WebView>` props (e.g. `domStorageEnabled`,
  `thirdPartyCookiesEnabled`) if a future edge case needs different values,
  without forking the component. Props wired internally for success/cancel
  detection cannot be overridden this way.
- "Manual QA Checklist" section in the README covering the distinction
  between a WebView finishing its load and the checkout page actually
  rendering, plus a note to test the 3-D Secure/OTP flow end-to-end on both
  platforms before shipping WebView-related changes.

## 1.0.0

Initial release.
