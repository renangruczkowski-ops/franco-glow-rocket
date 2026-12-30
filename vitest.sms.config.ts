// Isolated SMS tests intentionally exclude TanStack's server-function RPC transform.
export default {
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: {
    maxWorkers: 1,
    include: ["src/lib/sms-brasil/*.test.ts", "src/lib/sms-brasil/*.test.tsx"],
    environment: "node",
  },
};
