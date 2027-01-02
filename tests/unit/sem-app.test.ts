import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { nextStep } from "@/components/workshop/next-step";
import { dbErrorMessage } from "@/lib/validation";
import { answerOrigin, orderMessage, parsePublicOrder, whatsappHref, whatsappNumber } from "@/lib/walk-in";

describe("número do WhatsApp", () => {
  it.each([["(11) 91234-5678", "5511912345678"], ["1133334444", "551133334444"], ["55 11 91234-5678", "5511912345678"], ["+351 912 345 678", "351912345678"], ["4004-1234", null], ["", null], [null, null], ["011 91234", null]])("%s", (raw, out) => {
    expect(whatsappNumber(raw)).toBe(out);
  });
  it("sem número, deixa a pessoa escolher o contato", () => {
    expect(whatsappHref(null, "Olá & bem-vindo")).toBe("https://wa.me/?text=Ol%C3%A1%20%26%20bem-vindo");
  });
});

it("mensagem traz o total a aprovar só quando há item pendente", () => {
  const base = { workshop: "Oficina A", number: 7, customer: "Maria Souza", url: "https://x/os/t" };
  expect(orderMessage({ ...base, pending: [{ quantity: 2, unit_price_cents: 5000 }] }).replace(/\u00a0/g, " ")).toBe("Olá, Maria! Aqui é da Oficina A. O orçamento da OS 7 está pronto (R$ 100,00 para aprovar). Veja os itens e responda por este link: https://x/os/t");
  expect(orderMessage({ ...base, customer: null, pending: [] })).toBe("Olá! Aqui é da Oficina A. Acompanhe a OS 7 por este link: https://x/os/t");
});

it("a origem da resposta nunca se passa pelo cliente", () => {
  expect(answerOrigin({ channel: "workshop", signer_name: "Maria" })).toBe("registrado pela oficina");
  expect(answerOrigin({ channel: "link", signer_name: null })).toBe("pelo link");
});

describe("leitura da OS pública", () => {
  it("link fechado e formato inesperado são coisas diferentes", () => {
    expect(parsePublicOrder({ status: "expired" })).toEqual({ status: "expired" });
    const order_id = "11111111-1111-4111-8111-111111111111";
    expect(parsePublicOrder({ status: "claimed", order_id })).toEqual({ status: "claimed", order_id });
    expect(() => parsePublicOrder({ status: "claimed" })).toThrow();
    expect(() => parsePublicOrder({ status: "ok" })).toThrow();
    expect(() => parsePublicOrder(null)).toThrow();
  });
});

it("próximo passo do cliente sem o app não promete aviso nem conversa", () => {
  const items = [{ approval_status: "pending" as const }];
  for (const s of ["received", "awaiting_approval", "in_service", "testing"] as const) for (const list of [items, [{ approval_status: "approved" as const }], []]) for (const d of [null, "clarification_requested"] as const) {
    const n = nextStep(s, list, d, true);
    expect(n.text).not.toMatch(/recebe um aviso|é avisado|pelo app|pela conversa/);
    expect(n.link?.href).not.toBe("#conversa");
  }
});

it("todo erro novo do banco tem mensagem própria", () => {
  const generic = dbErrorMessage("ALGO_DESCONHECIDO");
  for (const c of ["WALK_IN_VEHICLE_EXISTS", "WALK_IN_DAILY_LIMIT", "WALK_IN_VEHICLE_LIMIT", "CUSTOMER_USES_APP", "CUSTOMER_IN_USE", "CUSTOMER_ERASED", "CUSTOMER_HAS_OPEN_ORDER", "ANSWER_NOTE_REQUIRED", "ANSWER_LIMIT", "SIGNER_REQUIRED", "NOTE_TOO_LONG", "LINK_IS_FOR_CUSTOMER", "LINK_CLOSED", "LINK_LIMIT", "SO_FILE_LIMIT",
    "CLAIM_IS_FOR_CUSTOMER", "CLAIM_PENDING", "CLAIM_LIMIT", "CLAIM_CLOSED", "CLAIM_NO_GARAGE", "CLAIM_VEHICLE_EXISTS", "CLAIM_VEHICLE_LIMIT", "CLAIM_LEFTOVER"]) expect(dbErrorMessage(c), c).not.toBe(generic);
});
