export default {
  resolve: { alias: [{ find: "@", replacement: new URL("./src", import.meta.url).pathname }] },
  test: {
    include: [
      "src/lib/notion-sync-price.isolated.test.ts",
      "src/lib/notion-fetch-direct.isolated.test.ts",
      "src/lib/notion-poll.isolated.test.ts",
    ],
    environment: "node",
    maxWorkers: 1,
  },
};
