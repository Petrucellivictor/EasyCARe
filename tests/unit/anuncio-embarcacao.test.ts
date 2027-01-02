import { describe, expect, it } from "vitest";
import { changeType, filtersToQuery, parseDetail, parseFilters, sortLabel, verifiedText, watercraftVerificationSchema } from "@/lib/listings";

describe("anúncio de jet ski e lancha", () => {
  it("número do casco é opcional e limpo; formato estranho é recusado", () => {
    const parse = (v: unknown) => watercraftVerificationSchema.safeParse({ hull_number: v });
    expect(parse(" br-abc 1234 ").data).toEqual({ hull_number: "BRABC1234" });
    expect(parse("").data).toEqual({ hull_number: "" });
    expect(parse(null).data).toEqual({ hull_number: "" });
    expect(parse("12").success).toBe(false);
    expect(parse("A".repeat(31)).success).toBe(false);
  });
  it("trocar entre km e horas descarta o limite de uso", () => {
    const f = parseFilters({ tipo: "car", kmMax: "80.000", uf: "SP" });
    expect(filtersToQuery(f, changeType(f, "jetski"))).toBe("?tipo=jetski&uf=SP");
    expect(filtersToQuery(f, changeType(f, "van"))).toContain("kmMax=80000");
    expect(filtersToQuery(f, changeType(f, null))).toContain("kmMax=80000");
    const j = parseFilters({ tipo: "boat", kmMax: "150" });
    expect(changeType(j, null).kmMax).toBeNull();
    expect(changeType(j, "jetski")).not.toHaveProperty("kmMax");
  });
  it("textos na unidade e no órgão certos", () => {
    expect(sortLabel("km_asc", "boat")).toBe("Menos horas");
    expect(sortLabel("km_asc", null)).toBe("Menor km");
    expect(verifiedText("jetski")).toMatch(/Marinha/);
    expect(verifiedText("jetski")).not.toMatch(/RENAVAM|Detran/);
    expect(verifiedText("car")).toMatch(/Detran/);
  });
  it("aceita o detalhe do banco anterior, sem inscrição", () => {
    const vehicle = { vehicle_type: "car", make_name: "A", model_name: "B", version_name: null, manufacture_year: null, model_year: null, engine: null, fuel: null, transmission: null, category: null, color: null, current_km: 1, current_km_updated_at: "2027-01-02", plate: null };
    const d = { id: "1", status: "published", title: "t", price_cents: 1, description: null, condition: null, city: "c", state: "SP", is_verified: true, verified_at: null, is_demo: false, published_at: null, show_history: false, has_phone: false, has_whatsapp: false, has_email: false, is_own: false, photos: [], vehicle };
    expect(parseDetail(d)?.vehicle.hull_registration ?? null).toBeNull();
  });
});
