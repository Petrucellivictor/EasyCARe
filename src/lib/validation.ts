import { z } from "zod";
import { parseHours, parseKm, parseQuantity, parseWhole, type FieldNumber } from "@/lib/form-numbers";
import type { VehicleType } from "@/lib/types";
import { isWatercraft } from "@/lib/usage";

/** Campo numérico de formulário num esquema: usa as regras de form-numbers (vazio é nulo, inválido é erro). */
const formNumber = (parse: (raw: string) => FieldNumber) =>
  z.unknown().optional().transform((v, ctx) => {
    const n = parse(v == null ? "" : String(v));
    if (n.error) { ctx.addIssue({ code: "custom", message: n.error }); return z.NEVER; }
    return n.value;
  });
/** Inteiro opcional. "1.5" é erro, nunca 15; "10.000" é dez mil. */
export const optionalInt = (min: number, max: number, msg: string) => formNumber((v) => {
  const n = parseWhole(v, { max, invalid: msg });
  return n.value !== null && n.value < min ? { value: null, error: msg } : n;
});
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null), z.string().max(max).nullable());

export const VEHICLE_TYPES = ["car", "motorcycle", "pickup", "van", "truck", "bus", "jetski", "boat", "other"] as const;
export const FUEL_TYPES = ["gasoline", "ethanol", "flex", "diesel", "cng", "electric", "hybrid", "other"] as const;
export const TRANSMISSIONS = ["manual", "automatic", "automated", "cvt", "dct", "other"] as const;

/** Placa antiga (ABC1234) ou Mercosul (ABC1D23). */
export function normalizePlate(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const p = v.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return p === "" ? null : p;
}

/** Inscrição da embarcação como está no documento: maiúsculas e sem espaços sobrando. */
export function normalizeHull(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const h = v.toUpperCase().replace(/\s+/g, " ").trim();
  return h === "" ? null : h;
}

const vehicleFields = z
  .object({
    vehicle_type: z.enum(VEHICLE_TYPES, { error: "Selecione o tipo de veículo." }),
    make_name: z.string().trim().min(1, "Informe a marca.").max(60),
    model_name: z.string().trim().min(1, "Informe o modelo.").max(80),
    version_name: optionalText(120),
    manufacture_year: optionalInt(1900, 2100, "Ano de fabricação inválido."),
    model_year: optionalInt(1900, 2101, "Ano/modelo inválido."),
    engine: optionalText(60),
    fuel: z.preprocess((v) => (v === "" ? null : v), z.enum(FUEL_TYPES).nullable()),
    transmission: z.preprocess((v) => (v === "" ? null : v), z.enum(TRANSMISSIONS).nullable()),
    category: optionalText(60),
    plate: z.preprocess(normalizePlate, z.string().regex(/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/, "Placa inválida (use ABC1234 ou ABC1D23).").nullable()),
    hull_registration: z.preprocess(normalizeHull, z.string().min(3, "A inscrição tem de 3 a 20 caracteres.").max(20, "A inscrição tem de 3 a 20 caracteres.").nullable()),
    color: optionalText(40),
    current_km: z.unknown(),
    weekly_km_avg: z.unknown(),
    usage_type: z.enum(["urban", "highway", "mixed"]),
    severe_usage: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
    severe_conditions: z.array(z.string().max(120)).max(20),
    notes: optionalText(2000),
  })
  .refine((v) => v.model_year == null || v.manufacture_year == null || (v.model_year >= v.manufacture_year && v.model_year <= v.manufacture_year + 1), {
    message: "O ano/modelo deve ser igual ou um ano após o ano de fabricação.",
    path: ["model_year"],
  });

const KM_USE = z.object({
  current_km: formNumber((v) => parseKm(v, { required: "Informe a quilometragem." })).pipe(z.number()),
  weekly_km_avg: optionalInt(0, 50_000, "Média semanal inválida."),
});
const HOUR_USE = z.object({
  current_km: formNumber((v) => parseHours(v, { required: "Informe as horas de motor." })).pipe(z.number()),
  weekly_km_avg: optionalInt(0, 168, "Média semanal inválida. Uma semana tem 168 horas."),
});

