export type MarketFlavor = 'bazaar' | 'myket' | 'direct' | 'web';

export interface NativeNfcReadResult {
  uid: string;
  ndefText?: string;
  techList: string[];
  readAtEpochMs: number;
}

export interface NativeSecurityTelemetry {
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  isMockLocationDetected: boolean;
  deviceUptimeMs: number; // Android SystemClock.elapsedRealtime()
  isRootedOrTampered: boolean;
  marketFlavor: MarketFlavor;
}

export interface NativeBillingPurchaseResult {
  provider: 'CAFE_BAZAAR' | 'MYKET';
  sku: string;
  purchaseToken: string;
  orderId: string;
  packageName: string;
}

/**
 * Contract exposed by the Capacitor/Kotlin Android shell on `window.PartoNativeBridge`.
 */
export interface PartoNativeBridgeContract {
  readonly bridgeVersion: string;
  getMarketFlavor(): Promise<MarketFlavor>;
  isNfcAvailable(): Promise<boolean>;
  readNfcTag(timeoutMs?: number): Promise<NativeNfcReadResult>;
  getSecurityTelemetry(): Promise<NativeSecurityTelemetry>;
  purchaseSubscription(sku: string, developerPayload: string): Promise<NativeBillingPurchaseResult>;
  queryActiveSubscriptions(): Promise<NativeBillingPurchaseResult[]>;
}

declare global {
  interface Window {
    PartoNativeBridge?: PartoNativeBridgeContract;
  }
}

/**
 * Safe accessor that prefers the native Android bridge and gracefully falls back
 * to standard PWA Web APIs (Geolocation + performance.now) in browser mode.
 */
export function getPartoBridge(): {
  isNativeAndroid: boolean;
  getTelemetry: () => Promise<NativeSecurityTelemetry>;
} {
  const native = typeof window !== 'undefined' ? window.PartoNativeBridge : undefined;

  return {
    isNativeAndroid: Boolean(native),
    async getTelemetry(): Promise<NativeSecurityTelemetry> {
      if (native) {
        return native.getSecurityTelemetry();
      }

      return new Promise((resolve) => {
        const uptime = Math.round(performance.now());
        if (!navigator.geolocation) {
          resolve({
            latitude: null,
            longitude: null,
            accuracyMeters: null,
            isMockLocationDetected: false,
            deviceUptimeMs: uptime,
            isRootedOrTampered: false,
            marketFlavor: 'web',
          });
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            resolve({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracyMeters: pos.coords.accuracy,
              isMockLocationDetected: false,
              deviceUptimeMs: uptime,
              isRootedOrTampered: false,
              marketFlavor: 'web',
            }),
          () =>
            resolve({
              latitude: null,
              longitude: null,
              accuracyMeters: null,
              isMockLocationDetected: false,
              deviceUptimeMs: uptime,
              isRootedOrTampered: false,
              marketFlavor: 'web',
            }),
          { enableHighAccuracy: true, timeout: 8000 },
        );
      });
    },
  };
}
