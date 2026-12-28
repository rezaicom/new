# راهنمای انتشار و بیلد اندروید پرتو گشت (کافه‌بازار، مایکت و نسخه سازمانی)

این راهنما مراحل کامل امضای دیجیتال، پیکربندی امن کلیدهای RSA پرداخت درون‌برنامه‌ای و تولید خروجی‌های مجزا برای **کافه‌بازار (`.aab`)**، **مایکت (`.apk`)** و **نسخه مستقیم سازمانی (`direct`)** را شرح می‌دهد.

---

## ۱. ساخت فایل Keystore امضای دیجیتال (یک‌بار برای همیشه)

فایل Keystore هویت دائمی اپلیکیشن شما در کافه‌بازار و مایکت است. آن را در جای امن (خارج از مخزن Git) نگهداری کنید:

```bash
keytool -genkeypair -v \
  -keystore parto-guard-release.jks \
  -alias parto_guard_key \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000
```

> **هشدار امنیتی:** فایل `*.jks` و `local.properties` در `.gitignore` مسدود شده‌اند و **هرگز** نباید روی GitHub کامیت شوند.

---

## ۲. تنظیم امن کلیدهای RSA و Keystore در `local.properties`

در مسیر `mobile-android/android/local.properties` (که فقط روی سیستم بیلد یا CI/CD وجود دارد) مقادیر زیر را قرار دهید. فایل `build.gradle.kts` به‌صورت خودکار آن‌ها را می‌خواند و در `BuildConfig` فلیور مربوطه تزریق می‌کند:

```properties
# مسیر SDK اندروید
sdk.dir=/path/to/Android/Sdk

# تنظیمات امضای Release
PARTO_KEYSTORE_FILE=/secure/keys/parto-guard-release.jks
PARTO_KEYSTORE_PASSWORD=your_strong_store_password
PARTO_KEY_ALIAS=parto_guard_key
PARTO_KEY_PASSWORD=your_strong_key_password

# آدرس سرور API پروداکشن
PARTO_API_BASE_URL=https://api.partoguard.ir/api/v1

# کلید عمومی RSA پرداخت درون‌برنامه‌ای کافه‌بازار (از پنل پیشخوان توسعه‌دهندگان کافه‌بازار)
CAFE_BAZAAR_RSA_PUBLIC_KEY=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A...

# کلید عمومی RSA پرداخت درون‌برنامه‌ای مایکت (از پنل توسعه‌دهندگان مایکت)
MYKET_RSA_PUBLIC_KEY=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A...
```

> برای تایید سمت سرور (بک‌اند NestJS)، مقادیر `CAFE_BAZAAR_API_CLIENT_ID`، `CAFE_BAZAAR_API_REFRESH_TOKEN` و `MYKET_ACCESS_TOKEN` را نیز در فایل `.env` سرور تنظیم کنید.

---

## ۳. بیلد خروجی‌های مجزا (بدون تداخل SDKها)

معماری فلیورهای Gradle در `mobile-android/android/app/build.gradle.kts` به‌گونه‌ای طراحی شده است که هر استور **فقط کتابخانه پرداخت خودش** را دریافت کند:

| فلیور | کانال (`BuildConfig.STORE_CHANNEL`) | کتابخانه پرداخت | دستور بیلد از پوشه `mobile-android` | خروجی نهایی |
| :--- | :--- | :--- | :--- | :--- |
| **`bazaar`** | `BAZAAR` | Poolakey 2.2.0 | `npm run build:bazaar` | `android/app/build/outputs/bundle/bazaarRelease/app-bazaar-release.aab` |
| **`myket`** | `MYKET` | Myket IAB 1.6 | `npm run build:myket` | `android/app/build/outputs/apk/myket/release/app-myket-release.apk` |
| **`direct`** | `DIRECT` | بدون SDK استور | `npm run build:direct` | `android/app/build/outputs/apk/direct/release/app-direct-release.apk` |

### مراحل اجرا
```bash
cd mobile-android
npm install

# ۱. بیلد PWA و همگام‌سازی فایل‌ها با پروژه اندروید
npm run sync

# ۲. تولید فایل AAB برای انتشار در کافه‌بازار
npm run build:bazaar

# ۳. تولید فایل APK برای انتشار در مایکت
npm run build:myket
```

---

## ۴. چک‌لیست تطابق با قوانین انتشار کافه‌بازار و مایکت

پیش از ارسال نسخه به تیم بررسی استورها، موارد زیر را در توضیحات پنل توسعه‌دهندگان درج کنید:

1. **عدم تداخل SDKها:**
   - نسخه کافه‌بازار فقط شامل `com.farsitel.bazaar.permission.PAY_THROUGH_BAZAAR` و Poolakey است (هیچ اثری از مایکت در فایل `.aab` نیست).
   - نسخه مایکت فقط شامل `ir.mservices.market.BILLING` و Myket IAB است (هیچ اثری از کافه‌بازار در فایل `.apk` نیست).
2. **توضیح شفاف مجوزهای سخت‌افزاری (در بخش یادداشت برای بررسی‌کننده):**
   - **دوربین (`CAMERA`):** جهت اسکن کدهای QR/بارکد نقاط گشت نگهبانی و ثبت عکس زنده از محل حادثه.
   - **موقعیت مکانی دقیق (`ACCESS_FINE_LOCATION`):** جهت اعتبارسنجی حضور فیزیکی نگهبان در محدوده ژئوفنس نقطه گشت و ارسال مختصات در حالت اضطراری SOS.
   - **NFC (`NFC`):** جهت خواندن تگ‌های فیزیکی نصب‌شده در نقاط حراستی و جلوگیری از تقلب در گشت‌زنی.
3. **اکانت تست برای بررسی‌کننده:**
   - یک حساب نگهبان (`GUARD`) و یک حساب مدیر سازمان (`ORG_ADMIN`) روی دمو همراه با یک کد QR نمونه در بخش توضیحات بررسی‌کننده قرار دهید تا تیم استور بدون نیاز به تگ NFC فیزیکی بتواند تمامی بخش‌ها را تست کند.
4. **امنیت ارتباطات:**
   - در `AndroidManifest.xml` مقدار `android:usesCleartextTraffic="false"` و `android:allowBackup="false"` تنظیم شده است و تمامی ارتباطات روی HTTPS انجام می‌شود.

---

**طراحی و توسعه:** شرکت پرتو سیستم خزر (`https://partosystemkhazar.com` — تلفن مرکزی: `011-31097`)
