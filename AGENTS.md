<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->
- Proxy QA: blocked network/local PostgreSQL/fake auth; staged SQL needs approval. Dormant admissions wrap Proxy purchases; rollout/pause need approval and converged instances. Lifecycle stays separate from delivery.
- Section visibility/order live in public.section_visibility (server-only reads, no browser policy/grant — hides editor ids; writes only via setSectionVisibility/setSectionOrder with content:write + audit); SectionGate in __root blocks hidden routes for non-admins; dashboard.* syncs customer_menu_items.active; public menus apply sort_order via CSS order from useSectionVisibility().orderOf.
- Sandbox expiration requires managed cron authentication and shares the existing minute callback; the legacy unsigned arming trigger is retired to avoid duplicate jobs.
- Notion verification requires a Super Admin-issued one-shot setup URL expiring in 15 minutes; legacy pending tokens cannot activate and active connections are never replaced.
- Legacy /bms-notion redirects to /bms-com-gastos; the external catalog uses useSiteLinks().bmsNotionPublic on the native storefront, independent of Notion synchronization — preserves old URLs without a duplicate embedded page.

- Storefront: safe storefront_catalog RPC; staleTime 0 + Admin invalidation prevents stale visibility/cost leaks.
- Editorial Top groups use optional products.attributes.top validated by product-tops.ts through storefrontMetaSchema, displayed in the Admin list and sorted by selectBestSellers; only persisted manual assignments determine badges/groups — no positional or demonstrative assignment and no hosted schema changes.
- Visual price simulations use ProductPrice only, gated by DEV or MODE=development to cover compiled previews while excluding production; never mutate catalog/cart/payment prices.
- Home carousel: home_hero_banners, public active reads, writes via home-banners.functions (requireContentAdmin+audit); promotional_banners members only.
- Home uses responsive WebP matched to immutable artwork URLs; only selected slides load, rotation waits for load, and public queries hydrate before render (src/lib/AGENTS.md) — avoids delayed products without overriding Admin edits.
- Auth: translateAuthError hides email existence; auth-destination + router keep same-tab sessions; ignore stale initialization; SectionGate retries identity errors without granting access.
- AccountAccessGate renders children when no user is identified so public SSR never waits for browser auth; private shells retain session guards, identified accounts remain gated on pending/error/blocked status, and server-function account enforcement stays unchanged — preserves public rendering without releasing restricted accounts.
- Support ticket writes: column-scoped grants + JWT-aware update trigger; service-role Admin writes bypass the customer guard — clients can't edit internal ticket fields.
- Public-schema tables must not grant TRUNCATE to anon/authenticated; RLS does not govern TRUNCATE, so maintenance stays restricted to the service role.

- Visibility is `visible`, distinct from purchasable `active`; catalog, RLS private.product_is_public and order_items trigger enforce it — no hidden purchases/listings.
- Asaas charges require ASAAS_CHARGES_ENABLED="true"; confirmations re-read Asaas. Bounded wake/drain recovery uses private scheduler config + managed cron auth; ambiguous payment timestamps require review — prevents forged credit and premature release.
- Wallet credits only enter wallet_ledger through private functions that set `franco.ledger_origin` (approve_wallet_topup, admin_adjust_wallet); a trigger freezes the account and raises a security_alert on any credit without origin or balance mismatch, and the ledger is immutable — prevents injected balance.
- Provider-confirmed wallet top-ups go to `awaiting_review`; release needs a finance_approvers member with AAL2, dual approval above finance_controls threshold — keeps beta wallet under manual control.
- BMs store: bm_stock status/asset_type/details drive the catalog; public reads published+visible only; separate BM cart re-priced server-side — keeps BMs out of the hidden product cart.
- DailyOffers uses the explicit selection in src/lib/daily-offers.ts, with no identity check, so clients and visitors see the same list; it reuses public catalog rows without price/flag mutations. Released to the live site by owner authorization on 28/10 (preview-only gate removed from stock-burn.tsx).
- Offer carousel controls persist as one validated public site_settings JSON value through the existing content:write/audited saveSetting; Admin draft preview and storefront share OfferConveyor, and changing movement never changes visibility — allows later deployed code to read saved controls without releasing Admin-only offers.

