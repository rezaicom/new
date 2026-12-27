# Parto Guard — Android Wrapper (`/mobile-android`)

This directory houses the **Capacitor + Kotlin Android bridge** wrapping `/frontend-pwa` with isolated Iranian app-store build flavors so Cafe Bazaar and Myket never reject builds due to rival billing SDKs.

## Native Capabilities Exposed via `window.PartoNativeBridge`
1. **Hardware NFC Reader (`readNfcTag`)**: Foreground dispatch reading raw Tag UID (`04:A1:...`) + optional NDEF payload.
2. **Anti-Fraud Telemetry (`getSecurityTelemetry`)**:
   - Mock GPS detection (`Location.isMock` on API 31+ / `isFromMockProvider` on API 24–30).
   - Monotonic uptime (`SystemClock.elapsedRealtime()`) used by the backend Anti-Fraud engine to detect clock manipulation during offline patrols.
3. **Isolated Market In-App Billing (`purchaseSubscription`, `queryActiveSubscriptions`)**:
   - `bazaar` flavor → **Cafe Bazaar Poolakey SDK** (`POST /api/v1/billing/verify/bazaar`)
   - `myket` flavor → **Myket Billing Client SDK** (`POST /api/v1/billing/verify/myket`)
   - `direct` flavor → Enterprise direct APK without store billing SDKs.

## Flavor Build Commands (Phase 5)
```bash
# Cafe Bazaar Release Build
./gradlew assembleBazaarRelease

# Myket Release Build
./gradlew assembleMyketRelease
```
