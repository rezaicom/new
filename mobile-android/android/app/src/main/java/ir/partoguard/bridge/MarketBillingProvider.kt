package ir.partoguard.bridge

import android.app.Activity

data class BillingPurchaseItem(
    val provider: String, // "CAFE_BAZAAR" | "MYKET"
    val sku: String,
    val purchaseToken: String,
    val orderId: String,
    val packageName: String,
)

/**
 * Flavor-isolated billing contract.
 * Each Gradle flavor (`bazaar`, `myket`, `direct`) provides its own `FlavorBillingProvider`
 * implementation so Bazaar builds never bundle Myket SDKs and vice versa.
 */
interface MarketBillingProvider {
    val storeChannel: String
    val marketFlavor: String

    fun purchaseSubscription(
        activity: Activity,
        sku: String,
        developerPayload: String,
        onSuccess: (BillingPurchaseItem) -> Unit,
        onError: (code: String, message: String) -> Unit,
    )

    fun queryActiveSubscriptions(
        activity: Activity,
        onSuccess: (List<BillingPurchaseItem>) -> Unit,
        onError: (code: String, message: String) -> Unit,
    )
}
