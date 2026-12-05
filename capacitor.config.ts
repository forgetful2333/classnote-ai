import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.classnote.ai',
  appName: '课记AI',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
