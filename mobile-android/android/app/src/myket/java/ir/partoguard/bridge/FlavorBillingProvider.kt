package ir.partoguard.bridge

import android.app.Activity
import ir.myket.billingclient.IabHelper
import ir.partoguard.app.BuildConfig

/**
 * Myket In-App Billing Provider — compiled ONLY into the `myket` flavor.
 * Zero Cafe Bazaar / Poolakey dependencies exist in this build variant.
 */
class FlavorBillingProvider : MarketBillingProvider {
    override val storeChannel: String = "MYKET"
    override val marketFlavor: String = "myket"

    override fun purchaseSubscription(
        activity: Activity,
        sku: String,
        developerPayload: String,
        onSuccess: (BillingPurchaseItem) -> Unit,
        onError: (code: String, message: String) -> Unit,
    ) {
        val helper = IabHelper(activity, BuildConfig.MYKET_RSA_PUBLIC_KEY)
        helper.startSetup { setupResult ->
            if (!setupResult.isSuccess) {
                helper.dispose()
                onError("MYKET_CONNECT_FAILED", "اتصال به برنامه مایکت برقرار نشد: ${setupResult.message}")
                return@startSetup
            }

            helper.launchPurchaseFlow(
                activity,
                sku,
                { purchaseResult, purchase ->
                    helper.dispose()
                    if (purchaseResult.isSuccess && purchase != null) {
                        onSuccess(
                            BillingPurchaseItem(
                                provider = "MYKET",
                                sku = purchase.sku,
                                purchaseToken = purchase.token,
                                orderId = purchase.orderId,
                                packageName = activity.packageName,
                            ),
                        )
                    } else {
                        onError("MYKET_PURCHASE_FAILED", purchaseResult.message ?: "خرید در مایکت لغو یا ناموفق شد.")
                    }
                },
                developerPayload,
            )
        }
    }

    override fun queryActiveSubscriptions(
        activity: Activity,
        onSuccess: (List<BillingPurchaseItem>) -> Unit,
        onError: (code: String, message: String) -> Unit,
    ) {
        val helper = IabHelper(activity, BuildConfig.MYKET_RSA_PUBLIC_KEY)
        helper.startSetup { setupResult ->
            if (!setupResult.isSuccess) {
                helper.dispose()
                onError("MYKET_CONNECT_FAILED", "اتصال به مایکت برقرار نشد.")
                return@startSetup
            }

            helper.queryInventoryAsync { queryResult, inventory ->
                helper.dispose()
                if (!queryResult.isSuccess || inventory == null) {
                    onError("MYKET_QUERY_FAILED", queryResult.message ?: "خطا در دریافت اشتراک‌های فعال مایکت")
                    return@queryInventoryAsync
                }

                val items = inventory.allPurchases.map { p ->
                    BillingPurchaseItem(
                        provider = "MYKET",
                        sku = p.sku,
                        purchaseToken = p.token,
                        orderId = p.orderId,
                        packageName = activity.packageName,
                    )
                }
                onSuccess(items)
            }
        }
    }
}
