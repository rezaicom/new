import type {
  AndroidMarketFlavor,
  DeviceSecurityTelemetry,
  MarketPurchaseResult,
  NfcScanResponse,
  PartoNativeBridge,
} from './bridge-contract';

interface CapacitorNativePlugin {
  getMarketFlavor(): Promise<{ flavor: AndroidMarketFlavor; storeChannel: string }>;
  isNfcAvailable(): Promise<{ available: boolean; enabled: boolean }>;
  readNfcTag(options: { timeoutMs: number }): Promise<NfcScanResponse>;
  getSecurityTelemetry(): Promise<DeviceSecurityTelemetry>;
  requestHardwarePermissions(): Promise<{ camera: boolean; location: boolean; nfcAvailable: boolean }>;
  purchaseSubscription(options: {
    sku: string;
    developerPayload: string;
  }): Promise<MarketPurchaseResult>;
  queryActiveSubscriptions(): Promise<{ subscriptions: MarketPurchaseResult[] }>;
}

/**
 * Registers `window.PartoNativeBridge` inside the Capacitor Android WebView
 * so the React PWA can transparently invoke native Kotlin NFC, Mock-GPS, Uptime,
 * and Cafe Bazaar / Myket billing APIs.
 */
export function registerPartoNativeBridge(nativePlugin: CapacitorNativePlugin): PartoNativeBridge {
  const bridge: PartoNativeBridge = {
    bridgeVersion: '1.0.0',
    async getMarketFlavor() {
      const res = await nativePlugin.getMarketFlavor();
      return res.flavor;
    },
    async isNfcAvailable() {
      const res = await nativePlugin.isNfcAvailable();
      return res.available && res.enabled;
    },
    async readNfcTag(timeoutMs = 12000) {
      return nativePlugin.readNfcTag({ timeoutMs });
    },
    async getSecurityTelemetry() {
      return nativePlugin.getSecurityTelemetry();
    },
    async purchaseSubscription(sku: string, developerPayload: string) {
      return nativePlugin.purchaseSubscription({ sku, developerPayload });
    },
    async queryActiveSubscriptions() {
      const res = await nativePlugin.queryActiveSubscriptions();
      return res.subscriptions ?? [];
    },
  };

  if (typeof window !== 'undefined') {
    (window as unknown as { PartoNativeBridge: PartoNativeBridge }).PartoNativeBridge = bridge;
  }
  return bridge;
}
