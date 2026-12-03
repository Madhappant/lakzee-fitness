import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.lakzeefitness.app",
  appName: "Lakzee Fitness",
  webDir: "out",
  backgroundColor: "#0A0A0C",
  server: {
    androidScheme: "https",
    iosScheme: "capacitor",
    allowNavigation: [
      "checkout.razorpay.com",
      "*.razorpay.com",
      "api.razorpay.com",
      "*.onrender.com",
    ],
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1800,
      launchAutoHide: false,
      backgroundColor: "#0A0A0C",
      androidSplashResourceName: "splash",
      androidScaleType: "CENTER_CROP",
      showSpinner: true,
      androidSpinnerStyle: "large",
      iosSpinnerStyle: "small",
      spinnerColor: "#DBA12C",
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#0A0A0C",
      overlaysWebView: true,
    },
  },
};

export default config;
