// Only the isolated Vitest configuration aliases the hosted client to this file.
let client: object | null = null;
export function setIsolatedClient(value: object) {
  client = value;
}
export const supabaseAdmin = new Proxy(
  {},
  {
    get(_target, property) {
      if (!client) throw new Error("Isolated client not initialized");
      const value: unknown = Reflect.get(client, property);
      return typeof value === "function" ? value.bind(client) : value;
    },
  },
);
