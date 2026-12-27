// Capacitor Configuration for Parto Guard (پرتو گشت) Android Wrapper
const config = {
  appId: 'ir.partoguard.app',
  appName: 'پرتو گشت',
  webDir: '../frontend-pwa/dist',
  bundledWebRuntime: false,
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
