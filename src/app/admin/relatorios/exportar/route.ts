import { requireStaff } from "@/lib/auth";
import { csvMoney, csvResponse, toCsv } from "@/lib/fleet/csv";
import { financeSchema, growthSchema, parsePeriod } from "@/lib/fleet/admin-reports";
import { todayIso } from "@/lib/format";

/** Só números agregados. O papel é checado aqui e de novo no banco. */
export async function GET(request: Request) {
  const ctx = await requireStaff(["admin", "finance"]);
  const sp = new URL(request.url).searchParams;
  const months = parsePeriod(sp.get("meses"));
  const finance = sp.get("tipo") === "financeiro";
  const { data, error } = await ctx.supabase.rpc(finance ? "admin_finance_report" : "admin_growth_report", { p_months: months });
  const failed = () => Response.json({ error: "Não foi possível gerar o relatório." }, { status: 500 });
  if (error) return failed();
  if (finance) {
    const r = financeSchema.safeParse(data);
    if (!r.success) return failed();
    return csvResponse(toCsv(["Mês", "Recebido (R$)", "Pagamentos recebidos", "Vencido em aberto (R$)", "Pagamentos vencidos", "Assinaturas canceladas"], r.data.map((m) => [m.month.slice(0, 7), csvMoney(m.received_cents), m.received_count, csvMoney(m.overdue_cents), m.overdue_count, m.canceled])), `easycare-financeiro-${todayIso()}.csv`);
  }
  const r = growthSchema.safeParse(data);
  if (!r.success) return failed();
  return csvResponse(toCsv(["Mês", "Pessoas ativas", "Novas pessoas", "Novos veículos", "Novas oficinas", "Serviços registrados", "Agendamentos"], r.data.map((m) => [m.month.slice(0, 7), m.active_users, m.users, m.vehicles, m.workshops, m.records, m.appointments])), `easycare-crescimento-${todayIso()}.csv`);
}
