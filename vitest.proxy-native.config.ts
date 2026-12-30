export default {
  test: {
    include: ["src/lib/proxy-native-concurrency.test.ts"],
    environment: "node",
    maxWorkers: 1,
    testTimeout: 120000,
    hookTimeout: 30000,
  },
};
