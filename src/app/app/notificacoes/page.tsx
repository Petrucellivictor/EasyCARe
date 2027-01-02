import type { Metadata } from "next";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { Bell, CalendarClock, ClipboardCheck, CreditCard, FileText, MessageSquare, ShieldCheck, Wrench, type LucideIcon } from "lucide-react";
import { getContext } from "@/lib/auth";
import { EmptyState, PageHeader } from "@/components/ui/primitives";
import { Tabs } from "@/components/ui/Tabs";
import { ActionForm } from "@/components/ui/ActionForm";
import { Pager, pageHref } from "@/components/ui/Pager";
import { formatDate, formatPlate, todayIso } from "@/lib/format";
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
interface Alert { id: string; kind: Kind; title: string; body: string; link: string | null; read_at: string | null; created_at: string; vehicles: { plate: string | null; hull_registration: string | null } | null }
type GroupId = (typeof GROUPS)[number]["id"];

const KIND_STYLE: Record<Kind, { icon: LucideIcon; tag: string; ink: string }> = {
  maintenance_due: { icon: Wrench, tag: "Manutenção", ink: "text-status-soon-ink" },
  maintenance_overdue: { icon: Wrench, tag: "Vencida", ink: "text-status-overdue-ink" },
  document_expiring: { icon: CalendarClock, tag: "Prazo", ink: "text-status-scheduled-ink" },
  warranty_expiring: { icon: ShieldCheck, tag: "Garantia", ink: "text-status-scheduled-ink" },
  appointment: { icon: CalendarClock, tag: "Agendamento", ink: "text-accent-700" },
  service_order: { icon: FileText, tag: "Ordem de serviço", ink: "text-accent-700" },
  chat: { icon: MessageSquare, tag: "Mensagem", ink: "text-accent-700" },
  billing: { icon: CreditCard, tag: "Assinatura", ink: "text-slate-700" },
  vehicle_check: { icon: ClipboardCheck, tag: "Checklist", ink: "text-status-urgent-ink" },
  system: { icon: Bell, tag: "EasyCARe", ink: "text-slate-700" },
};

const TZ = "America/Sao_Paulo";
const dayOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));
const formatTime = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
function dayLabel(day: string) {
  const ago = Math.round((Date.parse(todayIso()) - Date.parse(day)) / 86_400_000);
  return ago === 0 ? "Hoje" : ago === 1 ? "Ontem" : formatDate(day);
}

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
      const q = ctx.supabase.from("notifications").select("id, kind, title, body, link, read_at, created_at, vehicles(plate, hull_registration)", { count: "exact" });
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
  const days = [...Map.groupBy(items, (n) => dayOf(n.created_at))];

  return (
    <>
      <PageHeader title="Alertas" description="Manutenção, prazos de documentos, oficina e conta. Ajuste canais e antecedência em Configurações."
        actions={unread > 0 ? <ActionForm action={markAllRead} submitLabel="Marcar todos como lidos" variant="secondary" /> : undefined} />
      <Tabs label="Filtrar alertas" active={group.id} items={GROUPS.map((g) => ({ key: g.id, label: g.label, href: g.id === "todos" ? "/app/notificacoes" : `/app/notificacoes?aba=${g.id}`, count: unreadIn(g.id) }))} />
      {items.length === 0 ? (
        <EmptyState icon={<Bell className="size-6" />} title={group.kinds ? `Nenhum alerta de ${group.label.toLowerCase()}` : "Nenhum alerta"}
          description="Você recebe avisos antes do vencimento da manutenção (por data e por km), dos prazos dos documentos e quando a oficina atualizar seus serviços." />
      ) : (
        <div className="space-y-6">
          {days.map(([day, list]) => (
            <section key={day} aria-label={dayLabel(day)}>
              <h2 className="mb-2 text-[19px] font-bold first-letter:uppercase">{dayLabel(day)}</h2>
              <ul className="card divide-y divide-slate-200 overflow-hidden">
                {list.map((n) => {
                  const st = KIND_STYLE[n.kind] ?? KIND_STYLE.system;
                  const Icon = st.icon;
                  return (
                    <li key={n.id}>
                      <Link href={`/app/notificacoes/abrir?id=${n.id}`} prefetch={false} className={`relative flex items-start gap-4 px-5 py-4 transition-colors hover:bg-slate-50 focus-visible:-outline-offset-2 ${n.read_at ? "" : "before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-accent-500"}`}>
                        <Icon className={`mt-0.5 size-5 shrink-0 ${st.ink}`} aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className={`block text-base ${n.read_at ? "font-medium" : "font-bold"}`}>{n.title}</span>
                          <span className="mt-0.5 block text-[15px] text-slate-600">{n.body}</span>
                          <span className="mt-1 block text-sm text-slate-600">{st.tag}{n.vehicles?.hull_registration && <> · inscrição <span className="num font-semibold">{n.vehicles.hull_registration}</span></>}{n.vehicles?.plate && <> · placa <span className="num font-semibold">{formatPlate(n.vehicles.plate)}</span></>}</span>
                        </span>
                        <span className="num shrink-0 text-sm text-slate-600">{formatTime(n.created_at)}</span>
                        {!n.read_at && <span className="sr-only">Não lido</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
      <Pager {...list} size={PAGE} href={(n) => pageHref("/app/notificacoes", { aba: group.id === "todos" ? undefined : group.id }, n)} />
    </>
  );
}
