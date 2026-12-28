// Capacitor Configuration for Parto Guard (پرتو گشت) Android Wrapper
// Loads the offline-first PWA bundle from `../frontend-pwa/dist` inside a hardened HTTPS WebView.

const config = {
  appId: 'ir.partoguard.app',
  appName: 'پرتو گشت',
  webDir: '../frontend-pwa/dist',
  bundledWebRuntime: false,
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    backgroundColor: '#020617',
  },
  server: {
    androidScheme: 'https',
    hostname: 'app.partoguard.local',
    // Allow navigation/API requests to production Parto Guard API & OSM tiles
    allowNavigation: [
      'api.partoguard.ir',
      '*.partosystemkhazar.com',
      '*.tile.openstreetmap.org',
    ],
  },
  plugins: {
    PartoBridge: {
      nfcReadTimeoutMs: 12000,
      enforceMockLocationCheck: true,
    },
  },
};

export default config;
