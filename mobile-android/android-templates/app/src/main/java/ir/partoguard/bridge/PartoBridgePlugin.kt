package ir.partoguard.bridge

import android.content.Context
import android.location.Location
import android.nfc.NfcAdapter
import android.os.Build
import android.os.SystemClock

/**
 * Native Kotlin Telemetry & NFC Helper backing `window.PartoNativeBridge`.
 * Phase 5 wires this directly into Capacitor Plugin / @JavascriptInterface methods
 * and injects flavor-specific MarketBillingAdapter (`BazaarPoolakeyAdapter` vs `MyketBillingAdapter`).
 */
interface MarketBillingAdapter {
    val marketFlavor: String
    fun purchaseSubscription(
        sku: String,
        developerPayload: String,
        onSuccess: (purchaseToken: String, orderId: String) -> Unit,
        onError: (code: String, message: String) -> Unit,
    )
}

object PartoSecurityInspector {
    /**
     * Checks whether a given Android Location object originated from a mock GPS provider
     * (compatible with both Android 12+ `isMock` and legacy `isFromMockProvider`).
     */
    @Suppress("DEPRECATION")
    fun isMockLocation(location: Location?): Boolean {
        if (location == null) return false
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            location.isMock
        } else {
            location.isFromMockProvider
        }
    }

    /**
     * Monotonic milliseconds since device boot, immune to user clock tampering.
     */
    fun getMonotonicUptimeMs(): Long = SystemClock.elapsedRealtime()

    fun isNfcHardwareAvailable(context: Context): Boolean {
        val adapter = NfcAdapter.getDefaultAdapter(context)
        return adapter != null && adapter.isEnabled
    }

    fun formatTagUid(bytes: ByteArray): String =
        bytes.joinToString(":") { "%02X".format(it) }
}
