export default {
  resolve: {
    alias: [
      {
        find: "@/integrations/supabase/client.server",
        replacement: new URL("./src/lib/proxy-isolated-client.fixture.ts", import.meta.url)
          .pathname,
      },
      { find: "@", replacement: new URL("./src", import.meta.url).pathname },
    ],
  },
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    include: ["src/lib/proxy-panel.integration.test.tsx"],
    environment: "jsdom",
    maxWorkers: 1,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
};
