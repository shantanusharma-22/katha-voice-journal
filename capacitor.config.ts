import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.katha.journal',
  appName: 'Katha',
  webDir: 'dist',
  backgroundColor: '#12100e',
  android: {
    backgroundColor: '#12100e',
    allowMixedContent: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
