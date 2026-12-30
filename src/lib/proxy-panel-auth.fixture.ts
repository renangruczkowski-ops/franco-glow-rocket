// Test-only authentication stand-in. No tokens, hosted Auth or browser storage.
export const panelSession = { userId: null as string | null, client: null as object | null };
export const fixtureAuth = Symbol("isolated-auth");
export function fixtureServerFn() {
  let validation = (d: unknown) => d;
  let protectedCall = false;
  const builder = {
    middleware(items: unknown[]) {
      protectedCall = items.includes(fixtureAuth);
      return builder;
    },
    inputValidator(fn: (d: unknown) => unknown) {
      validation = fn;
      return builder;
    },
    handler(fn: (args: unknown) => unknown) {
      return async (args?: { data?: unknown }) => {
        if (protectedCall && (!panelSession.userId || !panelSession.client))
          throw new Error("Unauthorized");
        return fn({
          data: validation(args?.data),
          context: {
            userId: panelSession.userId,
            supabase: panelSession.client,
            claims: { aal: "aal1" },
          },
        });
      };
    },
  };
  return builder;
}
