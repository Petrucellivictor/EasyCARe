import { describe, expect, it } from "vitest";
import { chatDayLabel, inboxWhen, mergeMessages, messagePreview, parseQuoteMeta, type ChatMessage } from "@/lib/chat";
import { groupSlotsByDay, hasOpeningHours, minutesLabel, openStatus, proposalHoursWarning, readOpeningHours } from "@/lib/workshop-hours";
import { formatDistance, routeLinks } from "@/lib/workshop-map";
import { warrantyMessage, warrantyState, warrantyTrigger } from "@/lib/workshop-warranty";
import { workshopFilePath } from "@/lib/workshop-files";
import { readFilters } from "@/lib/workshop-search";

const msg = (o: Partial<ChatMessage>): ChatMessage => ({
  id: "a", sender_id: "u", sender_side: "customer", kind: "text", body: "oi", attachment_path: null, attachment_name: null, attachment_mime: null, meta: {},
  created_at: "2026-12-28T12:00:00Z", read_at: null, ...o,
});

describe("conversa", () => {
  it("troca a mensagem provisória pela confirmada, sem duplicar", () => {
    const out = mergeMessages([msg({ local: "sending", url: "blob:1" })], [msg({ created_at: "2026-12-28T12:00:02Z" })]);
    expect(out).toHaveLength(1);
    expect(out[0].local).toBeUndefined();
    expect(out[0].url).toBe("blob:1");
  });
  it("não volta a ser não lida quando chega uma cópia antiga", () => {
    expect(mergeMessages([msg({ read_at: "2026-12-28T12:01:00Z" })], [msg({})])[0].read_at).not.toBeNull();
  });
  it("ordena por horário mesmo com formatos de fuso diferentes", () => {
    const out = mergeMessages([msg({ id: "b", created_at: "2026-12-28T12:00:05.120Z" })], [msg({ id: "c", created_at: "2026-12-28T12:00:01.5+00:00" })]);
    expect(out.map((m) => m.id)).toEqual(["c", "b"]);
  });
  it("dias e prévias", () => {
    expect(chatDayLabel("2026-12-30", "2026-12-30")).toBe("Hoje");
    expect(chatDayLabel("2026-12-29", "2026-12-30")).toBe("Ontem");
    expect(inboxWhen("2026-12-20T12:00:00Z", new Date("2026-12-30T12:00:00Z"))).toBe("20/12");
    expect(messagePreview({ kind: "image", body: null })).toBe("Foto");
    expect(messagePreview({ kind: null, body: null })).toBe("Sem mensagens ainda");
  });
  it("cartão de orçamento só com dados completos", () => {
    expect(parseQuoteMeta({ service_order_id: "x", number: 3, items: 2, pending: 1, total_cents: 1000, pending_cents: 500 })?.total_cents).toBe(1000);
    expect(parseQuoteMeta({ number: 3 })).toBeNull();
  });
});

