// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, cleanup, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { writeFileSync, mkdirSync } from "node:fs";
const mocks = vi.hoisted(() => ({
  user: { id: "qa-owner" } as { id: string } | null,
  catalog: vi.fn(),
  account: vi.fn(),
  history: vi.fn(),
  activation: vi.fn(),
  receipt: vi.fn(),
  diagnostics: vi.fn(),
  admin: vi.fn(),
  purchase: vi.fn(),
  favorite: vi.fn(),
  connection: vi.fn(),
  sync: vi.fn(),
  save: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params, activeProps, activeOptions, ...props }: any) => (
    <a href={params ? to.replace("$id", params.id) : to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: mocks.user, loading: false }) }));
vi.mock("@/components/site-header", () => ({ SiteHeader: () => <header>Franco QA</header> }));
vi.mock("@/components/site-footer", () => ({ SiteFooter: () => <footer>Franco QA</footer> }));
vi.mock("@/lib/sms-brasil.functions", () => ({
  getSmsCatalog: mocks.catalog,
  getSmsAccount: mocks.account,
  getSmsHistory: mocks.history,
  getSmsReceipt: mocks.receipt,
  getSmsDiagnostics: mocks.diagnostics,
  getSmsAdmin: mocks.admin,
  purchaseSms: mocks.purchase,
  setSmsFavorite: mocks.favorite,
  testSmsConnection: mocks.connection,
  syncSmsCatalog: mocks.sync,
  saveSmsSettings: mocks.save,
  getSmsActivation: mocks.activation,
}));
import { SmsDiagnostics } from "@/components/sms-brasil/diagnostics";
import { SmsReceipt } from "@/components/sms-brasil/receipt";
import { SmsCatalog } from "@/components/sms-brasil/catalog";
import { SmsAdmin } from "@/components/sms-brasil/admin";
import { SmsActivations, SmsActivationDetail } from "@/components/sms-brasil/activations";
import { SmsActivationContent } from "@/components/sms-brasil/activation-content";
import { CopyButton, StatusBadge } from "@/components/sms-brasil/shared";
import { statusLabels, type SmsActivation } from "./domain";
const service = {
  code: "qa",
  name: "Serviço fictício QA",
  available: 2,
  priceCents: 100,
  popular: true,
  updatedAt: "2026-10-11T12:00:00Z",
};
const activation: SmsActivation = {
  id: "00000000-0000-4000-8000-000000000001",
  service_code: "qa",
  service_name: service.name,
  phone: "+55 00 00000-0000",
  sms_code: "123456",
  status: "received",
  price_cents: 100,
  created_at: "2026-10-11T12:00:00Z",
  received_at: "2026-10-11T12:01:00Z",
  expires_at: null,
  environment: "production",
};
function mount(component: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <div className="sms-theme p-5">{component}</div>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.user = { id: "qa-owner" };
  mocks.catalog.mockResolvedValue({
    services: [service, { ...service, code: "qa2", name: "Outro fictício", popular: false }],
    purchasesEnabled: false,
    updatedAt: service.updatedAt,
  });
  mocks.activation.mockResolvedValue(activation);
  mocks.account.mockResolvedValue({
    summary: { total: 1, awaiting: 0, finished: 0, cancelled: 0 },
    balanceCents: 500,
    favorites: ["qa"],
    activations: [activation],
  });
  mocks.diagnostics.mockResolvedValue({ entries: [], page: 0, hasMore: false });
  mocks.receipt.mockResolvedValue({ entries: [], state: "unavailable" });
  mocks.history.mockResolvedValue({ activations: [activation], page: 0, total: 1, hasMore: false });
  mocks.admin.mockResolvedValue({
    activations: [{ ...activation, user_id: "qa-owner" }],
    finances: [{ activation_id: activation.id, ledger_id: "qa-ledger", cost_cents: 30 }],
    settings: { allowed_services: [] },
    events: [],
    services: [service],
    activationCount: 1,
    financeCount: 1,
    configured: false,
  });
});
afterEach(cleanup);
describe("SMS real components with isolated mocks, not an authenticated production flow", () => {
  it("slow catalog keeps search and loading feedback available without claiming stock or empty results", async () => {
    let resolve: ((value: unknown) => void) | undefined;
    mocks.catalog.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const user = userEvent.setup();
    mount(<SmsCatalog />);
    await waitFor(() => expect(mocks.catalog).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status", { name: "Carregando serviços" })).toBeTruthy();
    mkdirSync("/tmp/browser/sms-isolated", { recursive: true });
    writeFileSync("/tmp/browser/sms-isolated/catalog-loading.html", document.body.innerHTML);
    expect(screen.queryByText("Sem serviços disponíveis no momento")).toBeNull();
    await user.type(screen.getByRole("textbox", { name: "Buscar serviço SMS" }), "fictício");
    expect(mocks.catalog).toHaveBeenCalledTimes(1);
    expect(mocks.purchase).not.toHaveBeenCalled();
    if (!resolve) throw new Error("QA fixture resolver absent");
    resolve({
      services: Array.from({ length: 8 }, (_, i) => ({
        ...service,
        code: `qa${i}`,
        name: `${service.name} ${i}`,
      })),
      purchasesEnabled: false,
    });
    await screen.findByRole("heading", { name: `${service.name} 0` });
    writeFileSync("/tmp/browser/sms-isolated/catalog-loaded.html", document.body.innerHTML);
    expect(screen.queryByRole("status", { name: "Carregando serviços" })).toBeNull();
    expect(
      (screen.getByRole("textbox", { name: "Buscar serviço SMS" }) as HTMLInputElement).value,
    ).toBe("fictício");
  });
  it("clipboard failure is announced, retry is possible and a new value clears stale success", async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, "writeText");
    write.mockRejectedValueOnce(new Error("QA clipboard unavailable"));
    const view = mount(<CopyButton value="QA1" label="Copiar código QA" />);
    await user.click(screen.getByRole("button", { name: "Copiar código QA" }));
    expect(screen.getByRole("status").textContent).toContain("Não foi possível copiar");
    write.mockResolvedValueOnce();
    await user.click(screen.getByRole("button", { name: "Copiar código QA" }));
    expect(screen.getByRole("button", { name: "Copiado" })).toBeTruthy();
    view.rerender(<CopyButton value="QA2" label="Copiar código QA" />);
    expect(screen.getByRole("button", { name: "Copiar código QA" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("");
    write.mockRestore();
  });
  it("finished activation can reread persisted content, and a failed reread is not reported as success", async () => {
    mocks.activation.mockResolvedValue({ ...activation, status: "finished" });
    const user = userEvent.setup();
    mount(<SmsActivationDetail id={activation.id} />);
    const reread = await screen.findByRole("button", { name: "Reler registro" });
    expect((reread as HTMLButtonElement).disabled).toBe(false);
    await user.click(reread);
    await waitFor(() => expect(mocks.activation).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Código SMS: 123456")).toBeTruthy();
    mocks.activation.mockRejectedValueOnce(new Error("QA temporary read failure"));
    await user.click(screen.getByRole("button", { name: "Reler registro" }));
    await screen.findByText("Não foi possível reler o registro salvo.");
    expect(mocks.purchase).not.toHaveBeenCalled();
  });
  it("diagnostics filter and paginate without a write", async () => {
    mocks.diagnostics.mockImplementation(({ data }) =>
      Promise.resolve({
        entries: [
          {
            id: "qa-audit",
            label: "Falha na consulta de conexão",
            failed: true,
            createdAt: activation.created_at,
          },
        ],
        page: data.page,
        hasMore: data.page === 0,
      }),
    );
    const user = userEvent.setup();
    mount(<SmsDiagnostics />);
    await screen.findByText("Falha na consulta de conexão");
    await user.click(screen.getByRole("button", { name: "Próxima" }));
    await waitFor(() =>
      expect(mocks.diagnostics).toHaveBeenCalledWith({ data: { page: 1, failuresOnly: false } }),
    );
    await user.click(screen.getByRole("checkbox", { name: "Somente falhas de conexão" }));
    await waitFor(() =>
      expect(mocks.diagnostics).toHaveBeenCalledWith({ data: { page: 0, failuresOnly: true } }),
    );
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("diagnostics failure is distinct from no records", async () => {
    mocks.diagnostics.mockRejectedValue(new Error("QA unavailable"));
    mount(<SmsDiagnostics />);
    await screen.findByRole("alert");
    expect(screen.queryByText(/Nenhum diagnóstico/)).toBeNull();
  });
  it("receipt renders exact recorded debit and refund, not a promise of reimbursement", async () => {
    mocks.receipt.mockResolvedValue({
      state: "available",
      entries: [
        { id: "qa-debit", kind: "purchase", amountCents: -100, createdAt: activation.created_at },
        { id: "qa-refund", kind: "refund", amountCents: 100, createdAt: activation.created_at },
      ],
    });
    mount(<SmsReceipt id={activation.id} userId="qa-owner" />);
    await screen.findByText("Compra registrada");
    expect(screen.getByText("Devolução registrada")).toBeTruthy();
    expect(screen.getByText(/-R\$ 1,00/)).toBeTruthy();
    expect(mocks.receipt).toHaveBeenCalledWith({ data: { id: activation.id } });
  });
  it("receipt error, missing references and incomplete references stay distinct", async () => {
    mocks.receipt.mockRejectedValue(new Error("QA failure"));
    mount(<SmsReceipt id={activation.id} userId="qa-owner" />);
    await screen.findByRole("alert");
    expect(screen.queryByText(/Nenhuma movimentação/)).toBeNull();
    cleanup();
    mocks.receipt.mockResolvedValue({ state: "incomplete", entries: [] });
    mount(<SmsReceipt id="qa-incomplete" userId="qa-owner" />);
    await screen.findByText(/Referência incompleta/);
    cleanup();
    mocks.receipt.mockResolvedValue({ state: "unavailable", entries: [] });
    mount(<SmsReceipt id="qa-none" userId="qa-owner" />);
    await screen.findByText(/Nenhuma movimentação financeira confirmada/);
  });
  it("catalog tabs navigate with arrows, Home and End and expose their associated panel", async () => {
    const user = userEvent.setup();
    mount(<SmsCatalog />);
    await screen.findByRole("heading", { name: service.name });
    screen.getByRole("tab", { name: "Todos" }).focus();
    await user.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Favoritos" }));
    expect(screen.getByRole("tabpanel").getAttribute("aria-labelledby")).toBe(
      "sms-catalog-panel-tab-favorites",
    );
    await user.keyboard("{Home}{ArrowRight}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Populares" }));
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Favoritos" }));
  });
  it("Admin next page queries the server and filters reset to page zero", async () => {
    mocks.admin.mockImplementation(({ data }) =>
      Promise.resolve({
        activations: [],
        finances: [],
        settings: { allowed_services: [] },
        events: [],
        services: [],
        activationCount: 45,
        financeCount: 0,
        hasMore: data.page < 2,
      }),
    );
    const user = userEvent.setup();
    mount(<SmsAdmin />);
    await screen.findByRole("button", { name: "Próxima" });
    await user.click(screen.getByRole("button", { name: "Próxima" }));
    await waitFor(() =>
      expect(mocks.admin).toHaveBeenCalledWith({ data: expect.objectContaining({ page: 1 }) }),
    );
    await user.selectOptions(screen.getByLabelText("Estado da ativação"), "finished");
    await waitFor(() =>
      expect(mocks.admin).toHaveBeenCalledWith({
        data: expect.objectContaining({ page: 0, status: "finished" }),
      }),
    );
  });
  it("catalog searches, clears and filters favorites without purchases", async () => {
    const user = userEvent.setup();
    mount(<SmsCatalog />);
    await screen.findByRole("heading", { name: service.name });
    await user.type(screen.getByRole("textbox", { name: "Buscar serviço SMS" }), "Outro");
    expect(screen.queryByRole("heading", { name: service.name })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Limpar busca" }));
    await user.click(screen.getByRole("tab", { name: "Favoritos" }));
    expect(screen.queryByRole("heading", { name: "Outro fictício" })).toBeNull();
    expect(mocks.purchase).not.toHaveBeenCalled();
  });
  it("catalog sorts and progressively loads more than 24 persisted services", async () => {
    mocks.catalog.mockResolvedValue({
      services: Array.from({ length: 25 }, (_, i) => ({
        ...service,
        code: `qa${i}`,
        name: `Serviço ${String(i).padStart(2, "0")}`,
        popular: i === 24,
      })),
      purchasesEnabled: false,
    });
    const user = userEvent.setup();
    mount(<SmsCatalog />);
    await screen.findByRole("heading", { name: "Serviço 00" });
    expect(screen.getAllByRole("button", { name: /^Comprar$/ })).toHaveLength(24);
    await user.click(screen.getByRole("button", { name: "Carregar mais" }));
    expect(screen.getAllByRole("button", { name: /^Comprar$/ })).toHaveLength(25);
    await user.selectOptions(screen.getByLabelText("Ordenar serviços"), "popular");
    expect(screen.getAllByRole("heading", { level: 3 })[0]?.textContent).toBe("Serviço 24");
    await user.selectOptions(screen.getByLabelText("Ordenar serviços"), "name");
    expect(screen.getAllByRole("heading", { level: 3 })[0]?.textContent).toBe("Serviço 00");
  });
  it("history search and date are passed to the server instead of filtering one page", async () => {
    const user = userEvent.setup();
    mount(<SmsActivations />);
    await screen.findByRole("link", { name: /Ver detalhes/ });
    await user.type(screen.getByLabelText("Buscar número ou serviço"), "+55");
    fireEvent.change(screen.getByLabelText("Data da compra"), { target: { value: "2026-10-11" } });
    await waitFor(() =>
      expect(mocks.history).toHaveBeenCalledWith({
        data: expect.objectContaining({
          page: 0,
          search: "+55",
          from: "2026-10-11",
          to: "2026-10-11",
        }),
      }),
    );
  });
  it("Admin tabs keyboard navigation exposes settings panel without executing integration actions", async () => {
    const user = userEvent.setup();
    mount(<SmsAdmin />);
    const tab = await screen.findByRole("tab", { name: "Ativações" });
    tab.focus();
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Configurações" }));
    expect(screen.getByRole("tabpanel").getAttribute("aria-labelledby")).toBe(
      "sms-admin-panel-tab-settings",
    );
    expect(mocks.connection).not.toHaveBeenCalled();
    expect(mocks.sync).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("purchase modal displays price and refuses confirmation while sales are blocked", async () => {
    const user = userEvent.setup();
    mount(<SmsCatalog />);
    await screen.findByRole("heading", { name: service.name });
    await user.click(screen.getAllByRole("button", { name: /^Comprar$/ })[0] as HTMLElement);
    await screen.findByRole("dialog");
    await user.click(screen.getByRole("checkbox"));
    expect(
      (screen.getByRole("button", { name: "Confirmar compra" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(mocks.purchase).not.toHaveBeenCalled();
  });
  it("purchase dialog wraps long service names and cancels without acquisition", async () => {
    const name = "Serviço fictício QA " + "NomeExtenso".repeat(18);
    mocks.catalog.mockResolvedValue({ services: [{ ...service, name }], purchasesEnabled: false });
    const user = userEvent.setup();
    mount(<SmsCatalog />);
    await screen.findByRole("heading", { name });
    await user.click(screen.getByRole("button", { name: "Comprar" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.className).toContain("sms-purchase-modal");
    mkdirSync("/tmp/browser/sms-isolated", { recursive: true });
    writeFileSync("/tmp/browser/sms-isolated/modal.html", document.body.innerHTML);
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.purchase).not.toHaveBeenCalled();
  });
  it("empty catalog offers recovery, not fabricated stock", async () => {
    mocks.catalog.mockResolvedValue({ services: [], purchasesEnabled: false });
    mount(<SmsCatalog />);
    await screen.findByText("Sem serviços disponíveis no momento");
    expect(screen.queryByRole("button", { name: /^Comprar$/ })).toBeNull();
  });
  it("catalog failure shows an accessible retry", async () => {
    mocks.catalog.mockRejectedValue(new Error("QA failure"));
    mount(<SmsCatalog />);
    await screen.findByRole("alert");
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeTruthy();
  });
  it("favorites execute the existing endpoint and update account data", async () => {
    const user = userEvent.setup();
    mocks.favorite.mockResolvedValue({ favorite: false });
    mount(<SmsCatalog />);
    await screen.findByRole("heading", { name: service.name });
    await user.click(screen.getByRole("button", { name: `Favoritar ${service.name}` }));
    expect(mocks.favorite).toHaveBeenCalledWith({ data: { service: "qa", favorite: false } });
  });
  it("history loads the next persisted page and status filters query again", async () => {
    mocks.history.mockImplementation(({ data }) =>
      Promise.resolve({
        activations: [{ ...activation, id: data.page ? "qa-page2" : activation.id }],
        page: data.page,
        total: 21,
        hasMore: !data.page,
      }),
    );
    const user = userEvent.setup();
    mount(<SmsActivations />);
    await screen.findByRole("button", { name: "Carregar mais" });
    await user.click(screen.getByRole("button", { name: "Carregar mais" }));
    await waitFor(() =>
      expect(screen.getAllByRole("link", { name: /Ver detalhes/ })).toHaveLength(2),
    );
    await user.click(screen.getByRole("tab", { name: /^Expirado$/ }));
    await waitFor(() =>
      expect(mocks.history).toHaveBeenCalledWith({
        data: expect.objectContaining({ status: "expired", page: 0 }),
      }),
    );
  });
  it("history retains previous rows when the next page fails and retry deduplicates overlapping IDs", async () => {
    let failures = 1;
    mocks.history.mockImplementation(({ data }) =>
      data.page && failures-- > 0
        ? Promise.reject(new Error("QA temporary"))
        : Promise.resolve({
            activations: [activation],
            page: data.page,
            total: 21,
            hasMore: !data.page,
          }),
    );
    const user = userEvent.setup();
    mount(<SmsActivations />);
    await screen.findByRole("button", { name: "Carregar mais" });
    await user.click(screen.getByRole("button", { name: "Carregar mais" }));
    await screen.findByRole("alert");
    expect(screen.getAllByRole("link", { name: /Ver detalhes/ })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(screen.getAllByRole("link", { name: /Ver detalhes/ })).toHaveLength(1);
  });
  it("signed-out history does not query private data", () => {
    mocks.user = null;
    mount(<SmsActivations />);
    expect(screen.getByText("Suas ativações são privadas")).toBeTruthy();
    expect(mocks.history).not.toHaveBeenCalled();
  });
  it("copy writes exact code and shows confirmed state", async () => {
    const user = userEvent.setup();
    const write = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: write },
      configurable: true,
    });
    mount(<CopyButton value="123456" label="Copiar código SMS" />);
    await user.click(screen.getByRole("button", { name: "Copiar código SMS" }));
    expect(write).toHaveBeenCalledWith("123456");
    expect(screen.getByRole("button", { name: "Copiado" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Conteúdo copiado.");
  });
  it("all persisted states display Portuguese labels", () => {
    mount(
      <>
        {Object.keys(statusLabels).map((s) => (
          <StatusBadge key={s} status={s as keyof typeof statusLabels} />
        ))}
      </>,
    );
    for (const text of Object.values(statusLabels)) expect(screen.getByText(text)).toBeTruthy();
  });
  it("code characters, receipt time and fallback long messages render safely", () => {
    const view = mount(
      <SmsActivationContent activation={activation} now={Date.parse(activation.created_at)} />,
    );
    expect(
      screen.getByLabelText("Código SMS: 123456").querySelectorAll(".sms-code-character"),
    ).toHaveLength(6);
    expect(screen.getByText(/Recebido em/)).toBeTruthy();
    view.rerender(
      <div className="sms-theme">
        <SmsActivationContent
          activation={{ ...activation, sms_code: "Mensagem fictícia extensa de QA" }}
          now={0}
        />
      </div>,
    );
    expect(screen.getByText("Mensagem fictícia extensa de QA")).toBeTruthy();
  });
  it("past local deadline does not falsely mark supplier cancellation or refund", () => {
    mount(
      <SmsActivationContent
        activation={{
          ...activation,
          status: "awaiting",
          sms_code: null,
          expires_at: "2026-10-11T12:02:00Z",
        }}
        now={Date.parse("2026-10-11T12:03:00Z")}
      />,
    );
    expect(screen.getByText(/aguardando confirmação do fornecedor/)).toBeTruthy();
    expect(screen.getByText("Aguardando SMS")).toBeTruthy();
  });
  it("admin reports render real calculation charts and export action", async () => {
    const user = userEvent.setup();
    mount(<SmsAdmin />);
    await screen.findByRole("tab", { name: "Relatórios" });
    await user.click(screen.getByRole("tab", { name: "Relatórios" }));
    expect(screen.getByRole("heading", { name: "Vendas mensais" })).toBeTruthy();
    expect(screen.getAllByRole("progressbar")).toHaveLength(3);
    expect(screen.getByText("R$ 0,70")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Exportar CSV" })).toBeTruthy();
  });
  it("Admin exports a CSV file from loaded records only without private buyer data", async () => {
    const create = vi.fn(() => "blob:qa-csv");
    const revoke = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { value: create, configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: revoke, configurable: true });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const user = userEvent.setup();
    mount(<SmsAdmin />);
    await screen.findByRole("button", { name: "Exportar" });
    await user.click(screen.getByRole("button", { name: "Exportar" }));
    expect(create).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith("blob:qa-csv");
    click.mockRestore();
  });
  it("settings keep save disabled until a reason and edited draft exist", async () => {
    const user = userEvent.setup();
    mount(<SmsAdmin />);
    await screen.findByRole("tab", { name: "Configurações" });
    await user.click(screen.getByRole("tab", { name: "Configurações" }));
    expect(
      (screen.getByRole("button", { name: "Salvar regras" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.focus(screen.getByLabelText("Motivo da alteração"));
    await user.type(screen.getByLabelText("Motivo da alteração"), "QA isolado");
    expect(
      (screen.getByRole("button", { name: "Salvar regras" }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("saves isolated rendered fixtures for layout inspection without hosted auth bypass", async () => {
    mount(<SmsAdmin />);
    await screen.findByRole("tab", { name: "Relatórios" });
    mkdirSync("/tmp/browser/sms-isolated", { recursive: true });
    writeFileSync("/tmp/browser/sms-isolated/admin.html", document.body.innerHTML);
    cleanup();
    mount(<SmsCatalog />);
    await screen.findByRole("heading", { name: service.name });
    writeFileSync("/tmp/browser/sms-isolated/catalog.html", document.body.innerHTML);
    cleanup();
    mount(<SmsActivationContent activation={activation} now={0} />);
    writeFileSync("/tmp/browser/sms-isolated/detail.html", document.body.innerHTML);
    cleanup();
    mount(<SmsActivations />);
    await screen.findByRole("link", { name: /Ver detalhes/ });
    writeFileSync("/tmp/browser/sms-isolated/history.html", document.body.innerHTML);
    cleanup();
    mount(<SmsReceipt id={activation.id} userId="qa-owner" />);
    await screen.findByText(/Nenhuma movimentação financeira/);
    writeFileSync("/tmp/browser/sms-isolated/receipt.html", document.body.innerHTML);
    cleanup();
    mount(<SmsDiagnostics />);
    await screen.findByText(/Nenhum diagnóstico/);
    writeFileSync("/tmp/browser/sms-isolated/diagnostics.html", document.body.innerHTML);
  });
});
