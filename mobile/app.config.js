/* O aplicativo Atmosfera (Android agora, iPhone depois).

   EXPO_PUBLIC_SITE: so para provar o app contra um site local (http). Sem ela,
   o app fala apenas com o endereco de verdade, e so por https. */
const teste = Boolean(process.env.EXPO_PUBLIC_SITE)

const peso = (nome, weight) => ({
  path: `./node_modules/@expo-google-fonts/inter/${nome}/Inter_${nome}.ttf`,
  weight,
})

module.exports = {
  expo: {
    name: teste ? 'Atmosfera teste' : 'Atmosfera',
    slug: 'atmosfera',
    scheme: 'atmosfera',
    version: '1.0.0',
    orientation: 'default',
    icon: './assets/icone.png',
    userInterfaceStyle: 'automatic',
    backgroundColor: '#ffffff',
    platforms: ['android', 'ios'],
    android: {
      package: teste ? 'br.com.lwnengenharia.atmosfera.teste' : 'br.com.lwnengenharia.atmosfera',
      versionCode: 1,
      /* os dados guardados para o modo sem internet nao vao para o backup do Google */
      allowBackup: false,
      softwareKeyboardLayoutMode: 'resize',
      adaptiveIcon: {
        foregroundImage: './assets/icone-adaptavel.png',
        backgroundColor: '#04122c',
      },
      permissions: ['android.permission.CAMERA'],
      blockedPermissions: [
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
        'android.permission.SYSTEM_ALERT_WINDOW',
      ],
    },
    ios: {
      bundleIdentifier: 'br.com.lwnengenharia.atmosfera',
      supportsTablet: true,
      infoPlist: {
        NSCameraUsageDescription: 'Para tirar fotos e anexar no Atmosfera.',
        NSPhotoLibraryUsageDescription: 'Para escolher fotos e anexar no Atmosfera.',
        ITSAppUsesNonExemptEncryption: false,
      },
    },
    plugins: [
      'expo-sqlite',
      'expo-sharing',
      'expo-background-task',
      [
        'expo-splash-screen',
        { image: './assets/abertura.png', imageWidth: 120, backgroundColor: '#ffffff', dark: { backgroundColor: '#000000' } },
      ],
      [
        'expo-font',
        {
          android: {
            fonts: [
              {
                fontFamily: 'Inter',
                fontDefinitions: [
                  peso('400Regular', 400),
                  peso('600SemiBold', 600),
                  peso('700Bold', 700),
                  peso('800ExtraBold', 800),
                ],
              },
            ],
          },
          ios: {
            fonts: ['400Regular', '600SemiBold', '700Bold', '800ExtraBold'].map((n) => peso(n).path),
          },
        },
      ],
      [
        'expo-build-properties',
        {
          android: {
            usesCleartextTraffic: teste,
            /* sem o R8: ele tirou o banco do WorkManager (o envio com o app fechado) e o app nem abria */
            enableMinifyInReleaseBuilds: false,
            enableShrinkResourcesInReleaseBuilds: false,
            useLegacyPackaging: true,
          },
        },
      ],
    ],
  },
}
