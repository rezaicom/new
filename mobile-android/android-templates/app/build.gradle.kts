// Reference Android Gradle module configuration with isolated Iranian market flavors:
//   - `bazaar` : Cafe Bazaar Poolakey SDK (zero Myket dependencies)
//   - `myket`  : Myket In-App Billing SDK (zero Bazaar dependencies)
//   - `direct` : Enterprise direct APK distribution (manual/web licensing)

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "ir.partoguard.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "ir.partoguard.app"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }

    flavorDimensions += "market"

    productFlavors {
        create("bazaar") {
            dimension = "market"
            buildConfigField("String", "MARKET_FLAVOR", "\"bazaar\"")
            manifestPlaceholders["marketPermission"] = "com.farsitel.bazaar.permission.PAY_THROUGH_BAZAAR"
        }
        create("myket") {
            dimension = "market"
            buildConfigField("String", "MARKET_FLAVOR", "\"myket\"")
            manifestPlaceholders["marketPermission"] = "ir.mservices.market.BILLING"
        }
        create("direct") {
            dimension = "market"
            buildConfigField("String", "MARKET_FLAVOR", "\"direct\"")
            manifestPlaceholders["marketPermission"] = "ir.partoguard.permission.DIRECT_LICENSE"
        }
    }

    buildFeatures {
        buildConfig = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("com.google.android.gms:play-services-location:21.3.0")

    // Isolated Cafe Bazaar Poolakey SDK (only bundled into `bazaar` APKs)
    "bazaarImplementation"("com.github.cafebazaar.Poolakey:poolakey:2.2.0")

    // Isolated Myket Billing SDK (only bundled into `myket` APKs)
    "myketImplementation"("com.github.myketstore:myket-billing-client:1.6")
}
