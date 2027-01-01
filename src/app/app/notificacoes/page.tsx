import { ScrollNav } from "@/components/ui/ScrollNav";
import type { Metadata } from "next";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { Bell, CalendarClock, ClipboardCheck, CreditCard, FileText, MessageSquare, ShieldCheck, Wrench, type LucideIcon } from "lucide-react";
import { getContext } from "@/lib/auth";
import { EmptyState, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Pager, pageHref } from "@/components/ui/Pager";
import { formatDateTime, formatPlate } from "@/lib/format";
import { fetchPage } from "@/lib/paginate";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Alertas" };

type Kind = "maintenance_due" | "maintenance_overdue" | "warranty_expiring" | "document_expiring" | "appointment" | "chat" | "service_order" | "billing" | "system" | "vehicle_check";
const GROUPS = [
  { id: "todos", label: "Todos", kinds: null },
  { id: "manutencao", label: "Manutenção", kinds: ["maintenance_due", "maintenance_overdue", "vehicle_check"] },
  { id: "documentos", label: "Documentos", kinds: ["document_expiring", "warranty_expiring"] },
  { id: "oficina", label: "Oficina", kinds: ["appointment", "service_order", "chat"] },
  { id: "conta", label: "Conta", kinds: ["billing", "system"] },
] as const satisfies readonly { id: string; label: string; kinds: readonly Kind[] | null }[];
const COUNTED = GROUPS.filter((g) => g.kinds !== null);
const PAGE = 50;
interface Alert { id: string; kind: Kind; title: string; body: string; link: string | null; read_at: string | null; created_at: string; vehicles: { plate: string | null } | null }
type GroupId = (typeof GROUPS)[number]["id"];

const KIND_STYLE: Record<Kind, { icon: LucideIcon; tag: string; cls: string }> = {
  maintenance_due: { icon: Wrench, tag: "Manutenção", cls: "bg-status-soon/15 text-status-soon-ink" },
  maintenance_overdue: { icon: Wrench, tag: "Vencida", cls: "bg-status-overdue/12 text-status-overdue-ink" },
  document_expiring: { icon: CalendarClock, tag: "Prazo", cls: "bg-status-scheduled/12 text-status-scheduled-ink" },
  warranty_expiring: { icon: ShieldCheck, tag: "Garantia", cls: "bg-status-scheduled/12 text-status-scheduled-ink" },
  appointment: { icon: CalendarClock, tag: "Agendamento", cls: "bg-accent-50 text-accent-700" },
  service_order: { icon: FileText, tag: "Ordem de serviço", cls: "bg-accent-50 text-accent-700" },
  chat: { icon: MessageSquare, tag: "Mensagem", cls: "bg-accent-50 text-accent-700" },
  billing: { icon: CreditCard, tag: "Assinatura", cls: "bg-slate-100 text-slate-700" },
  vehicle_check: { icon: ClipboardCheck, tag: "Checklist", cls: "bg-status-urgent/12 text-status-urgent-ink" },
  system: { icon: Bell, tag: "EasyCARe", cls: "bg-slate-100 text-slate-700" },
};

