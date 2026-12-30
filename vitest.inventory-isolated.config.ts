export default {
  resolve: { alias: [{ find: "@", replacement: new URL("./src", import.meta.url).pathname }] },
  test: {
    include: ["src/lib/atomic-inventory-import.test.ts", "src/lib/admin-query-failures.test.ts"],
    environment: "node",
    maxWorkers: 1,
    testTimeout: 30000,
  },
};
