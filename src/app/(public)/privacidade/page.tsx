import type { Metadata } from "next";
import { connection } from "next/server";
import { LEGAL_VERSION } from "@/lib/legal";

export const metadata: Metadata = { title: "Política de Privacidade" };

export default async function PrivacyPage() {
  await connection(); // página gerada na visita, para receber o nonce da política de conteúdo
  return (
    <article className="mx-auto max-w-3xl space-y-4 px-4 py-12 text-sm text-slate-700 sm:px-6">
      <h1 className="text-3xl font-bold text-ink">Política de Privacidade</h1>
      <p className="text-[13px] text-slate-500">Versão {LEGAL_VERSION}. Minuta alinhada à LGPD (Lei 13.709/2018), sujeita a revisão jurídica. O controlador e o encarregado (DPO) devem ser identificados antes do lançamento.</p>
      <h2 className="pt-4 text-lg font-bold text-ink">Dados tratados</h2>
      <p>Cadastro (nome, e-mail, telefone), dados dos veículos (marca, modelo, placa, quilometragem, uso), histórico de manutenção, documentos enviados, preferências de notificação e registros de acesso. RENAVAM, chassi e número do casco, quando informados para anúncios, são cifrados e nunca exibidos publicamente.</p>
      <p>Uma oficina também pode cadastrar o nome, o contato e o veículo de um cliente que não usa o EasyCARe. Outras oficinas não veem o cadastro; a equipe de suporte do EasyCARe pode consultar o veículo para dar atendimento. O pedido de correção ou remoção é feito à oficina, que apaga os dados pelo sistema.</p>
      <p>Esse cliente pode criar uma conta e pedir o veículo cadastrado. O responsável ou o gerente da oficina vê o nome e o e-mail de quem pediu e confirma. A partir daí o veículo, os agendamentos e o histórico pertencem à conta do cliente, que passa a cuidar deles, e a oficina mantém as ordens de serviço e o acesso ao veículo até o cliente retirar.</p>
      <h2 className="pt-4 text-lg font-bold text-ink">Finalidades e bases legais</h2>
      <p>Execução do contrato (planejamento e histórico de manutenção), cumprimento de obrigação legal (registros de acesso, fiscal), legítimo interesse (segurança e prevenção a fraudes) e consentimento (marketing, localização para quilometragem automática, compartilhamento de histórico em anúncios).</p>
      <h2 className="pt-4 text-lg font-bold text-ink">Compartilhamento</h2>
      <p>Com oficinas apenas mediante sua autorização; com operadores necessários ao serviço (hospedagem, e-mail, pagamentos). O banco de dados e os arquivos ficam hospedados nos Estados Unidos. Não vendemos dados. Documentos dos usuários não são usados para treinamento de inteligência artificial.</p>
      <h2 className="pt-4 text-lg font-bold text-ink">Seus direitos</h2>
      <p>Confirmação e acesso, correção, portabilidade, anonimização ou eliminação, informação sobre compartilhamentos e revogação de consentimento. Em Configurações › Privacidade você baixa seus dados e registra solicitações.</p>
      <h2 className="pt-4 text-lg font-bold text-ink">Segurança e retenção</h2>
      <p>Comunicação via HTTPS/TLS, senhas com hash forte, controle de acesso por conta no banco de dados (RLS), armazenamento privado com links temporários, verificação em duas etapas e trilha de auditoria. Dados são mantidos enquanto a conta estiver ativa e pelos prazos legais aplicáveis; incidentes seguem plano de resposta com comunicação à ANPD e aos titulares quando exigido.</p>
    </article>
  );
}
