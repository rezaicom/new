package ir.partoguard.bridge

import android.app.Activity
import ir.cafebazaar.poolakey.Connection
import ir.cafebazaar.poolakey.Payment
import ir.cafebazaar.poolakey.config.PaymentConfiguration
import ir.cafebazaar.poolakey.config.SecurityCheck
import ir.cafebazaar.poolakey.request.PurchaseRequest
import ir.partoguard.app.BuildConfig

/**
 * Cafe Bazaar (Poolakey) Billing Provider — compiled ONLY into the `bazaar` flavor.
 * Zero Myket dependencies exist in this build variant.
 */
class FlavorBillingProvider : MarketBillingProvider {
    override val storeChannel: String = "BAZAAR"
    override val marketFlavor: String = "bazaar"

    private fun buildPayment(activity: Activity): Payment {
        val rsaKey = BuildConfig.BAZAAR_RSA_PUBLIC_KEY
        val securityCheck = if (rsaKey.isNotBlank()) {
            SecurityCheck.Enable(rsaPublicKey = rsaKey)
        } else {
            SecurityCheck.Disable
        }
        return Payment(context = activity.applicationContext, config = PaymentConfiguration(securityCheck))
    }

    override fun purchaseSubscription(
        activity: Activity,
        sku: String,
        developerPayload: String,
        onSuccess: (BillingPurchaseItem) -> Unit,
        onError: (code: String, message: String) -> Unit,
    ) {
        val payment = buildPayment(activity)
        var connection: Connection? = null

        connection = payment.connect {
            connectionSucceed {
                payment.subscribeProduct(
                    registry = (activity as androidx.activity.ComponentActivity).activityResultRegistry,
                    request = PurchaseRequest(productId = sku, payload = developerPayload),
                ) {
                    purchaseSucceed { purchase ->
                        connection?.disconnect()
                        onSuccess(
                            BillingPurchaseItem(
                                provider = "CAFE_BAZAAR",
                                sku = purchase.productId,
                                purchaseToken = purchase.purchaseToken,
                                orderId = purchase.orderId,
                                packageName = activity.packageName,
                            ),
                        )
                    }
                    purchaseCanceled {
                        connection?.disconnect()
                        onError("USER_CANCELLED", "خرید اشتراک توسط کاربر لغو شد.")
                    }
                    purchaseFailed { throwable ->
                        connection?.disconnect()
                        onError("BAZAAR_PURCHASE_FAILED", throwable.message ?: "خطا در پرداخت کافه‌بازار")
                    }
                }
            }
            connectionFailed { throwable ->
                onError("BAZAAR_CONNECT_FAILED", throwable.message ?: "برنامه کافه‌بازار روی گوشی نصب یا فعال نیست.")
            }
        }
    }

    override fun queryActiveSubscriptions(
        activity: Activity,
        onSuccess: (List<BillingPurchaseItem>) -> Unit,
        onError: (code: String, message: String) -> Unit,
    ) {
        val payment = buildPayment(activity)
        var connection: Connection? = null

        connection = payment.connect {
            connectionSucceed {
                payment.getSubscribedProducts {
                    querySucceed { list ->
                        connection?.disconnect()
                        onSuccess(
                            list.map { item ->
                                BillingPurchaseItem(
                                    provider = "CAFE_BAZAAR",
                                    sku = item.productId,
                                    purchaseToken = item.purchaseToken,
                                    orderId = item.orderId,
                                    packageName = activity.packageName,
                                )
                            },
                        )
                    }
                    queryFailed { throwable ->
                        connection?.disconnect()
                        onError("BAZAAR_QUERY_FAILED", throwable.message ?: "خطا در استعلام اشتراک‌های فعال کافه‌بازار")
                    }
                }
            }
            connectionFailed { throwable ->
                onError("BAZAAR_CONNECT_FAILED", throwable.message ?: "اتصال به کافه‌بازار برقرار نشد.")
            }
        }
    }
}
