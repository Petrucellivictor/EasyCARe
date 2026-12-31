import { describe, expect, it } from "vitest";
import { confirmationKey, latestByOrder, planLinks, requestStatus, requestedOptions, type LinkItem, type RequestedOption } from "@/lib/workshop-requested";

const services = [{ id: "s1", name: "Óleo e filtro", catalog_id: "oil" }, { id: "s2", name: "Lavagem", catalog_id: null }];
const catalog = [{ id: "oil", name: "Óleo do motor" }, { id: "tires", name: "Pneus" }];
const item = (approval_status: LinkItem["approval_status"], catalog_id: string | null, requested_service_id: string | null = null, requested_catalog_id: string | null = null): LinkItem =>
  ({ approval_status, catalog_id, requested_service_id, requested_catalog_id });

describe("pedido do cliente na OS", () => {
  it("não repete o item do plano que o serviço já representa e mostra serviço removido", () => {
    expect(requestedOptions({ catalog_ids: ["oil", "tires"], service_ids: ["s1", "s9"] }, services, catalog).map((o) => o.label))
      .toEqual(["Óleo e filtro", "Serviço removido do cadastro", "Pneus"]);
  });
  it("aprovado reinicia, recusado não, e o resto pede confirmação", () => {
    const all = requestedOptions({ catalog_ids: ["oil", "tires"], service_ids: ["s1", "s2"] }, services, catalog);
    const [oil, wash, tires] = all;
    const status = (o: RequestedOption, items: LinkItem[], marked: string[]) => requestStatus(o, items, marked);
    expect(status(oil, [item("approved", "oil")], [])).toBe("linked");
    expect(status(oil, [item("rejected", "oil")], [])).toBe("refused");
    expect(status(oil, [item("approved", null)], [])).toBe("missing");
    expect(status(tires, [], ["tires"])).toBe("linked");
    // serviço sem item no cadastro: vale o vínculo escolhido no item do orçamento
    expect(status(wash, [item("approved", "tires", "s2")], [])).toBe("linked");
    expect(status(wash, [item("approved", null, "s2")], [])).toBe("missing");
    expect(status(wash, [item("rejected", null, "s2")], [])).toBe("refused");
    expect(confirmationKey([tires, wash])).toBe(confirmationKey([wash, tires]));
  });
  it("um item aprovado libera o mesmo item do plano recusado em outra linha", () => {
    expect(planLinks([item("rejected", "oil"), item("approved", "oil"), item("pending", "tires")])).toEqual({ approved: ["oil"], blocked: ["tires"] });
  });
  it("serviço recusado bloqueia o item do plano dele, mesmo sem vínculo na linha", () => {
    const all = requestedOptions({ catalog_ids: ["oil"], service_ids: ["s1"] }, services, catalog);
    expect(planLinks([item("rejected", null, "s1", "oil")])).toEqual({ approved: [], blocked: ["oil"] });
    expect(requestStatus(all[0], [item("rejected", null, "s1", "oil")], [])).toBe("refused");
    // linha aprovada sem item do plano não libera: o cliente não viu que ela contaria como óleo
    const both = [item("rejected", null, "s1", "oil"), item("approved", null, "s1", "oil")];
    expect(planLinks(both)).toEqual({ approved: [], blocked: ["oil"] });
    expect(requestStatus(all[0], both, [])).toBe("missing");
    expect(planLinks([item("rejected", null, "s1", "oil"), item("approved", "oil", "s1", "oil")])).toEqual({ approved: ["oil"], blocked: [] });
    expect(planLinks([item("rejected", null, "s1", "oil"), item("approved", null, "s2", "oil")]).blocked).toEqual(["oil"]);
  });
  it("mudar o cadastro do serviço depois da recusa não libera o item", () => {
    const changed = requestedOptions({ catalog_ids: ["oil"], service_ids: ["s1"] }, [{ id: "s1", name: "Óleo e filtro", catalog_id: null }], catalog);
    const items = [item("rejected", null, "s1", "oil")];
    expect(planLinks(items).blocked).toEqual(["oil"]);
    expect(changed.map((o) => requestStatus(o, items, []))).toEqual(["refused", "refused"]);
  });
  it("fica a decisão mais recente de cada OS", () => {
    const rows = [{ id: "nova", service_orders: { id: "a" } }, { id: "velha", service_orders: { id: "a" } }, { id: "b", service_orders: { id: "b" } }];
    expect(latestByOrder(rows).map((r) => r.id)).toEqual(["nova", "b"]);
  });
});
