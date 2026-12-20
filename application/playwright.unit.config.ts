import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/unit",
  outputDir: "node_modules/.cache/unit-results",
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
});