async function markAllRead(): Promise<{ error?: string } | undefined> {
  "use server";
  const ctx = await getContext();
  const { error } = await ctx.supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", ctx.user.id).is("read_at", null);
  if (error) return { error: "Não foi possível marcar os avisos como lidos. Tente de novo." };
  revalidatePath("/app", "layout");
  return undefined;
}

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ aba?: string; p?: string }> }) {
  const { aba, p } = single(await searchParams);
  const group = GROUPS.find((g) => g.id === aba) ?? GROUPS[0];
  const ctx = await getContext();
  // Os números das abas vêm contados do banco: contar a lista carregada escondia o que passava do limite.
  const [list, counts] = await Promise.all([
    fetchPage<Alert>(p, PAGE, (from, to) => {
      const q = ctx.supabase.from("notifications").select("id, kind, title, body, link, read_at, created_at, vehicles(plate)", { count: "exact" });
      return (group.kinds ? q.in("kind", [...group.kinds]) : q).order("created_at", { ascending: false }).order("id").range(from, to).returns<Alert[]>();
    }),
    Promise.all(COUNTED.map(async (g) => {
      const { count } = await ctx.supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null).in("kind", [...g.kinds]);
      return [g.id, count ?? 0] as const;
    })),
  ]);
  const items = list.rows;
  const unread = counts.reduce((a, [, n]) => a + n, 0);
  const unreadIn = (id: GroupId) => (id === "todos" ? unread : counts.find(([g]) => g === id)?.[1] ?? 0);
  const active = (id: GroupId) => id === group.id;

  return (
    <>
      <PageHeader title="Alertas" description="Manutenção, prazos de documentos, oficina e conta. Ajuste canais e antecedência em Configurações."
        actions={unread > 0 ? <ActionForm action={markAllRead} submitLabel="Marcar todos como lidos" variant="secondary" /> : undefined} />
      <ScrollNav label="Filtrar alertas" activeKey={group.id} className="-mx-4 mb-5 px-4 sm:mx-0 sm:px-0">
        <div className="inline-flex gap-1 rounded-[16px] bg-brand-100 p-1 dark:bg-slate-100">
          {GROUPS.map((g) => {
            const n = unreadIn(g.id);
            return (
              <Link key={g.id} href={g.id === "todos" ? "/app/notificacoes" : `/app/notificacoes?aba=${g.id}`} aria-current={active(g.id) ? "page" : undefined}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-[12px] px-3.5 text-sm font-semibold whitespace-nowrap transition-[background-color,color,box-shadow] duration-200 ${active(g.id) ? "bg-panel text-ink shadow-sm" : "text-slate-600 hover:text-ink"}`}>
                {g.label}
                {n > 0 && <span className="num min-w-5 rounded-full bg-accent-500 px-1.5 text-center text-[11px] leading-5 font-bold text-brand-950">{n > 99 ? "99+" : n}</span>}
              </Link>
            );
          })}
        </div>
      </ScrollNav>
      {items.length === 0 ? (
        <EmptyState icon={<Bell className="size-6" />} title={group.kinds ? `Nenhum alerta de ${group.label.toLowerCase()}` : "Nenhum alerta"}
          description="Você recebe avisos antes do vencimento da manutenção (por data e por km), dos prazos dos documentos e quando a oficina atualizar seus serviços." />
      ) : (
        <ul className="stagger space-y-2.5">
          {items.map((n) => {
            const st = KIND_STYLE[n.kind] ?? KIND_STYLE.system;
            const Icon = st.icon;
            return (
              <li key={n.id}>
                <Link href={`/app/notificacoes/abrir?id=${n.id}`} prefetch={false}
                  className={`card card-hover flex items-start gap-3 p-4 ${n.read_at ? "opacity-80" : ""}`}>
                  <span className={`grid size-11 shrink-0 place-items-center rounded-[14px] ${st.cls}`}><Icon className="size-5" aria-hidden /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-bold tracking-[0.04em] uppercase">
                      <span className={st.cls.split(" ").find((c) => c.startsWith("text-"))}>{st.tag}</span>
                      <span className="num font-medium tracking-normal text-slate-500 normal-case">{formatDateTime(n.created_at)}</span>
                    </div>
                    <div className="mt-0.5 font-bold">{n.title}</div>
                    <p className="mt-0.5 text-sm text-slate-600">{n.body}</p>
                    {n.vehicles?.plate && <p className="mt-1 text-xs text-slate-500">Placa <span className="num">{formatPlate(n.vehicles.plate)}</span></p>}
                  </div>
                  {!n.read_at && <span className="mt-2 size-2.5 shrink-0 rounded-full bg-accent-500" role="img" aria-label="Não lido" />}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Pager {...list} size={PAGE} href={(n) => pageHref("/app/notificacoes", { aba: group.id === "todos" ? undefined : group.id }, n)} />
    </>
  );
}
