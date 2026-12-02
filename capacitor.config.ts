import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.tropicacres.game',
  appName: 'Tropic Acres',
  webDir: 'dist',
  backgroundColor: '#8FD3F4',
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    contentInset: 'never',
    backgroundColor: '#8FD3F4',
    scrollEnabled: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
