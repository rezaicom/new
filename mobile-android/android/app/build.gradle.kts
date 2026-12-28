import java.util.Properties

// ==============================================================================
// Parto Guard (پرتو گشت) — Android App Gradle Configuration
// Three completely isolated Product Flavors (zero SDK cross-contamination):
//   - `bazaar` : Cafe Bazaar Poolakey SDK  (BuildConfig.STORE_CHANNEL = "BAZAAR")
//   - `myket`  : Myket IAB Billing SDK     (BuildConfig.STORE_CHANNEL = "MYKET")
//   - `direct` : Enterprise Direct APK     (BuildConfig.STORE_CHANNEL = "DIRECT")
// ==============================================================================

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val localProps = Properties().apply {
    val file = rootProject.file("local.properties")
    if (file.exists()) {
        file.inputStream().use { load(it) }
    }
}

fun secretProp(key: String): String =
    (localProps.getProperty(key) ?: System.getenv(key) ?: "").replace("\"", "\\\"")

android {
    namespace = "ir.partoguard.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "ir.partoguard.app"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        buildConfigField("String", "API_BASE_URL", "\"${secretProp("PARTO_API_BASE_URL").ifBlank { "https://guard.partosystemkhazar.com/api/v1" }}\"")
    }

    signingConfigs {
        create("release") {
            val keystorePath = secretProp("PARTO_KEYSTORE_FILE")
            if (keystorePath.isNotBlank()) {
                storeFile = file(keystorePath)
                storePassword = secretProp("PARTO_KEYSTORE_PASSWORD")
                keyAlias = secretProp("PARTO_KEY_ALIAS")
                keyPassword = secretProp("PARTO_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            signingConfig = signingConfigs.getByName("release")
        }
    }

    flavorDimensions += "store"

    productFlavors {
        create("bazaar") {
            dimension = "store"
            buildConfigField("String", "STORE_CHANNEL", "\"BAZAAR\"")
            buildConfigField("String", "MARKET_FLAVOR", "\"bazaar\"")
            buildConfigField("String", "BAZAAR_RSA_PUBLIC_KEY", "\"${secretProp("CAFE_BAZAAR_RSA_PUBLIC_KEY")}\"")
            manifestPlaceholders["marketPermission"] = "com.farsitel.bazaar.permission.PAY_THROUGH_BAZAAR"
        }

        create("myket") {
            dimension = "store"
            buildConfigField("String", "STORE_CHANNEL", "\"MYKET\"")
            buildConfigField("String", "MARKET_FLAVOR", "\"myket\"")
            buildConfigField("String", "MYKET_RSA_PUBLIC_KEY", "\"${secretProp("MYKET_RSA_PUBLIC_KEY")}\"")
            manifestPlaceholders["marketPermission"] = "ir.mservices.market.BILLING"
        }

        create("direct") {
            dimension = "store"
            applicationIdSuffix = ".direct"
            versionNameSuffix = "-direct"
            buildConfigField("String", "STORE_CHANNEL", "\"DIRECT\"")
            buildConfigField("String", "MARKET_FLAVOR", "\"direct\"")
            manifestPlaceholders["marketPermission"] = "ir.partoguard.permission.DIRECT_LICENSE"
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.gms:play-services-location:21.3.0")
    implementation(project(":capacitor-android"))

    // Isolated Cafe Bazaar Poolakey SDK (bundled ONLY in `bazaar` flavor)
    "bazaarImplementation"("com.github.cafebazaar.Poolakey:poolakey:2.2.0")

    // Isolated Myket In-App Billing SDK (bundled ONLY in `myket` flavor)
    "myketImplementation"("com.github.myketstore:myket-billing-client:1.6")
}
