/**
 * Canonical JS Bridge Interface Contract (`window.PartoNativeBridge`)
 * Shared between Kotlin WebView/Capacitor Android plugins and the React PWA.
 */

export type AndroidMarketFlavor = 'bazaar' | 'myket' | 'direct';

export interface NfcScanResponse {
  uid: string; // Colon-separated uppercase hex e.g. "04:A1:2B:3C:4D:5E:80"
  ndefText?: string;
  techList: string[];
  readAtEpochMs: number;
}

export interface DeviceSecurityTelemetry {
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  isMockLocationDetected: boolean;
  deviceUptimeMs: number; // android.os.SystemClock.elapsedRealtime()
  isRootedOrTampered: boolean;
  marketFlavor: AndroidMarketFlavor;
}

export interface MarketPurchaseResult {
  provider: 'CAFE_BAZAAR' | 'MYKET';
  sku: string;
  purchaseToken: string;
  orderId: string;
  packageName: string;
}

export interface PartoNativeBridge {
  readonly bridgeVersion: '1.0.0';
  getMarketFlavor(): Promise<AndroidMarketFlavor>;
  isNfcAvailable(): Promise<boolean>;
  readNfcTag(timeoutMs?: number): Promise<NfcScanResponse>;
  getSecurityTelemetry(): Promise<DeviceSecurityTelemetry>;
  purchaseSubscription(sku: string, developerPayload: string): Promise<MarketPurchaseResult>;
  queryActiveSubscriptions(): Promise<MarketPurchaseResult[]>;
}
