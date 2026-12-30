import type { Metadata } from "next";
import { connection } from "next/server";
import { LEGAL_VERSION } from "@/lib/legal";

export const metadata: Metadata = { title: "Termos de Uso" };

export default async function TermsPage() {
  await connection(); // página gerada na visita, para receber o nonce da política de conteúdo
  return (
    <article className="prose-sm mx-auto max-w-3xl space-y-4 px-4 py-12 text-slate-700 sm:px-6">
      <h1 className="text-3xl font-extrabold text-ink">Termos de Uso</h1>
      <p className="text-xs text-slate-500">Versão {LEGAL_VERSION}. Minuta sujeita a revisão jurídica antes da operação comercial.</p>
      <h2 className="pt-4 text-lg font-bold text-ink">1. O serviço</h2>
      <p>O EasyCARe é uma plataforma de gestão de manutenção de veículos que organiza informações fornecidas pelo usuário, pelo fabricante e por oficinas, e calcula previsões de manutenção preventiva.</p>
      <h2 className="pt-4 text-lg font-bold text-ink">2. Natureza das previsões</h2>
      <p>As previsões são estimativas baseadas nos intervalos cadastrados, na quilometragem informada e na média de uso. Elas não substituem o manual do fabricante, a inspeção de um profissional habilitado, laudos técnicos ou garantias. O indicador de saúde preventiva não é laudo mecânico nem garantia de segurança.</p>
      <h2 className="pt-4 text-lg font-bold text-ink">3. Responsabilidades do usuário</h2>
      <p>O usuário é responsável pela veracidade dos dados informados, pela guarda de suas credenciais e pelo uso adequado da plataforma. Registros de manutenção não podem ser apagados, apenas anulados com justificativa, para preservar a integridade do histórico.</p>
      <h2 className="pt-4 text-lg font-bold text-ink">4. Planos e cobrança</h2>
      <p>Planos pagos são cobrados de forma recorrente por meio de intermediador de pagamentos. O EasyCARe não armazena dados de cartão. A mudança de plano não apaga dados; reduções de plano exigem que o número de veículos ativos caiba no novo limite.</p>
      <h2 className="pt-4 text-lg font-bold text-ink">5. Oficinas e classificados</h2>
      <p>Oficinas só acessam dados de veículos mediante autorização do proprietário. O histórico exibido em anúncios depende de autorização expressa e não constitui laudo de procedência.</p>
    </article>
  );
}
