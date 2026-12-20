import { defineConfig } from "vite";
export default defineConfig({
  define: {
    "import.meta.env.VITE_BUILD_ID": JSON.stringify(
      process.env.GITHUB_SHA ?? "local",
    ),
  },
  base: "/games/songbird-in-the-shadows/",
});
