import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, FileJson } from "lucide-react";
import { getContext } from "@/lib/auth";
import { Card, PageHeader, buttonClass } from "@/components/ui/primitives";
import { API_ERRORS } from "@/lib/api/errors";
import { openApiDocument } from "@/lib/api/openapi";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Documentação da API" };

function Code({ children }: { children: string }) {
  return <pre className="num overflow-x-auto rounded-[10px] bg-rail p-4 text-[13px] leading-relaxed text-white/85" tabIndex={0}><code>{children}</code></pre>;
}

export default async function ApiDocsPage() {
  const ctx = await getContext();
  if (ctx.role !== "owner" && ctx.role !== "admin") redirect("/app/frota");
  const base = new URL("/api/v1", env.appUrl).toString();
  const doc = openApiDocument(env.appUrl);
  const ops = Object.entries(doc.paths).flatMap(([path, methods]) => Object.entries(methods as Record<string, { summary: string; description: string }>).map(([method, op]) => ({ path, method: method.toUpperCase(), ...op })));
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/app/frota/integracoes" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-sm text-slate-600 hover:text-ink"><ArrowLeft className="size-4" aria-hidden /> Integrações</Link>
      <PageHeader title="Documentação da API" description="Consulte veículos, previsões e histórico, e envie a quilometragem do seu sistema."
        actions={<a href="/api/v1/openapi.json" target="_blank" rel="noopener" className={buttonClass("secondary")}><FileJson className="size-4" aria-hidden /> Arquivo OpenAPI</a>} />
      <div className="space-y-6">
        <Card className="space-y-4 p-5 sm:p-6">
          <h2 className="text-[22px] font-bold">Como começar</h2>
          <p className="text-[15px] text-slate-600">Crie uma chave em Integrações e envie em cada chamada, no cabeçalho Authorization. Use a chave só no servidor do seu sistema, nunca em um site ou aplicativo.</p>
          <Code>{`curl ${base}/vehicles?limit=20 \\\n  -H "Authorization: Bearer ec_live_SUA_CHAVE"`}</Code>
          <p className="text-[15px] text-slate-600">As respostas trazem os dados em <code className="num text-sm">data</code>. Valores em dinheiro são inteiros, em centavos. Datas seguem o padrão ISO 8601.</p>
        </Card>
        <Card className="p-5 sm:p-6">
          <h2 className="mb-2 text-[22px] font-bold">Rotas</h2>
          <ul className="divide-y divide-slate-200">
            {ops.map((o) => (
              <li key={o.method + o.path} className="py-4">
                <p className="flex flex-wrap items-center gap-2.5"><span className={`num rounded-md px-2 py-0.5 text-[13px] font-bold ${o.method === "GET" ? "bg-brand-50 text-brand-700" : "bg-accent-50 text-accent-700"}`}>{o.method}</span><code className="num text-sm font-semibold break-all">{o.path}</code></p>
                <p className="mt-1.5 text-[15px]">{o.summary}</p><p className="text-sm text-slate-600">{o.description}</p>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="space-y-4 p-5 sm:p-6">
          <h2 className="text-[22px] font-bold">Páginas de resultados</h2>
          <p className="text-[15px] text-slate-600">Listas trazem até 100 itens por vez (<code className="num text-sm">limit</code>). Quando houver mais, a resposta inclui <code className="num text-sm">next_cursor</code>. Envie esse valor em <code className="num text-sm">cursor</code> para receber a próxima página. Na última, ele vem nulo.</p>
          <h2 className="pt-2 text-[22px] font-bold">Enviar a quilometragem</h2>
          <Code>{`curl -X POST ${base}/vehicles/ID_DO_VEICULO/odometer \\\n  -H "Authorization: Bearer ec_live_SUA_CHAVE" \\\n  -H "Content-Type: application/json" \\\n  -d '{"odometer_km": 84210}'`}</Code>
          <p className="text-[15px] text-slate-600">A quilometragem não pode diminuir nem saltar mais do que o veículo poderia ter rodado desde a última leitura. Jet ski e lancha contam horas de motor: neles, <code className="num text-sm">usage_unit</code> vem como <code className="num text-sm">hour</code> e <code className="num text-sm">odometer_km</code> recebe as horas.</p>
        </Card>
        <Card className="space-y-4 p-5 sm:p-6">
          <h2 className="text-[22px] font-bold">Rastreadores e leitores OBD-II</h2>
          <p className="text-[15px] text-slate-600">Cada aparelho tem um token próprio, criado na página do veículo em “Km automática”. Envie a leitura do painel (<code className="num text-sm">odometer_km</code>) ou a distância do trajeto (<code className="num text-sm">distance_km</code>). O cabeçalho Idempotency-Key identifica o envio: se a conexão cair, repita com a mesma chave e a km não conta duas vezes.</p>
          <Code>{`curl -X POST ${base}/telemetry \\\n  -H "Authorization: Bearer ec_tel_TOKEN_DO_APARELHO" \\\n  -H "Idempotency-Key: viagem-000123" \\\n  -H "Content-Type: application/json" \\\n  -d '{"distance_km": 18.4, "started_at": "2026-12-30T08:00:00-03:00", "ended_at": "2026-12-30T08:35:00-03:00"}'`}</Code>
        </Card>
        <Card className="p-5 sm:p-6">
          <h2 className="text-[22px] font-bold">Erros e limites</h2>
          <p className="mt-2 text-[15px] text-slate-600">Todo erro tem um código fixo em <code className="num text-sm">error.code</code>. São até 60 chamadas por minuto por chave e 30 envios por minuto por aparelho. Ao passar do limite, espere o tempo do cabeçalho Retry-After.</p>
          <div className="mt-4 overflow-x-auto" role="region" aria-label="Tabela de erros" tabIndex={0}><table className="w-full min-w-[520px] text-sm">
            <thead><tr className="border-b border-slate-200 text-left text-[13px] text-slate-600"><th className="py-2 pr-4 font-medium">HTTP</th><th className="py-2 pr-4 font-medium">Código</th><th className="py-2 font-medium">Significado</th></tr></thead>
            <tbody className="divide-y divide-slate-200">{Object.entries(API_ERRORS).sort((a, b) => a[1][0] - b[1][0]).map(([c, [st, msg]]) => <tr key={c}><td className="num py-2.5 pr-4">{st}</td><td className="num py-2.5 pr-4 text-[13px]">{c}</td><td className="py-2.5 text-slate-600">{msg}</td></tr>)}</tbody>
          </table></div>
        </Card>
      </div>
    </div>
  );
}
