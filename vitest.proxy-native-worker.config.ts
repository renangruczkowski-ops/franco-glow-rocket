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
  test: {
    include: ["src/lib/proxy-native-worker.fixture.test.ts"],
    environment: "node",
    maxWorkers: 1,
    testTimeout: 30000,
  },
};
