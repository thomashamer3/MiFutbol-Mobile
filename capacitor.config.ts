import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mifutbol.mobile',
  appName: 'MiFutbolMobile',
  webDir: 'www',
  plugins: {
    SystemBars: {
      insetsHandling: 'native',
    },
    CapacitorSQLite: {
      iosDatabaseLocation: 'Library/CapacitorDatabase',
      iosIsEncryption: true,
      iosKeychainPrefix: 'mifutbolmobile',
      androidIsEncryption: true,
      androidBiometric: {
        biometricAuth: false,
        biometricTitle: 'Desbloquear MiFutbolMobile',
        biometricSubTitle: 'Usa tu huella o rostro'
      }
    }
  }
};

export default config;