/** Placa só em veículo terrestre e inscrição só em embarcação: o campo que não é do tipo é descartado, não vira erro. */
export const vehicleSchema = z
  .preprocess((v) => {
    if (typeof v !== "object" || v === null || !("vehicle_type" in v)) return v;
    return v.vehicle_type === "jetski" || v.vehicle_type === "boat" ? { ...v, plate: null } : { ...v, hull_registration: null };
  }, vehicleFields)
  .transform((v, ctx) => {
    const use = (isWatercraft(v.vehicle_type) ? HOUR_USE : KM_USE).safeParse(v);
    if (use.success) return { ...v, ...use.data };
    for (const i of use.error.issues) ctx.addIssue({ code: "custom", message: i.message, path: i.path });
    return z.NEVER;
  });

export const specsSchema = z.object({
  oil_capacity_l: formNumber((v) => parseQuantity(v, { max: 99, decimals: 3 })),
  oil_spec: optionalText(120),
  oil_filter: optionalText(120),
  spark_plug_spec: optionalText(120),
  fuel_system: optionalText(120),
  cooling_system: optionalText(120),
  transmission_spec: optionalText(160),
  belts_components: optionalText(300),
  tire_size_front: optionalText(40),
  tire_size_rear: optionalText(40),
  tire_pressure_front: optionalText(40),
  tire_pressure_rear: optionalText(40),
  battery_capacity_kwh: formNumber((v) => parseQuantity(v, { max: 2000, decimals: 2 })),
  charge_connector: optionalText(120),
  electric_range_km: optionalInt(1, 5000, "Autonomia inválida. Informe de 1 a 5.000 km."),
  propeller_spec: optionalText(160),
  source_reference: optionalText(200),
});

export const intervalSchema = z
  .object({
    km_interval: optionalInt(1, 2_000_000, "Intervalo de uso inválido."),
    months_interval: optionalInt(1, 240, "Intervalo em meses inválido."),
    severe_km_interval: optionalInt(1, 2_000_000, "Intervalo severo de uso inválido."),
    severe_months_interval: optionalInt(1, 240, "Intervalo severo em meses inválido."),
    technical_notes: optionalText(1000),
  })
  .refine((v) => v.km_interval != null || v.months_interval != null, { message: "Informe o intervalo por uso (km ou horas de motor), em meses ou ambos." });

export const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"] as const;
export const MAX_FILE_BYTES = 15 * 1024 * 1024;

export function validateUpload(file: File): string | null {
  if (!ALLOWED_MIME.includes(file.type as (typeof ALLOWED_MIME)[number])) return `Formato não permitido: ${file.name}. Use JPG, PNG, WEBP, HEIC ou PDF.`;
  if (file.size > MAX_FILE_BYTES) return `Arquivo acima de 15 MB: ${file.name}.`;
  if (file.size === 0) return `Arquivo vazio: ${file.name}.`;
  return null;
}

export function safeFileName(name: string): string {
  const base = name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-");
  return base.slice(-80) || "arquivo";
}

const ASK_MANAGER_H = "peça ao gestor da conta para corrigir as horas de motor.";
/** As mesmas recusas de leitura, para jet ski e lancha. `undefined` quando a mensagem não fala da medida. */
function hoursMessage(m: string, canCorrect?: boolean): string | undefined {
  const fix = canCorrect === false ? ASK_MANAGER_H : "use Corrigir horas de motor na página do veículo.";
  if (m.includes("KM_DECREASE")) return canCorrect === undefined ? HOURS_LOWER : `${HOURS_LOWER} Se as últimas é que estão erradas, ${fix}`;
  if (m.includes("KM_IMPLAUSIBLE_WORKSHOP")) return "Estas horas de motor estão muito acima das últimas registradas. Confira o painel. Se estiverem certas, peça ao cliente para atualizar as horas no app.";
  if (m.includes("KM_IMPLAUSIBLE")) return `Estas horas de motor estão muito acima das últimas registradas. Confira o número no painel. Se as últimas é que estavam erradas, ${fix}`;
  if (m.includes("KM_UNCHANGED")) return "Estas já são as horas de motor registradas.";
  if (m.includes("KM_INVALID")) return "Informe horas de motor válidas.";
  if (m.includes("KM_TOO_HIGH")) return "As horas de motor podem ter no máximo 100.000 h.";
  if (m.includes("FUEL_KM_ORDER")) return "As horas de motor não combinam com os outros abastecimentos (devem ser mais que as do abastecimento anterior e menos que as do seguinte).";
  return undefined;
}
const HOURS_LOWER = "As horas informadas são menos que as últimas registradas.";

