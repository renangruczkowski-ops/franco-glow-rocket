// O React Query só roda intervalos no navegador; simula um "window" mínimo antes de carregar.
vi.hoisted(() => {
  (globalThis as { window?: unknown }).window ??= globalThis;
});
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryObserver, focusManager } from "@tanstack/react-query";
import { SUPPORT_POLL_MS, supportLiveOptions } from "./support-live";

describe("atualização automática do suporte", () => {
  let client: QueryClient;
  beforeEach(() => {
    vi.useFakeTimers();
    focusManager.setFocused(true);
    client = new QueryClient();
  });
  afterEach(() => {
    client.clear();
    focusManager.setFocused(undefined);
    vi.useRealTimers();
  });

  function observe(active: boolean, fn: () => Promise<number>) {
    const observer = new QueryObserver(client, {
      queryKey: ["thread", active],
      queryFn: fn,
      ...supportLiveOptions(active),
    });
    return observer.subscribe(() => {});
  }

  it("consulta a cada 10 segundos enquanto a conversa está aberta", async () => {
    const fn = vi.fn(async () => 1);
    const stop = observe(true, fn);
    await vi.advanceTimersByTimeAsync(0);
    expect(fn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(SUPPORT_POLL_MS * 3);
    expect(fn).toHaveBeenCalledTimes(4);
    stop();
  });

  it("não consulta sozinho quando nenhuma conversa aberta está na tela", async () => {
    const fn = vi.fn(async () => 1);
    const stop = observe(false, fn);
    await vi.advanceTimersByTimeAsync(SUPPORT_POLL_MS * 3);
    expect(fn).toHaveBeenCalledTimes(1);
    stop();
  });

  it("para de consultar ao fechar/sair da conversa", async () => {
    const fn = vi.fn(async () => 1);
    const stop = observe(true, fn);
    await vi.advanceTimersByTimeAsync(SUPPORT_POLL_MS);
    const calls = fn.mock.calls.length;
    stop();
    await vi.advanceTimersByTimeAsync(SUPPORT_POLL_MS * 5);
    expect(fn).toHaveBeenCalledTimes(calls);
  });

  it("não consulta em segundo plano", () => {
    expect(supportLiveOptions(true).refetchIntervalInBackground).toBe(false);
    expect(supportLiveOptions(false).refetchInterval).toBe(false);
  });
});

describe("aba escondida", () => {
  it("pausa a atualização automática quando a aba não está visível", async () => {
    vi.useFakeTimers();
    const client = new QueryClient();
    focusManager.setFocused(false);
    const fn = vi.fn(async () => 1);
    const stop = new QueryObserver(client, {
      queryKey: ["hidden"],
      queryFn: fn,
      ...supportLiveOptions(true),
    }).subscribe(() => {});
    await vi.advanceTimersByTimeAsync(SUPPORT_POLL_MS * 3);
    expect(fn).toHaveBeenCalledTimes(1);
    stop();
    client.clear();
    focusManager.setFocused(undefined);
    vi.useRealTimers();
  });
});
