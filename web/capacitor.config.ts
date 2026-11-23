// Empaquetado de la app de clientes y trabajadores para App Store / Google Play con Capacitor.
// No es dependencia del proyecto web: se instala solo al preparar las tiendas (ver docs/APPS.md).
//   npm i -D @capacitor/cli && npm i @capacitor/core @capacitor/ios @capacitor/android
//   npm run build:app && npx cap add android && npx cap add ios && npx cap sync
const config = {
  appId: "com.trania.app",
  appName: "TranIA",
  webDir: "dist/app",
  server: { androidScheme: "https" },
  ios: { contentInset: "always" },
  backgroundColor: "#101418",
};
export default config;
