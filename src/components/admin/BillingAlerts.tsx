import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveBillingAlert } from "@/app/admin/actions";
import { ActionForm } from "@/components/ui/ActionForm";
import { Card } from "@/components/ui/primitives";
import { formatBRL, formatDateTime } from "@/lib/format";
import { listBillingAlerts, type BillingAlert } from "@/lib/payments/alerts";

const TEXT: Record<BillingAlert["kind"], string> = {
  unknown_subscription: "Pagamento recebido no Asaas sem conta correspondente no EasyCARe. Procure a assinatura no painel do Asaas e devolva o valor ou fale com o cliente.",
  old_period_reversed: "Pagamento antigo estornado ou contestado depois que o cliente contratou de novo. O plano atual está pago e continua, mas os dias que vinham desse pagamento ficaram sem cobrança. Veja o caso no Asaas e decida se cobra ou se deixa como está.",
  failed: "O aviso do Asaas chegou, mas não foi possível gravar. O Asaas tenta de novo sozinho. Se continuar aqui, avise o suporte técnico.",
};

export async function BillingAlerts({ supabase }: { supabase: SupabaseClient }) {
  const alerts = await listBillingAlerts(supabase);
  if (!alerts.length) return null;
  return (
    <Card id="conferir" className="mb-5 scroll-mt-20 p-5 ring-2 ring-status-overdue/40">
      <h2 className="mb-1 text-[22px] font-bold">Pagamentos para conferir</h2>
      <ul className="divide-y divide-slate-200 text-sm">
        {alerts.map((a) => (
          <li key={a.id} className="grid gap-3 py-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
            <div>
              <div className="font-semibold">{a.amount_cents != null && <span className="num">{formatBRL(a.amount_cents)}</span>} <span className="num ml-2 text-[13px] font-normal text-slate-600">{formatDateTime(a.created_at)}</span></div>
              <p className="text-slate-600">{TEXT[a.kind]}</p>
              <p className="num text-[13px] break-all text-slate-600">Cobrança {a.gateway_payment_id ?? "não informada"} · Assinatura {a.gateway_subscription_id ?? "não informada"}</p>
            </div>
            <ActionForm action={resolveBillingAlert} submitLabel="Já conferi" variant="secondary"><input type="hidden" name="id" value={a.id} /></ActionForm>
          </li>
        ))}
      </ul>
    </Card>
  );
}
