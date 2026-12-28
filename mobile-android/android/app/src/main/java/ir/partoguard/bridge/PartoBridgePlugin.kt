package ir.partoguard.bridge

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.location.Location
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.nfc.tech.Ndef
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.android.gms.tasks.CancellationTokenSource
import ir.partoguard.app.BuildConfig
import java.io.File
import java.nio.charset.Charset
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Parto Guard (پرتو گشت) Native Capacitor Plugin backing `window.PartoNativeBridge`.
 *
 * Capabilities:
 *  1. Real hardware NFC Reader via `NfcAdapter.enableReaderMode` (clean colon-hex UID + NDEF).
 *  2. Anti-Fraud Telemetry: Fused GPS + Mock Location detection (`isMock` / `isFromMockProvider`)
 *     + Monotonic Uptime (`SystemClock.elapsedRealtime()`) + root/tamper heuristic.
 *  3. Hardware Permissions request (Camera, Fine Location, NFC status).
 *  4. Flavor-isolated In-App Billing (`bazaar` Poolakey / `myket` IAB / `direct`).
 */
@CapacitorPlugin(
    name = "PartoBridge",
    permissions = [
        Permission(
            alias = "camera",
            strings = [Manifest.permission.CAMERA],
        ),
        Permission(
            alias = "location",
            strings = [
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION,
            ],
        ),
    ],
)
class PartoBridgePlugin : Plugin() {

    private val billingProvider: MarketBillingProvider by lazy { FlavorBillingProvider() }
    private val mainHandler = Handler(Looper.getMainLooper())

    @PluginMethod
    fun getMarketFlavor(call: PluginCall) {
        val ret = JSObject()
        ret.put("flavor", BuildConfig.MARKET_FLAVOR)
        ret.put("storeChannel", BuildConfig.STORE_CHANNEL)
        call.resolve(ret)
    }

    @PluginMethod
    fun isNfcAvailable(call: PluginCall) {
        val adapter = NfcAdapter.getDefaultAdapter(context)
        val ret = JSObject()
        ret.put("available", adapter != null)
        ret.put("enabled", adapter?.isEnabled == true)
        call.resolve(ret)
    }

    /**
     * Activates foreground `NfcAdapter.enableReaderMode` and resolves with the scanned tag's
     * colon-separated uppercase Hex UID (e.g. `04:A1:2B:3C:4D:5E:80`) and optional NDEF text.
     */
    @PluginMethod
    fun readNfcTag(call: PluginCall) {
        val adapter = NfcAdapter.getDefaultAdapter(context)
        if (adapter == null) {
            call.reject("دستگاه شما از سخت‌افزار NFC پشتیبانی نمی‌کند.", "NFC_UNSUPPORTED")
            return
        }
        if (!adapter.isEnabled) {
            call.reject("سنسور NFC خاموش است. لطفاً آن را از تنظیمات گوشی روشن کنید.", "NFC_DISABLED")
            return
        }

        val currentActivity = activity
        if (currentActivity == null) {
            call.reject("Activity در دسترس نیست.", "NO_ACTIVITY")
            return
        }

        val timeoutMs = call.getInt("timeoutMs", 12000)!!.toLong().coerceIn(3000L, 30000L)
        val completed = AtomicBoolean(false)

        val timeoutRunnable = Runnable {
            if (completed.compareAndSet(false, true)) {
                adapter.disableReaderMode(currentActivity)
                call.reject("زمان اسکن تگ NFC به پایان رسید. دوباره تلاش کنید.", "NFC_TIMEOUT")
            }
        }

        val flags = NfcAdapter.FLAG_READER_NFC_A or
            NfcAdapter.FLAG_READER_NFC_B or
            NfcAdapter.FLAG_READER_NFC_F or
            NfcAdapter.FLAG_READER_NFC_V or
            NfcAdapter.FLAG_READER_NO_PLATFORM_SOUNDS

        val readerCallback = NfcAdapter.ReaderCallback { tag: Tag ->
            if (!completed.compareAndSet(false, true)) return@ReaderCallback
            mainHandler.removeCallbacks(timeoutRunnable)

            val uidHex = tag.id.joinToString(":") { "%02X".format(it) }
            val ndefText = extractNdefText(tag)
            val techArray = JSArray()
            tag.techList.forEach { techArray.put(it.substringAfterLast('.')) }

            mainHandler.post {
                adapter.disableReaderMode(currentActivity)
                val result = JSObject()
                result.put("uid", uidHex)
                if (ndefText != null) result.put("ndefText", ndefText)
                result.put("techList", techArray)
                result.put("readAtEpochMs", System.currentTimeMillis())
                call.resolve(result)
            }
        }

        mainHandler.post {
            adapter.enableReaderMode(currentActivity, readerCallback, flags, null)
            mainHandler.postDelayed(timeoutRunnable, timeoutMs)
        }
    }