describe("horário de funcionamento", () => {
  const h = { mon: [["08:00", "12:00"], ["13:00", "18:00"]] as [string, string][], sat: [["08:00", "24:00"]] as [string, string][] };
  // 28/12/2026 é segunda-feira
  it("horário proposto fora do expediente só avisa", () => {
    expect(proposalHoursWarning(h, "2026-12-28T09:00", 60)).toBeNull();
    expect(proposalHoursWarning(h, "2026-12-28T17:00", 60)).toBeNull();
    expect(proposalHoursWarning(h, "2026-12-28T12:30", 60)).toMatch(/fora do expediente \(segunda: 08:00 às 12:00 e 13:00 às 18:00\)/);
    expect(proposalHoursWarning(h, "2026-12-28T03:00", 60)).toMatch(/fora do expediente/);
    expect(proposalHoursWarning(h, "2026-12-28T17:30", 60)).toMatch(/passa do fim do expediente, às 18:00/);
    expect(proposalHoursWarning(h, "2026-12-27T10:00", 60)).toMatch(/não abre neste dia \(domingo\)/);
    expect(proposalHoursWarning(h, "2027-01-02T23:00", 60)).toBeNull(); // fecha à meia-noite
    expect(proposalHoursWarning(h, "2026-12-28T13:00", 600)).toBeNull(); // serviço maior que o período começa na abertura
    expect(proposalHoursWarning({}, "2026-12-27T10:00", 60)).toBeNull();
    expect(proposalHoursWarning(h, "", 60)).toBeNull();
  });
  it("aberta, no almoço, depois de fechar", () => {
    expect(openStatus(h, new Date("2026-12-28T10:00:00-03:00"))).toEqual({ open: true, label: "Aberta até 12:00" });
    expect(openStatus(h, new Date("2026-12-28T12:30:00-03:00"))).toEqual({ open: false, label: "Fechada, abre às 13:00" });
    expect(openStatus(h, new Date("2026-12-28T20:00:00-03:00"))).toEqual({ open: false, label: "Fechada, abre sáb às 08:00" });
    expect(openStatus(h, new Date("2027-01-02T23:30:00-03:00"))?.label).toBe("Aberta até meia-noite");
    expect(openStatus({}, new Date())).toBeNull();
    expect(hasOpeningHours({ mon: [] })).toBe(false);
  });
  it("lê e valida o formulário", () => {
    const f = new FormData();
    f.set("h:mon:open", "1"); f.set("h:mon:0:a", "08:00"); f.set("h:mon:0:b", "12:00"); f.set("h:mon:1:a", "11:00"); f.set("h:mon:1:b", "18:00");
    expect(readOpeningHours(f)).toEqual({ error: "Segunda: os períodos se sobrepõem." });
    f.set("h:mon:1:a", "13:00");
    expect(readOpeningHours(f)).toEqual({ hours: { mon: [["08:00", "12:00"], ["13:00", "18:00"]] } });
    f.set("h:mon:1:b", "00:00");
    expect(readOpeningHours(f)).toEqual({ hours: { mon: [["08:00", "12:00"], ["13:00", "24:00"]] } });
    f.set("h:mon:0:b", "07:00");
    expect(readOpeningHours(f)).toHaveProperty("error");
  });
  it("agrupa vagas pelo dia de Brasília", () => {
    const g = groupSlotsByDay([{ starts_at: "2026-12-29T01:00:00+00:00", free: 1 }, { starts_at: "2026-12-29T11:00:00+00:00", free: 2 }]);
    expect([...g.keys()]).toEqual(["2026-12-28", "2026-12-29"]);
    expect(g.get("2026-12-29")?.[0].time).toBe("08:00");
  });
  it("duração", () => { expect([45, 60, 90].map(minutesLabel)).toEqual(["45 min", "1 h", "1 h 30 min"]); });
});

describe("mapa", () => {
  const base = { name: "X", latitude: null, longitude: null, street: "Rua A", number: "10", city: "São Paulo", state: "SP" };
  it("usa coordenadas quando existem e endereço quando não", () => {
    expect(routeLinks({ ...base, latitude: -23.5, longitude: -46.6 })[1].href).toBe("https://waze.com/ul?ll=-23.5%2C-46.6&navigate=yes");
    expect(routeLinks(base)[0].href).toContain("destination=Rua%20A%2C%2010");
    expect(routeLinks({ ...base, street: null })).toEqual([]);
  });
  it("distância legível", () => {
    expect(formatDistance(0.4)).toBe("400 m");
    expect(formatDistance(3.25)).toBe("3,3 km");
    expect(formatDistance(null)).toBeNull();
  });
});

describe("garantia", () => {
  const t = "2026-12-30";
  it("vence por data ou por km", () => {
    expect(warrantyState({ warranty_until: "2027-03-30", km_limit: null }, t)).toBe("active");
    expect(warrantyState({ warranty_until: "2027-01-10", km_limit: null }, t)).toBe("expiring");
    expect(warrantyState({ warranty_until: "2026-12-29", km_limit: null }, t)).toBe("expired");
    expect(warrantyState({ warranty_until: "2027-03-30", km_limit: 60000 }, t, 60000)).toBe("expired");
  });
  it("faixas de aviso de 30, 7 e 0 dias", () => {
    expect([31, 30, 8, 7, 1, 0, -1].map(warrantyTrigger)).toEqual([null, "d30", "d30", "d7", "d7", "d0", null]);
    expect(warrantyMessage({ part: "Bateria", vehicle: "Fox", until: "2026-12-30", days: 0, workshop: null }).title).toBe("Garantia vence hoje: Bateria");
  });
});

describe("arquivos e filtros", () => {
  it("caminho com três partes e nome limpo", () => { expect(workshopFilePath("chat", "id", "../foto do pneu.jpg")).toMatch(/^chat\/id\/[0-9a-f-]{36}-foto-do-pneu\.jpg$/); });
  it("ignora filtro inválido", () => { expect(readFilters({ uf: "sp", tipo: "nave", nota: "9", abertas: "1" })).toMatchObject({ uf: "SP", tipo: "", nota: "", abertas: true }); });
});