const KM_LOWER = "A quilometragem informada é menor que a última registrada.";
const ASK_MANAGER = "peça ao gestor da conta para corrigir a quilometragem.";
/** Recusa por km menor que a última. `canCorrect` indefinido: não se sabe se a pessoa pode corrigir. */
export function kmLowerMessage(canCorrect?: boolean, type?: VehicleType): string {
  if (type && isWatercraft(type)) return hoursMessage("KM_DECREASE", canCorrect)!;
  if (canCorrect === undefined) return KM_LOWER;
  return `${KM_LOWER} Se a última é que está errada, ${canCorrect ? "use Corrigir quilometragem na página do veículo." : ASK_MANAGER}`;
}

/** Traduz erros de regra de negócio vindos do banco. `canCorrectKm` muda a orientação das recusas de quilometragem. */
export function dbErrorMessage(message: string | undefined, opts: { canCorrectKm?: boolean; type?: VehicleType } = {}): string {
  const m = message ?? "";
  const hours = opts.type && isWatercraft(opts.type) ? hoursMessage(m, opts.canCorrectKm) : undefined;
  if (hours) return hours;
  if (m.includes("PLAN_VEHICLE_LIMIT")) return "Seu plano atingiu o limite de veículos ativos. Mude de plano em Assinatura ou arquive um veículo.";
  if (m.includes("PLAN_STORAGE_LIMIT")) return "A cota de armazenamento do seu plano foi atingida.";
  if (m.includes("PLAN_DOWNGRADE_BLOCKED")) return "Não é possível mudar para um plano com menos veículos do que os ativos. Arquive veículos antes.";
  if (m.includes("KM_DECREASE")) return kmLowerMessage(opts.canCorrectKm);
  if (opts.canCorrectKm === false && /KM_IMPLAUSIBLE(?!_WORKSHOP)/.test(m)) {
    return `Esta quilometragem está muito acima da última registrada. Confira o número no painel. Se a última é que estava errada, ${ASK_MANAGER}`;
  }
  if (m.includes("FUTURE_DATE")) return "A data do serviço não pode estar no futuro.";
  if (m.includes("uq_vehicles_org_plate") || m.includes("duplicate key") && m.includes("plate")) return "Já existe um veículo ativo com esta placa.";
  if (m.includes("uq_vehicles_org_hull")) return "Já existe uma embarcação ativa com esta inscrição.";
  const known: [string, string][] = [
    ["UPLOAD_NOT_AVAILABLE", "O envio dos arquivos expirou ou já foi usado. Clique em enviar de novo para mandar os arquivos outra vez."],
    ["UPLOAD_LIMIT", "Você enviou arquivos demais em pouco tempo. Tente de novo em algumas horas ou envie arquivos menores."],
    ["UPLOAD_TOTAL", "Os arquivos somam mais de 30 MB. Envie menos arquivos por vez."],
    ["UPLOAD_SIZE", "Cada arquivo pode ter até 15 MB e não pode estar vazio."],
    ["UPLOAD_TYPE", "Formato não permitido. Use JPG, PNG, WEBP, HEIC ou PDF."],
    ["UPLOAD_INVALID", "Não foi possível preparar o envio dos arquivos. Envie no máximo 40 por vez."],
    ["MFA_REQUIRED", "Confirme o código da verificação em duas etapas para continuar. Saia e entre de novo."],
    ["KM_IMPLAUSIBLE_WORKSHOP", "Esta quilometragem está muito acima da última registrada. Confira o painel. Se estiver certa, peça ao cliente para atualizar a quilometragem no app."],
    ["KM_IMPLAUSIBLE", "Esta quilometragem está muito acima da última registrada. Confira o número no painel. Se a última é que estava errada, use Corrigir quilometragem na página do veículo."],
    ["WALK_IN_VEHICLE_EXISTS", "Já existe um cliente da oficina com esta placa ou inscrição. Procure em Clientes."],
    ["PART_NOT_ENOUGH", "A saída passa do que há na prateleira. Se o número estiver errado, registre uma contagem."],
    ["PART_QUANTITY", "Informe uma quantidade válida, maior que zero."],
    ["PART_MOVE_REPEATED", "Esta movimentação já foi registrada. Atualize a página para ver o saldo."],
    ["PART_RESERVED_CHANGED", "Uma peça foi separada para OS depois que você abriu a página. Atualize a página e registre a contagem de novo."],
    ["PART_INSTALLED", "Passa do total de peças separadas para OS aberta."],
    ["PART_OF_OTHER_WORKSHOP", "Esta peça não está ativa no estoque desta oficina. Atualize a página."],
    ["PAYMENT_NOTHING_APPROVED", "Ainda não há item aprovado nesta OS. Registre o pagamento depois da resposta do cliente."],
    ["PAYMENT_OVER_BALANCE", "O valor passa do que falta receber nesta OS. Confira o saldo."],
    ["REFUND_OVER_PAID", "A devolução passa do que foi recebido nesta OS."],
    ["PAYMENT_HAS_REFUND", "Parte deste pagamento já foi devolvida. Anule primeiro a devolução."],
    ["PAYMENT_REPEATED", "Este pagamento já foi registrado. Atualize a página para ver o saldo."],
    ["PAYMENT_ORDER_CANCELED", "Esta OS foi cancelada e não recebe pagamentos."],
    ["PAYMENT_AMOUNT", "Informe um valor maior que zero."],
    ["PAYMENT_DATE", "A data do pagamento não pode estar no futuro nem ser de mais de 30 dias antes da abertura da OS."],
    ["PAYMENT_ALREADY_VOIDED", "Este registro já foi anulado. Atualize a página."],
    ["PAYMENT_VOID_REASON", "Escolha o motivo da anulação."],
    ["WALK_IN_DAILY_LIMIT", "A oficina chegou ao limite de 150 cadastros em 24 horas. Tente de novo amanhã."],
    ["WALK_IN_VEHICLE_LIMIT", "Este cliente já tem 50 veículos ativos nesta oficina."],
    ["CUSTOMER_USES_APP", "Este cliente usa o EasyCARe. Quem decide e altera os dados é ele, pela própria conta."],
    ["CUSTOMER_ERASED", "Os dados deste cliente foram removidos. Para atender de novo, faça um cadastro novo."],
    ["CUSTOMER_IN_USE", "Este cliente tem veículos cadastrados. Use Remover dados na página dele."],
    ["CUSTOMER_HAS_OPEN_ORDER", "Há uma OS aberta ou um horário marcado para este cliente. Encerre antes de remover os dados."],
    ["ANSWER_NOTE_REQUIRED", "Conte como o cliente respondeu (mínimo 5 letras)."],
    ["ANSWER_LIMIT", "Muitas respostas em pouco tempo. Fale direto com a oficina."],
    ["SIGNER_REQUIRED", "Escreva seu nome para responder."],
    ["NOTE_TOO_LONG", "A mensagem pode ter até 1.000 letras."],
    ["CLAIM_IS_FOR_CUSTOMER", "Este link é do cliente. Quem trabalha na oficina não pode pedir o veículo por ele."],
    ["CLAIM_PENDING", "Já existe um pedido esperando a resposta da oficina. Fale com ela para saber mais."],
    ["CLAIM_LIMIT", "Muitos pedidos em 24 horas. Tente de novo amanhã ou fale direto com a oficina."],
    ["CLAIM_CLOSED", "Este pedido já foi respondido ou não existe mais. Atualize a página."],
    ["CLAIM_NO_GARAGE", "A conta que fez o pedido não tem uma garagem pessoal para receber o veículo. Nada foi mudado."],
    ["CLAIM_VEHICLE_EXISTS", "O cliente já tem na própria conta um veículo ativo com a mesma placa ou inscrição. Nada foi mudado. Peça que ele arquive esse veículo e confirme de novo."],
    ["CLAIM_VEHICLE_LIMIT", "O plano do cliente não tem espaço para os veículos deste cadastro. Nada foi mudado. Peça que ele mude de plano ou arquive um veículo e confirme de novo."],
    ["CLAIM_LEFTOVER", "Este cadastro tem um registro que não pode mudar de conta. Nada foi mudado. Fale com o suporte do EasyCARe."],
    ["LINK_IS_FOR_CUSTOMER", "Este link é do cliente. Para registrar a resposta dele, use a OS no painel da oficina."],
    ["LINK_CLOSED", "Este link não vale mais. Peça um novo à oficina."],
    ["LINK_LIMIT", "Muitos links criados hoje para esta OS. Use um dos que já enviou."],
    ["SO_FILE_LIMIT", "Cada OS guarda até 60 arquivos."],
    ["USAGE_UNIT_LOCKED", "Carro conta quilômetros, e jet ski e lancha contam horas de motor, então a leitura já registrada não serve para o outro tipo. Arquive este cadastro e crie outro com o tipo certo."],
    ["HOURS_TOO_HIGH", "As horas de motor podem ter no máximo 100.000 h."],
    ["TELEMETRY_WATERCRAFT", "A quilometragem automática não serve para jet ski e lancha, que contam horas de motor."],
    ["vehicles_identificacao_por_tipo", "Placa é só para veículo terrestre e inscrição, só para jet ski e lancha."],
    ["KM_TOO_HIGH", "A quilometragem pode ter no máximo 5.000.000 km."],
    ["KM_UNCHANGED", "Esta já é a quilometragem registrada."],
    ["KM_INVALID", "Informe uma quilometragem válida."],
    ["READING_IN_FUTURE", "A data da leitura não pode estar no futuro."],
    ["LISTING_KM_LOCKED", "Este veículo tem um anúncio em análise, publicado ou pausado. Remova o anúncio antes de corrigir a quilometragem."],
    ["QUOTE_CHANGED", "A oficina mudou o orçamento depois que você abriu esta página. Nada foi decidido. Confira os itens e o total atualizados e envie de novo."],
    ["PLAN_ITEM_NOT_APPROVED", "Um item recusado ou ainda não aprovado pelo cliente não pode ser marcado no plano. Recarregue a página e confira."],
    ["UNLINKED_REQUESTS", "Um pedido do cliente ficou sem vínculo com o plano. Confira a lista e confirme antes de entregar."],
    ["REQUESTED_SERVICE_INVALID", "Este serviço não faz parte do pedido do cliente. Recarregue a página."],
    ["SO_IMMUTABLE", "Os dados de entrada da OS não podem ser alterados."],
    ["APPOINTMENT_TIME_CHANGED", "Para mudar o horário, proponha um novo e espere o cliente aceitar."],
    ["APPOINTMENT_PROPOSAL_CHANGED", "A oficina mudou o horário proposto. Nada foi confirmado. Confira o novo horário e responda de novo."],
    ["ALREADY_MEMBER", "Esta pessoa já faz parte da equipe."],
    ["INVITE_LIMIT", "A oficina já tem 20 convites pendentes. Cancele um antes de convidar outra pessoa."],
    ["uq_ws_invite_pending", "Já existe um convite pendente para este e-mail."],
    ["ORG_LIMIT", "Você já tem 3 contas gratuitas além da pessoal. Assine um plano em uma delas para criar outra."],
    ["WORKSHOP_LIMIT", "Você já tem 3 oficinas aguardando aprovação. Espere a análise para cadastrar outra."],
    ["AI_USER_DAILY_LIMIT", "Você já usou suas 10 consultas de hoje, somando todas as contas. O limite volta a zerar à meia-noite."],
    ["REVIEW_OWN_WORKSHOP", "Quem trabalha na oficina não pode avaliar o próprio atendimento."],
    ["FILE_PATH_INVALID", "Não foi possível guardar este arquivo. Escolha o arquivo de novo."],
    ["REFUND_ALREADY_REQUESTED", "Já existe uma devolução pedida para este pagamento."],
    ["REFUND_NOT_ALLOWED", "Este pagamento não está mais na lista de devolução. Recarregue a página."],
    ["REFUND_AMOUNT_CHANGED", "O valor do pagamento mudou. Recarregue a página e confira antes de devolver."],
    ["REFUND_METHOD_UNSUPPORTED", "Esta forma de pagamento não pode ser devolvida por aqui. Use o painel do Asaas."],
    ["REFUND_NOT_RECEIVED", "O dinheiro ainda não entrou na conta Asaas. Espere o recebimento para devolver."],
    ["REFUND_REASON_REQUIRED", "Informe o motivo (mínimo 5 caracteres)."],
    ["GRANT_IMMUTABLE", "Autorizações não podem ser editadas. Revogue e crie uma nova."],
    ["ACCOUNT_HAS_MEMBERS", "Esta pessoa é titular de uma conta com outras pessoas. Peça para remover os membros antes da exclusão."],
    ["ACCOUNT_ALREADY_DELETED", "Esta conta já foi excluída."],
    ["ACCOUNT_IS_STAFF", "Retire o papel da pessoa na equipe antes de excluir a conta."],
    ["ACCOUNT_NOT_FOUND", "Conta não encontrada."],
    ["SUBSCRIPTION_ACTIVE", "Há uma assinatura paga ativa. Cancele a cobrança antes da exclusão."],
    ["WORKSHOP_HAS_TEAM", "Esta pessoa é responsável por uma oficina com equipe e sem gerente. É preciso ter um gerente para assumir."],
    ["DSR_DELETION_ONLY_BY_SYSTEM", "Para concluir este pedido, use a opção que exclui a conta."],
    ["DSR_CONTACT_REQUIRED", "Responda ao titular pelo e-mail dele e marque o contato como feito antes de excluir a conta."],
    ["DSR_CONTACT_INVALID", "O contato já foi marcado ou este pedido não é de exclusão. Recarregue a página."],
    ["DSR_CLOSED", "Este pedido já foi respondido. Recarregue a página."],
    ["DSR_RESPONSE_TOO_LONG", "A resposta pode ter até 4.000 caracteres."],
    ["WORKSHOP_NOT_FOUND", "Oficina não encontrada. Recarregue a página."],
    ["REQUEST_INVALID", "Este pedido já foi encerrado ou não é de exclusão."],
    ["VEHICLE_ARCHIVED", "O veículo está arquivado. Reative o veículo antes."],
    ["CANNOT_CHANGE_OWN_ROLE", "Você não pode alterar o seu próprio nível de acesso."],
    ["LAST_SUPER_ADMIN", "A plataforma precisa de pelo menos um super administrador."],
    ["REVIEW_IMMUTABLE", "Avaliações não podem ser editadas, apenas ocultadas ou exibidas."],
    ["PLAN_NOT_FOUND", "Plano não encontrado ou inativo."],
    ["FUEL_KM_ORDER", "A quilometragem não combina com os outros abastecimentos (deve ser maior que a do abastecimento anterior e menor que a do seguinte)."],
    ["CHECKLIST_INVALID", "Checklist inválido. Recarregue a página e tente de novo."],
    ["CHECKLIST_EMPTY", "Marque pelo menos um item como verificado."],
    ["SHARE_EXPIRY_INVALID", "A validade do link precisa ficar entre 1 hora e 180 dias."],
    ["SHARE_LIMIT", "Este veículo já tem 5 links ativos. Revogue um antes de criar outro."],
    ["SHARE_IMMUTABLE", "Links não podem ser editados. Revogue e crie um novo."],
    ["FUEL_IMMUTABLE", "Abastecimentos não podem ser editados. Anule com o motivo e lance de novo."],
    ["uq_deadline_open_kind", "Este veículo já tem um prazo aberto desse tipo. Conclua ou cancele o atual antes de criar outro."],
    ["DEADLINE_CLOSED", "Este prazo já foi concluído ou cancelado e não pode mais ser alterado."],
    ["NEXT_DUE_BEFORE_CURRENT", "A próxima data precisa ser depois do vencimento atual."],
    ["DOCUMENT_NOT_FOUND", "Documento não encontrado neste veículo."],
    ["RENEWAL_INVALID", "Só é possível renovar um prazo concluído deste veículo."],
    ["PLAN_MEMBER_LIMIT", "O plano desta conta não permite mais pessoas. Mude de plano em Assinatura."],
    ["INVITE_NOT_FOUND", "Convite não encontrado."],
    ["INVITE_USED", "Este convite já foi utilizado."],
    ["INVITE_EXPIRED", "Este convite expirou. Peça um novo convite."],
    ["INVITE_EMAIL_MISMATCH", "Este convite foi enviado para outro e-mail. Entre com o e-mail convidado."],
    ["uq_invite_pending", "Já existe um convite pendente para este e-mail."],
    ["INVALID_EMAIL", "E-mail inválido."],
    ["WORKSHOP_OWNER_LOCKED", "O responsável pela oficina não pode ser removido ou rebaixado."],
    ["WORKSHOP_NOT_AVAILABLE", "Esta oficina ainda não está aprovada para receber agendamentos."],
    ["APPOINTMENT_PENDING_LIMIT", "Este veículo já tem 3 pedidos sem resposta nesta oficina. Aguarde a resposta ou cancele um deles em Agendamentos."],
    ["APPOINTMENT_DAILY_LIMIT", "Você chegou ao limite de pedidos de agendamento em 24 horas. Tente de novo mais tarde ou fale com a oficina por telefone."],
    ["DSR_ALREADY_OPEN", "Você já tem um pedido deste tipo em aberto. Responderemos por ele. Para outro assunto, escolha outro tipo."],
    ["APPOINTMENT_DESCRIPTION_TOO_LONG", "Descreva o problema em até 2.000 caracteres."],
    ["DSR_IMMUTABLE", "O que a pessoa pediu e a data do pedido não podem ser alterados."],
    ["DSR_DETAILS_TOO_LONG", "Escreva os detalhes em até 2.000 caracteres."],
    ["APPOINTMENT_IN_PAST", "Escolha uma data e hora futuras."],
    ["APPOINTMENT_PROPOSAL_REQUIRED", "Informe uma data e hora futuras para a proposta."],
    ["APPOINTMENT_INVALID_TRANSITION", "Esta ação não é permitida no status atual do agendamento."],
    ["NO_VEHICLE_GRANT", "O proprietário ainda não autorizou esta oficina a acessar o veículo."],
    ["APPOINTMENT_MISMATCH", "O agendamento não corresponde a este veículo ou não está confirmado."],
    ["SO_PENDING_APPROVAL", "Há itens aguardando aprovação do cliente. Nenhum serviço pode ser executado sem aprovação."],
    ["SO_NO_PENDING_ITEMS", "Não há itens aguardando aprovação."],
    ["SO_NOTHING_APPROVED", "Nenhum item foi aprovado pelo cliente."],
    ["SO_DELIVER_VIA_FUNCTION", "Use o formulário de entrega para concluir a OS."],
    ["SO_NOT_FINISHED", "Conclua o serviço antes de entregar o veículo."],
    ["SO_CLOSED", "Esta OS já foi encerrada."],
    ["ITEM_LOCKED", "Itens já decididos pelo cliente não podem ser alterados."],
    ["APPROVAL_REQUIRES_CUSTOMER", "Somente o cliente pode aprovar o orçamento."],
    ["NOTE_REQUIRED", "Escreva sua dúvida para a oficina."],
    ["DISCOUNT_LOCKED", "O cliente já aprovou o orçamento com este desconto. Ele só pode aumentar."],
    ["CHECKLIST_CHANGED", "A oficina mudou o checklist depois que você abriu esta página. Nada foi confirmado. Confira os itens atualizados e confirme de novo."],
    ["CHECKLIST_LOCKED", "Checklist já confirmado pelo cliente não pode ser alterado."],
    ["CHAT_CLOSED", "Esta conversa foi encerrada com o cancelamento do atendimento."],
    ["CHAT_EMPTY", "Escreva a mensagem."],
    ["CHAT_RATE_LIMIT", "Muitas mensagens em pouco tempo. Espere um minuto e tente de novo."],
    ["CHAT_ATTACHMENT_INVALID", "Não foi possível anexar este arquivo."],
    ["QUOTE_EMPTY", "Adicione itens ao orçamento antes de enviar na conversa."],
    ["SLOT_UNAVAILABLE", "Este horário acabou de ficar indisponível. Escolha outro."],
    ["SLOT_FULL", "A oficina já atingiu o limite de atendimentos simultâneos nesse horário. Proponha outro horário ou aumente as vagas em Dados da oficina."],
    ["SERVICE_INVALID", "Um dos serviços escolhidos não está mais disponível nesta oficina."],
    ["APPOINTMENT_PHOTO_LIMIT", "Envie no máximo 5 fotos."],
    ["CHECKLIST_PHOTO_LIMIT", "Envie no máximo 8 fotos gerais por checklist."],
    ["WORKSHOP_PHOTO_LIMIT", "A galeria aceita até 12 fotos."],
    ["WARRANTY_FILE_LIMIT", "Cada garantia aceita até 6 arquivos."],
    ["opening_hours_valid", "Revise os horários: o fim precisa ser depois do início e os períodos não podem se sobrepor."],
    ["REVIEW_NOT_ALLOWED", "Só é possível avaliar após a entrega do veículo."],
    // Classificados
    ["uq_listing_active_vehicle", "Este veículo já tem um anúncio ativo. Abra o anúncio atual em Meus anúncios."],
    ["uq_report_open", "Você já denunciou este anúncio e a denúncia está em análise."],
    ["LISTING_CONTACT_REQUIRED", "Informe um telefone ou e-mail de contato no anúncio."],
    ["LISTING_INVALID_TRANSITION", "Esta ação não é permitida na situação atual do anúncio."],
    ["LISTING_CLOSED", "Este anúncio já foi encerrado e não pode mais ser alterado."],
    ["LISTING_VEHICLE_ARCHIVED", "O veículo está arquivado. Reative o veículo na garagem antes."],
    ["LISTING_VEHICLE_LOCKED", "Este veículo tem um anúncio em análise, publicado ou pausado. Para mudar tipo, marca, modelo, versão, ano, placa ou inscrição, motor, combustível ou câmbio, remova o anúncio antes."],
    ["LISTING_HULL_REQUIRED", "Cadastre a inscrição da embarcação na garagem antes de pedir a verificação."],
    ["LISTING_PLATE_REQUIRED", "Cadastre a placa do veículo na garagem antes de pedir a verificação."],
    ["LISTING_PHOTO_LIMIT", "O anúncio já tem 12 fotos. Exclua uma para enviar outra."],
    ["LISTING_PHOTO_ORDER", "As fotos mudaram enquanto você editava. Recarregue a página."],
    ["LISTING_PROTECTED_FIELD", "Este dado do anúncio não pode ser alterado."],
    ["LISTING_NOT_FOUND", "Este anúncio não está mais disponível."],
    ["LISTING_OWN", "Este anúncio é da sua própria conta."],
    ["VERIFICATION_REQUIRED", "O anúncio só pode ser publicado depois que a equipe aprovar a verificação."],
    ["VERIFICATION_ALREADY_REVIEWED", "Esta verificação já foi decidida ou o anúncio foi encerrado."],
    ["VERIFICATION_OWN_LISTING", "Você não pode analisar um anúncio da sua própria conta."],
    ["CONTACT_RATE_LIMIT", "Você já abriu 20 contatos nas últimas 24 horas. Tente de novo amanhã."],
    ["MESSAGE_RATE_LIMIT", "Limite de mensagens atingido (3 por anúncio e 10 por dia). Tente de novo amanhã."],
    ["REASON_REQUIRED", "Escreva o motivo (mínimo 5 letras)."],
    ["PLAN_FEATURE_REQUIRED", "Este recurso não faz parte do plano atual da conta. Veja as opções em Assinatura."],
    ["VEHICLE_NOT_ASSIGNED", "Este veículo não está com você. Nesta conta, só quem está com o veículo ou o gestor responde à oficina."],
    ["READ_ONLY_ROLE", "Seu papel nesta conta é Leitura: você consulta tudo, mas não registra nem responde à oficina."],
    ["DRIVER_NOT_MEMBER", "Esta pessoa precisa fazer parte da conta com um papel que registra dados (não apenas leitura)."],
    ["DRIVER_OVERLAP", "Já existe motorista nesse período. Marque “encerrar o motorista atual” ou escolha outra data."],
    ["DRIVER_PERIOD_CLOSED", "Este período já foi encerrado."],
    ["DRIVER_DATE_INVALID", "Escolha uma data válida, até um ano à frente."],
    ["API_KEY_LIMIT", "A conta já tem 10 chaves ativas. Revogue uma antes de criar outra."],
    ["API_KEY_EXPIRY_INVALID", "A validade precisa ficar entre 1 e 730 dias."],
    ["CONSENT_REQUIRED", "É preciso autorizar o uso antes de continuar."],
    ["TELEMETRY_LIMIT", "Este veículo já tem 3 aparelhos ligados. Desligue um antes de adicionar outro."],
    ["AI_MONTHLY_LIMIT", "A conta já usou as consultas deste mês. O limite volta no dia 1º, e planos maiores incluem mais consultas."],
    ["AI_DAILY_LIMIT", "A conta já usou as consultas de hoje. O limite volta a zerar à meia-noite."],
    ["ANNOUNCEMENT_ALREADY_SENT", "Este comunicado já foi enviado."],
    ["ANNOUNCEMENT_EMPTY", "Ninguém faz parte desse público no momento."],
    ["duplicate key", "Este registro já existe."],
  ];
  for (const [code, text] of known) if (m.includes(code)) return text;
  if (m.includes("FORBIDDEN") || m.includes("row-level security")) return "Você não tem permissão para esta ação.";
  return "Não foi possível salvar. Tente novamente.";
}