    /**
     * Collects high-accuracy GPS coordinates, Mock Location detection flag, and monotonic
     * device uptime (`SystemClock.elapsedRealtime()`) for the backend Anti-Fraud engine.
     */
    @SuppressLint("MissingPermission")
    @PluginMethod
    fun getSecurityTelemetry(call: PluginCall) {
        val uptimeMs = SystemClock.elapsedRealtime()
        val rooted = isDeviceRootedHeuristic()

        val hasFine = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.ACCESS_FINE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED

        if (!hasFine) {
            call.resolve(buildTelemetryPayload(null, uptimeMs, rooted))
            return
        }

        val fusedClient = LocationServices.getFusedLocationProviderClient(context)
        val cts = CancellationTokenSource()
        fusedClient
            .getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, cts.token)
            .addOnSuccessListener { location: Location? ->
                call.resolve(buildTelemetryPayload(location, uptimeMs, rooted))
            }
            .addOnFailureListener {
                call.resolve(buildTelemetryPayload(null, uptimeMs, rooted))
            }
    }

    @PluginMethod
    fun requestHardwarePermissions(call: PluginCall) {
        if (getPermissionState("camera") == PermissionState.GRANTED &&
            getPermissionState("location") == PermissionState.GRANTED
        ) {
            resolvePermissionStatus(call)
            return
        }
        requestAllPermissions(call, "hardwarePermissionsCallback")
    }

    @PermissionCallback
    private fun hardwarePermissionsCallback(call: PluginCall) {
        resolvePermissionStatus(call)
    }

    private fun resolvePermissionStatus(call: PluginCall) {
        val adapter = NfcAdapter.getDefaultAdapter(context)
        val ret = JSObject()
        ret.put("camera", getPermissionState("camera") == PermissionState.GRANTED)
        ret.put("location", getPermissionState("location") == PermissionState.GRANTED)
        ret.put("nfcAvailable", adapter != null && adapter.isEnabled)
        call.resolve(ret)
    }

    @PluginMethod
    fun purchaseSubscription(call: PluginCall) {
        val sku = call.getString("sku")
        val developerPayload = call.getString("developerPayload", "") ?: ""
        val currentActivity = activity
        if (sku.isNullOrBlank() || currentActivity == null) {
            call.reject("شناسه اشتراک (SKU) معتبر نیست.", "INVALID_SKU")
            return
        }

        billingProvider.purchaseSubscription(
            activity = currentActivity,
            sku = sku,
            developerPayload = developerPayload,
            onSuccess = { item ->
                call.resolve(item.toJsObject())
            },
            onError = { code, message ->
                call.reject(message, code)
            },
        )
    }

    @PluginMethod
    fun queryActiveSubscriptions(call: PluginCall) {
        val currentActivity = activity
        if (currentActivity == null) {
            call.reject("Activity در دسترس نیست.", "NO_ACTIVITY")
            return
        }

        billingProvider.queryActiveSubscriptions(
            activity = currentActivity,
            onSuccess = { list ->
                val arr = JSArray()
                list.forEach { arr.put(it.toJsObject()) }
                val ret = JSObject()
                ret.put("subscriptions", arr)
                call.resolve(ret)
            },
            onError = { code, message ->
                call.reject(message, code)
            },
        )
    }

    @Suppress("DEPRECATION")
    private fun isMockLocation(location: Location?): Boolean {
        if (location == null) return false
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            location.isMock
        } else {
            location.isFromMockProvider
        }
    }

    private fun buildTelemetryPayload(
        location: Location?,
        uptimeMs: Long,
        isRooted: Boolean,
    ): JSObject {
        val ret = JSObject()
        ret.put("latitude", location?.latitude)
        ret.put("longitude", location?.longitude)
        ret.put("accuracyMeters", location?.accuracy?.toDouble())
        ret.put("isMockLocationDetected", isMockLocation(location))
        ret.put("deviceUptimeMs", uptimeMs)
        ret.put("isRootedOrTampered", isRooted)
        ret.put("marketFlavor", BuildConfig.MARKET_FLAVOR)
        return ret
    }

    private fun extractNdefText(tag: Tag): String? {
        return try {
            val ndef = Ndef.get(tag) ?: return null
            val msg = ndef.cachedNdefMessage ?: return null
            val rec = msg.records.firstOrNull() ?: return null
            val payload = rec.payload
            if (payload.isEmpty()) return null
            val langLen = payload[0].toInt() and 0x3F
            if (payload.size <= langLen + 1) return null
            String(payload, langLen + 1, payload.size - langLen - 1, Charset.forName("UTF-8"))
        } catch (_: Exception) {
            null
        }
    }

    private fun isDeviceRootedHeuristic(): Boolean {
        val paths = arrayOf(
            "/system/app/Superuser.apk",
            "/sbin/su",
            "/system/bin/su",
            "/system/xbin/su",
        )
        return paths.any { File(it).exists() }
    }

    private fun BillingPurchaseItem.toJsObject(): JSObject {
        val obj = JSObject()
        obj.put("provider", provider)
        obj.put("sku", sku)
        obj.put("purchaseToken", purchaseToken)
        obj.put("orderId", orderId)
        obj.put("packageName", packageName)
        return obj
    }
}
