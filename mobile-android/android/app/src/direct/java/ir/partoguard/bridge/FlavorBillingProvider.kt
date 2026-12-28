package ir.partoguard.bridge

import android.app.Activity

/**
 * Enterprise Direct APK Provider — compiled ONLY into the `direct` flavor.
 * Contains zero third-party store billing SDKs; licensing is managed directly via the web panel.
 */
class FlavorBillingProvider : MarketBillingProvider {
    override val storeChannel: String = "DIRECT"
    override val marketFlavor: String = "direct"

    override fun purchaseSubscription(
        activity: Activity,
        sku: String,
        developerPayload: String,
        onSuccess: (BillingPurchaseItem) -> Unit,
        onError: (code: String, message: String) -> Unit,
    ) {
        onError(
            "DIRECT_FLAVOR_NO_IAB",
            "نسخه سازمانی مستقیم فاقد پرداخت درون‌برنامه‌ای استور است. تمدید لایسنس از طریق پنل وب انجام می‌شود.",
        )
    }

    override fun queryActiveSubscriptions(
        activity: Activity,
        onSuccess: (List<BillingPurchaseItem>) -> Unit,
        onError: (code: String, message: String) -> Unit,
    ) {
        onSuccess(emptyList())
    }
}
