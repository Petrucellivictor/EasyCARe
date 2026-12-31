import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearDrafts, draftKey, forgetDrafts, readDraft, writeDraft } from "@/lib/chat-draft";
import { relativeKm } from "@/lib/format";
import { reach } from "@/lib/online";
import { topGroups } from "@/lib/top-groups";
import { vehicleName, vehicleNames } from "@/lib/vehicle-name";

const strada = { make_name: "Fiat", model_name: "Strada", model_year: 2022 };

describe("nome do veículo", () => {
  it("usa a placa e, sem ela, o ano", () => {
    expect(vehicleName({ ...strada, plate: "ABC1234" })).toBe("Fiat Strada · ABC-1234");
    expect(vehicleName({ ...strada, plate: null })).toBe("Fiat Strada 2022 · sem placa");
  });
  it("nunca repete e mantém o código em qualquer ordem", () => {
    const list = [
      { ...strada, id: "aaaa1111", plate: "ABC1D23" }, { ...strada, id: "bbbb1111", plate: null }, { ...strada, id: "cccc1111", plate: null },
    ];
    const names = vehicleNames(list);
    expect(names.get("aaaa1111")).toBe("Fiat Strada · ABC1D23");
    expect(names.get("bbbb1111")).toBe("Fiat Strada 2022 · sem placa, cód. BBBB");
    expect(new Set(names.values()).size).toBe(3);
    expect(vehicleNames([...list].reverse())).toEqual(names);
  });
});

describe("maiores e outros", () => {
  const items = Array.from({ length: 60 }, (_, i) => ({ key: `v${i}`, label: "Fiat Strada", cents: i + 1 }));
  it("agrupa por chave, não por rótulo, e a soma fecha", () => {
    const g = topGroups([...items, { key: "v0", label: "Fiat Strada", cents: 500 }], 8, (n) => `Outros ${n} veículos`);
    expect(g).toHaveLength(9);
    expect(g[0]).toMatchObject({ key: "v0", cents: 501 });
    expect(g.at(-1)?.label).toBe("Outros 52 veículos");
    expect(g.reduce((a, x) => a + x.cents, 0)).toBe(1830 + 500);
  });
  it("não esconde um grupo sozinho e aceita vazio", () => {
    expect(topGroups(items.slice(0, 9), 8).some((g) => g.label.startsWith("Outros"))).toBe(false);
    expect(topGroups([])).toEqual([]);
  });
});

it("km restante sem número negativo", () => {
  expect(relativeKm(-7714)).toBe("passou 7.714 km");
  expect(relativeKm(1200)).toBe("em 1.200 km");
  expect(relativeKm(-0.3)).toBe("agora");
});

describe("navegador", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Como o sessionStorage real: as chaves guardadas são propriedades enumeráveis.
    vi.stubGlobal("sessionStorage", Object.create({
      getItem(this: Record<string, string>, k: string) { return this[k] ?? null; },
      setItem(this: Record<string, string>, k: string, v: string) { this[k] = v; },
      removeItem(this: Record<string, string>, k: string) { delete this[k]; },
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("rascunho separado por pessoa, apagado ao enviar e ao sair", () => {
    const ana = draftKey("ana", "c1"), bia = draftKey("bia", "c1");
    const unsent = [{ id: "m1", body: "oi", created_at: "2026-12-31T10:00:00.000Z" }];
    writeDraft(ana, { text: "Posso levar", unsent });
    expect(readDraft(ana)).toEqual({ text: "Posso levar", unsent });
    expect(readDraft(bia)).toBeNull();
    writeDraft(ana, { text: "", unsent: [] });
    expect(sessionStorage.getItem(ana)).toBeNull();
    writeDraft(ana, { text: "a", unsent: [] });
    sessionStorage.setItem("outra", "fica");
    clearDrafts();
    expect(Object.keys(sessionStorage)).toEqual(["outra"]);
    writeDraft(ana, { text: "a", unsent: [] }); // a tela ainda aberta não grava de novo
    expect(readDraft(ana)).toBeNull();
    vi.advanceTimersByTime(20_000);
    writeDraft(ana, { text: "b", unsent: [] });
    expect(readDraft(ana)?.text).toBe("b");
  });
  it("quem entra apaga só os rascunhos dos outros", () => {
    vi.advanceTimersByTime(20_000);
    const ana = draftKey("ana", "c1"), bia = draftKey("bia", "c1");
    for (const k of [ana, bia]) writeDraft(k, { text: "x", unsent: [] });
    sessionStorage.setItem("outra", "fica");
    forgetDrafts("bia");
    expect(Object.keys(sessionStorage).sort()).toEqual([bia, "outra"].sort());
    writeDraft(ana, { text: "x", unsent: [] });
    forgetDrafts();
    expect(Object.keys(sessionStorage)).toEqual(["outra"]);
  });
  it("conteúdo estranho não quebra a conversa", () => {
    sessionStorage.setItem("x", "{"); expect(readDraft("x")).toBeNull();
    sessionStorage.setItem("x", '{"text":1,"unsent":[{"id":1}]}'); expect(readDraft("x")).toEqual({ text: "", unsent: [] });
  });
  it("só libera a atualização com resposta de verdade", async () => {
    const net = vi.fn();
    vi.stubGlobal("fetch", net);
    vi.stubGlobal("navigator", { onLine: false });
    expect(await reach()).toBe("offline");
    expect(net).not.toHaveBeenCalled();
    vi.stubGlobal("navigator", { onLine: true });
    net.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect(await reach()).toBe("offline");
    net.mockResolvedValueOnce({ ok: true, redirected: true });
    expect(await reach()).toBe("refused");
    net.mockResolvedValueOnce({ ok: false, redirected: false });
    expect(await reach()).toBe("refused");
    net.mockResolvedValueOnce({ ok: true, redirected: false });
    expect(await reach()).toBe("ok");
  });
});
