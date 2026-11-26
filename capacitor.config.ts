import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ar.com.fabrizio.listacompracoto',
  appName: 'Lista COTO',
  webDir: 'dist/lista-compra-coto/browser',
  android: { backgroundColor: '#faf9f7' },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 700,
      backgroundColor: '#c8102e',
      androidSplashResourceName: 'splash',
    },
  },
};

export default config;
