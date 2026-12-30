import { createMiddleware } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { readViewAsUserId } from "./view-mode";
import {
  assertViewRead,
  isViewStorePath,
  requestViewId,
  VIEW_HEADER,
  VIEW_UUID,
  VIEW_READ_ONLY,
} from "./storefront-view-policy";

export const storefrontViewRequests = createMiddleware().server(async ({ next, request }) => {
  if (requestViewId(request) && !["GET", "HEAD", "OPTIONS"].includes(request.method))
    return new Response(VIEW_READ_ONLY, { status: 403 });
  return next();
});

export const storefrontViewMiddleware = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    const id = readViewAsUserId();
    return next(
      id
        ? {
            headers: {
              [VIEW_HEADER]: id,
              "x-franco-view-surface": isViewStorePath(window.location.pathname)
                ? "store"
                : "panel",
            },
          }
        : {},
    );
  })
  .server(async ({ next, serverFnMeta }) => {
    const request = getRequest();
    const id = requestViewId(request);
    if (!id) return next();
    if (!VIEW_UUID.test(id)) throw new Error("Visualização inválida.");
    assertViewRead(
      request.method,
      serverFnMeta?.name ?? "",
      request.headers.get("x-franco-view-surface") !== "panel",
    );
    setResponseHeader("cache-control", "private, no-store");
    // Public catalog reads remain public, including SSR reloads without a bearer.
    // The customer-specific reader and existing panel reader enforce Admin access themselves.
    if (
      !["getStorefrontCustomerView", "getCustomerPortalView", "getAdminIdentity"].includes(
        serverFnMeta?.name ?? "",
      )
    )
      return next();
    const bearer = request.headers.get("authorization");
    if (!bearer?.startsWith("Bearer ")) throw new Error("Acesso restrito à administração.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.auth.getUser(bearer.slice(7));
    if (result.error || !result.data.user) throw new Error("Acesso restrito à administração.");
    const { admin } = await import("@/lib/admin-command.functions");
    const claims = await supabaseAdmin.auth.getClaims(bearer.slice(7));
    if (claims.error || !claims.data) throw new Error("Acesso restrito à administração.");
    await admin({ userId: result.data.user.id, claims: claims.data.claims }, "customers:read", {
      silent: true,
    });
    return next();
  });
