import { describe, expect, it } from "vitest";
import {
  filtersToQuery, filtersToRpc, historyIndicator, isValidRenavam, isValidVin, listingSchema, messageSchema, normalizePhone, parseCompareIds, parseFilters,
  replyLink, reportSchema, verificationSchema, whatsappUrl, type HistorySummary,
} from "@/lib/listings";

describe("RENAVAM e chassi", () => {
  it("confere o dígito verificador do RENAVAM", () => {
    expect(isValidRenavam("63988496200")).toBe(false);
    // 0063988496 → soma 3*0+2*0+9*6+8*3+7*9+6*8+5*8+4*4+3*9+2*6 = 284; 2840 % 11 = 2
    expect(isValidRenavam("00639884962")).toBe(true);
    expect(isValidRenavam("639884962")).toBe(true); // 9 dígitos
    expect(isValidRenavam("00639884963")).toBe(false);
    expect(isValidRenavam("00000000000")).toBe(false);
    expect(isValidRenavam("123")).toBe(false);
    expect(isValidRenavam(null)).toBe(false);
  });
  it("aceita 17 caracteres sem I, O e Q", () => {
    expect(isValidVin("9BW ZZZ377 VT004251")).toBe(true);
    expect(isValidVin("9BWZZZ377VT00425")).toBe(false);
    expect(isValidVin("9BWZZZ377VT00425O")).toBe(false);
    expect(isValidVin("1".repeat(17))).toBe(false);
  });
  it("normaliza e não repete o valor digitado na mensagem de erro", () => {
    expect(verificationSchema.parse({ renavam: "639884962", chassis: "9bwzzz377vt004251" })).toEqual({ renavam: "00639884962", chassis: "9BWZZZ377VT004251" });
    const bad = verificationSchema.safeParse({ renavam: "98765432100", chassis: "XPTO" });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(JSON.stringify(bad.error.issues)).not.toMatch(/98765432100|XPTO/);
  });
});

describe("formulário do anúncio", () => {
  const base = { title: "Onix 2021", price_cents: "R$ 65.900,00", description: " ", condition: "good", city: "Campinas", state: "SP", contact_name: "Ana", contact_phone: "+55 (11) 99999-0000", contact_email: "", contact_whatsapp: "on", show_maintenance_history: null };
  it("converte preço, telefone e opções", () => {
    expect(listingSchema.parse(base)).toMatchObject({ price_cents: 6_590_000, contact_phone: "11999990000", description: null, contact_email: null, contact_whatsapp: true, show_maintenance_history: false });
  });
  it("exige um contato e desliga WhatsApp sem telefone", () => {
    expect(listingSchema.safeParse({ ...base, contact_phone: "" }).success).toBe(false);
    expect(listingSchema.parse({ ...base, contact_phone: "", contact_email: "A@B.com" })).toMatchObject({ contact_whatsapp: false, contact_email: "a@b.com" });
  });
  it("recusa preço vazio e UF inexistente", () => {
    expect(listingSchema.safeParse({ ...base, price_cents: "" }).success).toBe(false);
    expect(listingSchema.safeParse({ ...base, state: "XX" }).success).toBe(false);
  });
  it("mensagem pede um contato para resposta", () => {
    expect(messageSchema.safeParse({ name: "Léo", reply_contact: "abc", body: "Ainda está à venda?" }).success).toBe(false);
    expect(messageSchema.safeParse({ name: "Léo", reply_contact: "(11) 98888-7777", body: "Ainda está à venda?" }).success).toBe(true);
  });
  it("denúncia por outro motivo pede detalhes", () => {
    expect(reportSchema.safeParse({ kind: "other", reason: "" }).success).toBe(false);
    expect(reportSchema.safeParse({ kind: "sold", reason: "" }).success).toBe(true);
  });
});

describe("contato", () => {
  it("telefone e links", () => {
    expect(normalizePhone("(55) 3222-1111")).toBe("5532221111"); // DDD 55 não é confundido com o país
    expect(whatsappUrl("11999990000", "Fusca & cia")).toBe("https://wa.me/5511999990000?text=Ol%C3%A1!%20Vi%20o%20an%C3%BAncio%20%22Fusca%20%26%20cia%22%20no%20EasyCARe%20e%20tenho%20interesse.");
    expect(replyLink("leo@x.com", "Fusca")?.href).toBe("mailto:leo@x.com?subject=Fusca");
    expect(replyLink("leo@x.com?cc=y@z.com", "Fusca")).toBeNull();
    expect(replyLink("11 98888 7777", "Fusca")?.href).toBe("https://wa.me/5511988887777");
    expect(replyLink("javascript:alert(1)", "x")).toBeNull();
  });
});

describe("filtros", () => {
  it("lê o endereço e ignora valores inválidos", () => {
    const f = parseFilters({ tipo: "car", q: " onix ", precoMax: "80.000", anoMin: "abc", uf: "sp", combustivel: "plasma", ordem: "price_asc", pagina: "0" });
    expect(f).toMatchObject({ tipo: "car", q: "onix", precoMax: 80000, anoMin: null, uf: "SP", combustivel: null, ordem: "price_asc", pagina: 1 });
    expect(filtersToRpc({ ...f, pagina: 3 })).toMatchObject({ p_price_max: 8_000_000, p_offset: 24, p_type: "car", p_city: null });
    expect(parseFilters({ precoMax: "R$ 80.000,00" }).precoMax).toBe(80000);
  });
  it("monta o endereço sem valores padrão", () => {
    const f = parseFilters({ q: "gol", pagina: "2" });
    expect(filtersToQuery(f)).toBe("?q=gol&pagina=2");
    expect(filtersToQuery(f, { pagina: 1, q: "" })).toBe("");
  });
  it("compara no máximo 3, sem repetir e só ids válidos", () => {
    const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    expect(parseCompareIds([id(1), id(1), "x", id(2), id(3), id(4)].join(","))).toEqual([id(1), id(2), id(3)]);
    expect(parseCompareIds(undefined)).toEqual([]);
  });
});

describe("indicador do histórico", () => {
  const h = (o: Partial<HistorySummary>): HistorySummary => ({ services: 4, preventive: 3, by_workshop: 2, via_platform: 1, first_date: "2024-01-01", last_date: "2026-10-01", largest_gap_days: 200, km_issues: 0, km_corrections: [], ...o });
  it("classifica a regularidade", () => {
    expect(historyIndicator(h({}))).toMatchObject({ level: "regular", preventiveShare: 75 });
    expect(historyIndicator(h({ largest_gap_days: 500 }))).toMatchObject({ level: "gaps", regularityText: "Maior período sem serviço registrado: 16 meses." });
    expect(historyIndicator(h({ services: 2, preventive: 2 }))).toMatchObject({ level: "few", preventiveShare: 100 });
    expect(historyIndicator(h({ services: 0, preventive: 0 }))).toMatchObject({ level: "none", preventiveShare: null });
  });
});
