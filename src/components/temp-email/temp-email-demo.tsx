import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  AtSign,
  BadgeCheck,
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  Download,
  Inbox,
  Loader2,
  RefreshCw,
  Search,
  Send,
  Shuffle,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createDemoClient,
  createServerClient,
  type TempEmailClient,
} from "@/lib/temp-email/client";
import { nextPollDelay, type PollState } from "@/lib/temp-email/polling";
import type { TempMessageFull, TempMessageSummary } from "@/lib/temp-email/types";
import {
  closeTempInbox,
  createTempInbox,
  getTempEmailStatus,
  getTempMessage,
  listTempMessages,
  closePublicTempInbox,
  createPublicTempInbox,
  getPublicTempEmailStatus,
  getPublicTempMessage,
  listPublicTempMessages,
} from "@/lib/temp-email.functions";
import { publicTempEmailEnabled } from "@/lib/temp-email/public-access";
import { toast } from "sonner";
import { useTheme } from "@/lib/theme-context";
import { readTempMailLinkColor, tempMailDocStyle } from "@/lib/temp-email/message-doc";
import { hasNewMessage } from "@/lib/temp-email/new-message";
import { useMailSound } from "./use-mail-sound";

type Mode = "demo" | "real";

export function TempEmailDemo() {
  const statusFn = useServerFn(
    publicTempEmailEnabled ? getPublicTempEmailStatus : getTempEmailStatus,
  );
  const createFn = useServerFn(publicTempEmailEnabled ? createPublicTempInbox : createTempInbox);
  const listFn = useServerFn(publicTempEmailEnabled ? listPublicTempMessages : listTempMessages);
  const getFn = useServerFn(publicTempEmailEnabled ? getPublicTempMessage : getTempMessage);
  const closeFn = useServerFn(publicTempEmailEnabled ? closePublicTempInbox : closeTempInbox);
  const status = useQuery({
    queryKey: ["temp-email-status"],
    queryFn: () => statusFn(),
    staleTime: 60_000,
    retry: false,
  });
  const realAvailable = status.data?.ok === true;
  const demo = useMemo(() => createDemoClient(), []);
  const real = useMemo(
    () => createServerClient({ create: createFn, list: listFn, get: getFn, close: closeFn }),
    [createFn, listFn, getFn, closeFn],
  );
  const { theme } = useTheme();
  const [mode, setMode] = useState<Mode>("real");
  const restoredAddress = useRef<string | null>(null);
  const client: TempEmailClient = mode === "real" ? real : demo;
  const [address, setAddress] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [domain, setDomain] = useState("");
  const [visible, setVisible] = useState(true);
  const activeAddress = useRef<string | null>(null);
  const initialized = useRef(false);
  const listing = useRef(false);
  const seenMessages = useRef<Set<string> | null>(null);
  const sound = useMailSound();
  const [messages, setMessages] = useState<TempMessageSummary[]>([]);
  const [current, setCurrent] = useState<TempMessageFull | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<null | "create" | "list" | "open" | "close">(null);
  const [error, setError] = useState<string | null>(null);
  const [autoOn, setAutoOn] = useState(true);
  const [query, setQuery] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [nextRefreshAt, setNextRefreshAt] = useState<number | null>(null);
  const [clock, setClock] = useState(0);
  const [confirmClose, setConfirmClose] = useState(false);
  const [bodyCopied, setBodyCopied] = useState(false);
  const [, setReading] = useState(false);
  const storageKey = status.data?.ok ? `franco-mailhihi:${status.data.value.ownerId}` : null;
  const poll = useRef<PollState>({ emptyStreak: 0, lastNewAt: Date.now(), rateLimitedUntil: 0 });

  const fail = (r: { message: string; code: string; retryAfterSec?: number | undefined }) => {
    setError(r.message);
    if (r.code === "rate_limited")
      poll.current.rateLimitedUntil = Date.now() + (r.retryAfterSec ?? 60) * 1000;
  };
  const refresh = useCallback(
    async (a: string | null = address) => {
      if (!a || listing.current) return false;
      listing.current = true;
      setBusy((b) => b ?? "list");
      const r = await client.listMessages(a);
      listing.current = false;
      setBusy((b) => (b === "list" ? null : b));
      if (activeAddress.current !== a) return false;
      setLastSync(new Date());
      if (!r.ok) {
        fail(r);
        return false;
      }
      setError(null);
      const isNew = hasNewMessage(seenMessages.current, r.value);
      if (isNew) sound.play();
      seenMessages.current = new Set(r.value.map((message) => message.id));
      poll.current = {
        ...poll.current,
        emptyStreak: isNew ? 0 : poll.current.emptyStreak + 1,
        lastNewAt: isNew ? Date.now() : poll.current.lastNewAt,
      };
      setMessages((previous) =>
        r.value.map((message) => ({
          ...message,
          read: previous.some((old) => old.id === message.id && old.read),
        })),
      );
      return true;
    },
    [address, client, sound.play],
  );

  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  // Poll only the active visible workspace, and resume after returning to the tab.
  useEffect(() => {
    if (mode !== "real" || !address || !autoOn) {
      setNextRefreshAt(null);
      return;
    }
    const delay = nextPollDelay(poll.current, Date.now(), visible);
    if (delay === null) {
      setNextRefreshAt(null);
      return;
    }
    setClock(Date.now());
    setNextRefreshAt(Date.now() + delay);
    const t = setTimeout(() => {
      void refresh();
    }, delay);
    return () => clearTimeout(t);
  }, [mode, address, autoOn, visible, lastSync, refresh]);
  // Keep the seconds counter ticking continuously while a mailbox is open.
  useEffect(() => {
    if (!address) return;
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 250);
    return () => clearInterval(timer);
  }, [address]);

  const [mobileView, setMobileView] = useState<"list" | "detail">("list");
  const reset = () => {
    setMobileView("list");
    activeAddress.current = null;
    seenMessages.current = null;
    setAddress(null);
    setMessages([]);
    setCurrent(null);
    setCopied(false);
    setError(null);
    setAutoOn(true);
    setQuery("");
    setUnreadOnly(false);
    setLastSync(null);
    setConfirmClose(false);
    setReading(false);
  };
  const switchMode = (m: Mode) => {
    if (m !== mode) {
      reset();
      setMode(m);
    }
  };
  const generate = async (random = true, initialAddress?: string) => {
    if (busy) return;
    setBusy("create");
    setError(null);
    const parts = initialAddress?.split("@");
    const selectedUsername = parts?.[0] ?? username.trim().toLowerCase();
    const selectedDomain = parts?.[1] ?? domain;
    if (!random && !/^[a-z0-9._-]{1,64}$/.test(selectedUsername)) {
      setBusy(null);
      setError(
        "Digite de 1 a 64 letras, números, pontos, traços ou sublinhados no nome do e-mail.",
      );
      return;
    }
    const r = await client.createInbox({
      ...(!random ? { username: selectedUsername } : {}),
      ...(selectedDomain ? { domain: selectedDomain } : {}),
    });
    setBusy(null);
    if (!r.ok) return fail(r);
    reset();
    setAddress(r.value.address);
    activeAddress.current = r.value.address;
    const [name, host] = r.value.address.split("@");
    setUsername(name ?? "");
    setDomain(host ?? "");
    if (!publicTempEmailEnabled && storageKey && client.mode === "real")
      localStorage.setItem(storageKey, r.value.address);
    restoredAddress.current = r.value.address;
    poll.current = { emptyStreak: 0, lastNewAt: Date.now(), rateLimitedUntil: 0 };
    await refresh(r.value.address);
  };
  useEffect(() => {
    if (!realAvailable || !storageKey || initialized.current) return;
    initialized.current = true;
    if (publicTempEmailEnabled && status.data?.ok && status.data.value.inbox) {
      const saved = status.data.value.inbox.address;
      setAddress(saved);
      activeAddress.current = saved;
      const [name, host] = saved.split("@");
      setUsername(name ?? "");
      setDomain(host ?? "");
      void refresh(saved);
    } else {
      const saved = publicTempEmailEnabled ? null : localStorage.getItem(storageKey);
      if (saved) void generate(false, saved);
    }
  }, [realAvailable, storageKey]);
  const copy = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast.success("Endereço copiado");
    } catch {
      setError("Não foi possível copiar. Selecione o endereço e copie manualmente.");
    }
  };
  const addDemo = () => {
    if (address && client.addDemoMessage) {
      client.addDemoMessage(address);
      void refresh();
    }
  };
  const open = async (id: string) => {
    if (!address || busy) return;
    setBusy("open");
    setError(null);
    const r = await client.getMessage(address, id);
    setBusy(null);
    if (!r.ok) return fail(r);
    setCurrent(r.value);
    setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, read: true } : m)));
  };
  const close = async () => {
    if (!address || busy) return;
    setBusy("close");
    const r = await client.closeInbox(address);
    setBusy(null);
    if (!r.ok) return fail(r);
    if (storageKey) localStorage.removeItem(storageKey);
    reset();
    restoredAddress.current = null;
    void status.refetch();
    toast.success("Caixa encerrada");
  };
  const copyBody = async () => {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(current.body);
      setBodyCopied(true);
      setTimeout(() => setBodyCopied(false), 2000);
    } catch {
      setError("Não foi possível copiar a mensagem.");
    }
  };
  const download = () => {
    if (!current) return;
    const content = `De: ${current.from}\nPara: ${address ?? ""}\nAssunto: ${current.subject}\nData: ${fmt(current.receivedAt)}\n\n${current.body}`;
    const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "mensagem-franco.txt";
    a.click();
    URL.revokeObjectURL(url);
  };
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  const enabled = mode === "demo" || realAvailable;
  const q = query.trim().toLowerCase();
  const shown = messages.filter(
    (m) => (!unreadOnly || !m.read) && (!q || `${m.subject} ${m.from}`.toLowerCase().includes(q)),
  );

  const seconds =
    !autoOn || !visible
      ? null
      : busy === "list"
        ? null
        : nextRefreshAt
          ? Math.max(0, Math.ceil((nextRefreshAt - clock) / 1000))
          : null;
  const domains = useMemo(() => (status.data?.ok ? status.data.value.domains : []), [status.data]);
  useEffect(() => {
    if (!domain && domains[0]) setDomain(domains[0]);
  }, [domain, domains]);
  return (
    <section className="tm-hero relative overflow-hidden">
      <div className="relative z-10 mx-auto max-w-6xl px-4 pb-16 pt-10 text-center sm:pb-24 sm:pt-14">
        <div className="tm-badge-shine inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-4 py-1.5 text-sm shadow-sm">
          <Sparkles className="size-4 text-primary" />
          <span className="text-muted-foreground">
            <strong className="font-semibold text-primary">100% Gratuito</strong>
            {" • "}
            <strong className="font-semibold text-primary">Anônimo</strong>
            {" • "}
            <strong className="font-semibold text-primary">Instantâneo</strong>
          </span>
        </div>
        <h1 className="mt-6 text-4xl font-extrabold tracking-tight sm:text-6xl">
          E-mail temporário<span className="tm-title-gradient">rápido e seguro</span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-base text-muted-foreground">
          Crie uma caixa de entrada de e-mail instantaneamente — sem necessidade de cadastro, sem
          salvar dados pessoais.
        </p>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void generate(false);
          }}
          className="mx-auto mt-8 flex max-w-3xl flex-col items-stretch gap-2 rounded-2xl border border-border bg-card p-2 shadow-lg shadow-primary/5 sm:flex-row sm:items-center"
        >
          <input
            aria-label="Nome do e-mail temporário"
            data-testid="temp-address"
            value={username}
            onChange={(event) => setUsername(event.target.value.trim())}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            maxLength={64}
            placeholder="Digite seu endereço de e-mail..."
            className="h-12 min-w-0 flex-1 bg-transparent px-4 text-base text-foreground outline-none placeholder:text-muted-foreground"
          />
          <div className="hidden h-8 w-px bg-border sm:block" />
          <div className="relative w-full sm:w-56">
            <AtSign className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-primary" />
            <select
              aria-label="Selecionar domínio do e-mail"
              value={domain}
              onChange={(event) => setDomain(event.target.value)}
              disabled={!realAvailable || !!busy}
              className="tm-select h-12 w-full appearance-none rounded-xl bg-transparent pl-10 pr-9 text-base font-semibold text-primary outline-none transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring"
            >
              {!domain && <option value="">Domínio</option>}
              {domains.map((host) => (
                <option key={host} value={host}>
                  {host}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-primary" />
          </div>
          <div className="flex gap-2 sm:contents">
            <button
              type="submit"
              disabled={!enabled || !!busy || status.isLoading}
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition-all hover:bg-primary/90 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-70 sm:flex-none"
            >
              {busy === "create" ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Buscando...
                </>
              ) : (
                <>
                  <Send className="size-4" />
                  Leia o e-mail
                </>
              )}
            </button>
            <button
              type="button"
              aria-label="Gerar endereço aleatório"
              title="Gerar endereço aleatório"
              onClick={() => void generate()}
              disabled={!enabled || !!busy || status.isLoading}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-border text-foreground transition-all hover:bg-accent active:scale-[0.93] disabled:opacity-70"
            >
              <Shuffle className={`size-4 ${busy === "create" ? "animate-spin" : ""}`} />
            </button>
          </div>
        </form>
        {status.isLoading && mode === "real" && (
          <p
            role="status"
            className="mt-3 flex items-center justify-center gap-2 text-sm text-muted-foreground"
          >
            <Loader2 className="size-4 animate-spin" /> Verificando recebimento…
          </p>
        )}
        {mode === "real" && !status.isLoading && !realAvailable && (
          <div
            role="status"
            data-testid="real-unavailable"
            className="temp-mail-alert mx-auto mt-3 max-w-3xl"
          >
            <AlertTriangle className="size-4 shrink-0" />
            <span className="flex-1 text-left">
              {status.data && !status.data.ok
                ? status.data.message
                : "Não foi possível verificar o recebimento."}
            </span>
            <Button size="sm" variant="outline" onClick={() => void status.refetch()}>
              Tentar novamente
            </Button>
          </div>
        )}
        {error && (
          <div role="alert" className="temp-mail-alert mx-auto mt-3 max-w-3xl">
            <AlertTriangle className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 text-left">{error}</span>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => setError(null)}
              aria-label="Fechar aviso"
            >
              <X />
            </Button>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 sm:gap-3">
          {[
            [null, "Completamente anônimo"],
            [Zap, "Receba e-mails instantaneamente"],
            [RefreshCw, "Atualizar a cada 10 segundos"],
            [BadgeCheck, "Não é necessário cadastro."],
          ].map(([Icon, label]) => {
            const I = Icon as typeof Zap | null;
            return (
              <div
                key={label as string}
                className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-2 text-xs shadow-sm sm:px-4 sm:text-sm"
              >
                {I ? <I className="size-4 shrink-0 text-primary" /> : null}
                {label as string}
              </div>
            );
          })}
        </div>

        <div className="mt-12 flex flex-col items-center sm:mt-16">
          {address ? (
            <div className="w-full max-w-6xl">
              <div className="mb-4 flex flex-col gap-3 rounded-2xl border-l-4 border-primary bg-card/80 p-3 shadow-sm sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-bold text-primary">
                    <span className="size-1.5 animate-pulse rounded-full bg-primary" />
                    LIVE
                  </span>
                  <span
                    className="truncate font-mono text-sm font-semibold text-primary sm:text-base"
                    data-testid="mh-address"
                  >
                    {address}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={copy}
                    className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 sm:flex-none"
                  >
                    {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                    {copied ? "Copiado" : "Copiar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      reset();
                      setUsername("");
                    }}
                    className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium transition-colors hover:bg-accent sm:flex-none"
                  >
                    <ChevronLeft className="size-4" />
                    Trocar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      poll.current.lastNewAt = Date.now();
                      setAutoOn(!autoOn);
                    }}
                    aria-pressed={autoOn}
                    title={
                      autoOn
                        ? "Atualização automática ligada — clique para pausar"
                        : "Atualização pausada — clique para ligar"
                    }
                    className="flex h-9 min-w-16 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-semibold tabular-nums transition-colors hover:bg-accent"
                  >
                    <RefreshCw
                      className={`size-3.5 text-primary ${busy === "list" ? "animate-spin" : ""}`}
                    />
                    {!autoOn || !visible ? "Pausado" : seconds === null ? "…" : `${seconds}s`}
                  </button>
                  <button
                    type="button"
                    onClick={sound.toggle}
                    aria-pressed={sound.enabled}
                    aria-label={
                      sound.enabled ? "Silenciar novos e-mails" : "Ativar som de novos e-mails"
                    }
                    title={sound.enabled ? "Som ligado" : "Som desligado"}
                    className="grid size-9 place-items-center rounded-lg border border-border bg-card transition-colors hover:bg-accent"
                  >
                    {sound.enabled ? (
                      <Volume2 className="size-4" />
                    ) : (
                      <VolumeX className="size-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClose(!confirmClose)}
                    disabled={!!busy}
                    aria-label="Encerrar caixa"
                    title="Encerrar caixa"
                    className="grid size-9 place-items-center rounded-lg border border-border bg-card transition-colors hover:bg-accent"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
              {confirmClose && (
                <div className="temp-mail-close-confirm mb-4 text-left">
                  <p className="min-w-0 flex-1 text-sm">
                    Encerrar este endereço? Ele deixará de ficar disponível nesta caixa.
                  </p>
                  <Button size="sm" variant="outline" onClick={() => setConfirmClose(false)}>
                    Cancelar
                  </Button>
                  <Button size="sm" variant="destructive" onClick={close} disabled={!!busy}>
                    Encerrar
                  </Button>
                </div>
              )}

              <div className="grid w-full overflow-hidden rounded-2xl border border-border bg-card text-left shadow-sm md:grid-cols-[300px_minmax(0,1fr)]">
                <div
                  className={`${mobileView === "detail" ? "hidden md:block" : ""} border-b border-border bg-muted/40 md:border-b-0 md:border-r`}
                >
                  <div className="flex items-center justify-between border-b border-border px-4 py-3">
                    <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide">
                      <Inbox className="size-4" />
                      Caixa de entrada
                      <span className="grid min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground">
                        {messages.length}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        poll.current.lastNewAt = Date.now();
                        if (await refresh()) toast.success("Caixa atualizada");
                      }}
                      disabled={!!busy}
                      aria-label="Atualizar"
                      className="grid size-8 place-items-center rounded-lg border border-border bg-card transition-colors hover:bg-accent"
                    >
                      <RefreshCw className={`size-3.5 ${busy === "list" ? "animate-spin" : ""}`} />
                    </button>
                  </div>
                  {messages.length > 0 && (
                    <div className="flex gap-2 px-2 pt-2">
                      <label className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-border bg-card px-2 text-muted-foreground">
                        <Search className="size-3.5" />
                        <input
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder="Buscar e-mail…"
                          aria-label="Buscar e-mail"
                          className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none"
                        />
                      </label>
                      <button
                        type="button"
                        aria-pressed={unreadOnly}
                        onClick={() => setUnreadOnly(!unreadOnly)}
                        className={`h-8 rounded-lg border px-2 text-[11px] font-bold ${unreadOnly ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
                      >
                        Não lidos
                      </button>
                    </div>
                  )}
                  <div className="flex max-h-[70vh] flex-col gap-2 overflow-y-auto p-2">
                    {messages.length === 0 ? (
                      <p className="p-6 text-center text-sm text-muted-foreground">
                        Nenhum e-mail ainda.
                      </p>
                    ) : shown.length === 0 ? (
                      <p className="p-6 text-center text-sm text-muted-foreground">
                        Nenhum e-mail encontrado.
                      </p>
                    ) : (
                      shown.map((m) => {
                        const active = current?.id === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            disabled={busy === "open"}
                            onClick={() => {
                              void open(m.id);
                              setMobileView("detail");
                            }}
                            aria-pressed={active}
                            className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${active ? "border-primary bg-card shadow-sm" : "border-transparent hover:bg-card"}`}
                          >
                            <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-sm font-bold uppercase text-primary-foreground">
                              {m.from.charAt(0)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <p
                                  className={`truncate text-sm ${m.read ? "font-medium" : "font-bold"}`}
                                >
                                  {m.subject || "(sem assunto)"}
                                </p>
                                <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                                  {fmt(m.receivedAt)}
                                </span>
                              </div>
                              <p className="truncate text-xs text-muted-foreground">{m.from}</p>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
                <div className={`${mobileView === "list" ? "hidden md:block" : ""} min-w-0`}>
                  {current ? (
                    <>
                      <div className="border-b border-border px-4 py-3 sm:px-5 sm:py-4">
                        <button
                          type="button"
                          onClick={() => setMobileView("list")}
                          className="mb-3 flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground md:hidden"
                        >
                          <ChevronLeft className="size-4" />
                          Voltar para a lista
                        </button>
                        <div className="flex items-start gap-3">
                          <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary font-bold uppercase text-primary-foreground">
                            {current.from.charAt(0)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="break-words text-sm font-medium">{current.from}</p>
                            <p className="break-words text-xs text-muted-foreground">
                              Para: {address}
                            </p>
                          </div>
                          <div className="flex shrink-0 gap-1">
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={copyBody}
                              aria-label="Copiar mensagem"
                              title="Copiar mensagem"
                            >
                              {bodyCopied ? <Check /> : <Copy />}
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={download}
                              aria-label="Baixar mensagem"
                              title="Baixar mensagem"
                            >
                              <Download />
                            </Button>
                          </div>
                        </div>
                        <p className="mt-3 break-words font-semibold">
                          {current.subject || "(sem assunto)"}
                        </p>
                      </div>
                      {current.html !== undefined ? (
                        <iframe
                          title="Conteúdo do e-mail"
                          sandbox=""
                          referrerPolicy="no-referrer"
                          className="h-[60vh] min-h-[320px] w-full sm:h-[70vh] sm:min-h-[420px]"
                          srcDoc={`${tempMailDocStyle(theme, readTempMailLinkColor())}<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'">${current.html}`}
                        />
                      ) : (
                        <div className="temp-mail-message-body whitespace-pre-wrap p-6 text-sm">
                          {current.body}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="grid min-h-[420px] place-items-center p-8 text-center">
                      <div>
                        <div className="mx-auto flex size-14 items-center justify-center rounded-2xl border-2 border-dashed border-border bg-background/60 text-muted-foreground">
                          <Inbox className="size-7" />
                        </div>
                        <p className="mt-4 text-sm font-semibold">
                          {messages.length ? "Selecione um e-mail para ler" : "Caixa vazia"}
                        </p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          Os e-mails recebidos aparecem aqui automaticamente.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : busy === "create" ? (
            <>
              <div className="flex size-20 items-center justify-center rounded-3xl border-2 border-dashed border-primary/40 bg-card/60 text-primary">
                <Loader2 className="size-9 animate-spin" />
              </div>
              <p className="mt-6 text-lg font-bold">Buscando e-mails…</p>
            </>
          ) : (
            <>
              <div className="flex size-20 items-center justify-center rounded-3xl border-2 border-dashed border-border bg-card/60 text-muted-foreground">
                <Inbox className="size-9" />
              </div>
              <p className="mt-6 text-lg font-bold">Digite o nome e clique em "Ler e-mail".</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Ou pressione <Zap className="inline size-3.5 text-primary" /> para gerar um endereço
                aleatório
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
