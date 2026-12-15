import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.rockstar.crm",
  appName: "Rockstar CRM",
  webDir: "dist",
  server: {
    androidScheme: "https",
  },
};

export default config;
