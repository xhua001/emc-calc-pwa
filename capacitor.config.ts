import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.emctoolbox.dekra',
  appName: 'EMC计算工具箱',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#008143',
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
