import type { CapacitorConfig } from "@capacitor/cli";
import settings from "./app-settings.json";

const LINEN = "#ddd0bc";

const config: CapacitorConfig = {
  appId: settings.appId,
  appName: settings.name,
  webDir: "out",
  backgroundColor: LINEN,
  zoomEnabled: false,
  // The pages use popovers and color-mix(). Below this, the app says to update.
  android: { minWebViewVersion: 114 },
  ios: { contentInset: "never", scheme: "App" },
  server: { errorPath: "old-webview.html" },
  plugins: {
    // The page hides the splash itself, once there is something to see.
    SplashScreen: { launchAutoHide: false, backgroundColor: LINEN },
    // The pages keep clear of the notch and the system bars themselves.
    SystemBars: { insetsHandling: "css", initialViewportFitValueHint: "cover" },
  },
};

export default config;
