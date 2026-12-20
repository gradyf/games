import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  use: {
    launchOptions: {
      executablePath: process.env.CHROMIUM,
      args: ["--enable-unsafe-swiftshader"],
    },
  },
  webServer: ["dist", "dist-test"].map((dir, i) => ({
    command: `vite preview --bypass-lock --outDir ${dir} --port ${4173 + i} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${4173 + i}/games/songbird-in-the-shadows/`,
  })),
});