- Proxy routes (/proxy, /dashboard/proxy*) force data-theme=dark via isProxyPath in theme-context and themeInitScript without writing franco-theme — keeps a dark Proxy identity while preserving the user's saved theme.
- Customer QA purchases use payQaTestOrder → qa_customer_test_order_service (service_role only, "[TESTE]" products, sandbox env) then pix_confirm_order_service — tests delivery without real charges.
- site_settings payments.pix_checkout_mode (all/admin/off; setPixCheckoutMode, finance:write+audit) controls checkout; SICOOB_CHECKOUT_ENABLED only fallback. Reserve at creation; expired/removed cobs use pix_cancel_order_service. Webhook strips /pix from ?t, failures return 503; confirmed new orders retry original units via sicoob_retry_digital_delivery_service — no historical repair or double stock use.
- Production purchases/top-ups call assertPurchaseIdentity (identity.server.ts) server-side; PJ data lives in customer_identity (owner read, service-role writes, audited) — digit validation is never presented as identity verification.
- Product registration edits catalog data only, with optional sections collapsed; inventory counts are preserved rather than edited there. Delivery format has a separate dialog and save action for existing products; lots remain in Inventory — keeps catalog registration independent of unit configuration and stock operations. Category never auto-applies a format model.
- src/components and src/lib have their own AGENTS.md; read them before changing files there.
- MailHiHi temporary e-mail is released to every visitor (owner authorized 01/11): visitors use separate MailHiHi functions with a sealed HttpOnly mailbox cookie and address-bound reads, staff keep the role-checked Admin functions; fixed-origin server calls, live-domain validation and dormant other providers stay as they are — no mailbox is shared between a visitor and a staff account, and no hosted setting changes.
- Inventory and internal batch management reuse BatchRemoveDialog and the same authenticated deletion functions — keeps impact confirmation identical across both screens.
- Whole-batch deletion (src/lib/batch-removal.ts) and product deletion (src/lib/product-deletion.ts) are allowed even with history after an explicit extra confirmation: deliveries are detached (inventory_item_id null, payload kept), old reservations/movements/units/batches removed, order_items keep their snapshot with product_id set null by FK; only active reservations or pending deliveries block — owner wants test items deletable without losing buyer access or finance history.
- Product-specific buyer guidance uses the owned order item's product_id from the existing customer portal; it never changes parsing or applies formats — keeps presentation scoped without delivery mutations.
- Signup username rule lives in src/components/AGENTS.md (handle_new_user sanitization).
- Revenue (Financeiro and Admin dashboard) is computed only via src/lib/finance-metrics.ts (production, payment_status confirmed, not cancelled, no test marks, refunds subtracted; real-data.server.ts excludes staff/QA/test-named accounts and test products; courtesy orders excluded, also in finance_summary_service) — keeps both screens identical and avoids the old 'paid' status bug.
- Any product that receives an inventory batch/unit is forced to delivery_type digital_stock by DB trigger (ensure_product_digital_stock); new products default to digital_stock — manual products skip reservation/auto-delivery and left paid orders stuck.
- Proxy PIX expiry runs in the per-minute asaas-expire cron (no-PIX orders >3 min cancelled; Asaas/Sicoob PIX re-read before cancel) only for orders created after PROXY_EXPIRY_CUTOFF (src/lib/proxy-expiry.ts) — older orders need owner-authorized cleanup.
- Product reviews/questions: tables product_reviews/product_questions written only via product-feedback.functions (service role after auth; DB triggers enforce purchase eligibility, pending-first status and 5 questions/day); public reads expose only approved/published rows with abbreviated names — prevents fake reviews and PII leaks.
- Admin customer view retains the Admin session in a named iframe; storefront uses public catalog plus allowlisted customer inputs. Global view middleware rejects writes/private reads; header and same-origin view referrer preserve read-only navigation without impersonation.
- Catalog default sort and recommendations put manual Tops first in ascending order (compareByTopThenHighlight in src/lib/catalog.ts) — Tops must always appear in sequence.
- Admin optional supplier/Notion sections hide only on confirmed access denial; query failures use QueryErrorState with retry and never become empty data — preserves authorization without concealing outages.
- Mail.tm Admin test stores encrypted sessions and shared permits only in its dedicated service-only tables; provider activation is separate from schema preparation — keeps commercial records untouched and prevents preparation from making external calls.
- Mail.tm aggregate reservations retain at most eight entries for five seconds; transport consumes a one-shot permit within four seconds measured before its RPC, with a synchronous final dispatch check and no automatic renewal — tolerates database latency while preserving eight dispatches per second across instances. Restore the old server deadline before reducing the database window during rollback.
- Imported from francocontingencia/franco-rocket-glow; status in .lovable/migrate-external-project/ledger.json; original SQL in supabase/migrations and drizzle-source there.
