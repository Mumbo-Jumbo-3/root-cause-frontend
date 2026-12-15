import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3576";
export default defineConfig({
  testDir: "./tests",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL,
    actionTimeout: 7000,
    contextOptions: { reducedMotion: "reduce" },
  },
  webServer: {
    command: "bun run dev --hostname 127.0.0.1 --port 3576",
    url: baseURL + "/sources",
    env: {
      PRIVY_TEST_DOUBLE: "1",
      LANGGRAPH_API_URL: "http://127.0.0.1:3577",
      NEXT_PUBLIC_PRIVY_APP_ID: "test",
      NEXT_PUBLIC_BACKEND_URL: "https://api.example.test",
    },
  },
});
