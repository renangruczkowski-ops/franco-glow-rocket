// Default test config. Deliberately does NOT reuse vite.config.ts: the TanStack Start
// plugin rewrites createServerFn calls before vi.mock can replace them, so mocks of
// server functions were silently ignored.
// Suites that need a fixture alias, a local PostgreSQL socket or a coordinator run only
// through their dedicated vitest.*.config.ts and are excluded here.
export default {
  resolve: { alias: [{ find: "@", replacement: new URL("./src", import.meta.url).pathname }] },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    exclude: [
      "**/node_modules/**",
      "src/lib/proxy-payment-delivery.integration.test.ts",
      "src/lib/proxy-native-concurrency.test.ts",
      "src/lib/proxy-native-worker.fixture.test.ts",
      "src/lib/proxy-panel.integration.test.tsx",
    ],
    environment: "node",
    testTimeout: 30000,
    hookTimeout: 30000,
  },
};
