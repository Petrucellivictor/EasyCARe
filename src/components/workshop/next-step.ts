import type { QuoteDecision, ServiceOrderItem, ServiceOrderStatus } from "@/lib/types";

export interface NextStep { title: string; text: string; go?: { status: ServiceOrderStatus; label: string }; link?: { href: string; label: string } }

/**
 * O que a oficina faz agora nesta OS. Só sugere mudanças que `SO_NEXT` permite, e o servidor confere de novo.
 * A entrega tem formulário próprio, então `completed` e `ready_for_pickup` não passam por aqui.
 */
export function nextStep(status: ServiceOrderStatus, items: Pick<ServiceOrderItem, "approval_status">[], decision: QuoteDecision | null): NextStep {
  const has = (s: ServiceOrderItem["approval_status"]) => items.some((i) => i.approval_status === s);
  const pending = has("pending"), approved = has("approved");
  const send: NextStep = { title: "Envie o orçamento", text: "O cliente recebe um aviso e aprova item por item pelo app.", go: { status: "awaiting_approval", label: "Enviar para aprovação" } };
  switch (status) {
    case "scheduled": case "awaiting_dropoff":
      return { title: "Receba o veículo", text: "Quando ele chegar, registre a entrada e preencha o checklist.", go: { status: "received", label: "Registrar chegada" } };
    case "received":
      return pending ? send : { title: "Comece pelo diagnóstico", text: "Preencha o checklist de entrada e registre o que o veículo precisa.", go: { status: "diagnosing", label: "Iniciar diagnóstico" } };
    case "diagnosing":
      return pending ? send : { title: "Monte o orçamento", text: "Adicione os serviços e as peças. Depois, envie para o cliente aprovar.", link: { href: "#orcamento", label: "Ir para o orçamento" } };
    case "awaiting_approval":
      if (pending) return decision === "clarification_requested"
        ? { title: "O cliente tem uma dúvida", text: "Ele pediu esclarecimento antes de decidir. Responda pela conversa.", link: { href: "#conversa", label: "Responder ao cliente" } }
        : { title: "O orçamento está com o cliente", text: "Nenhum serviço começa antes da resposta. Se ele demorar, mande uma mensagem.", link: { href: "#conversa", label: "Falar com o cliente" } };
      return approved ? { title: "Orçamento respondido", text: "Os itens aprovados já podem ser executados.", go: { status: "in_service", label: "Iniciar serviço" } }
        : { title: "Nenhum item aprovado", text: "Converse com o cliente ou adicione outros itens ao orçamento.", link: { href: "#conversa", label: "Falar com o cliente" } };
    case "awaiting_parts":
      return pending ? { title: "Há itens sem aprovação", text: "Envie os itens novos ao cliente antes de seguir.", go: { status: "awaiting_approval", label: "Enviar para aprovação" } }
        : { title: "Esperando peças", text: "Assim que as peças chegarem, comece o serviço.", go: { status: "in_service", label: "Iniciar serviço" } };
    case "in_service":
      return pending ? { title: "Há itens sem aprovação", text: "Envie os itens novos ao cliente antes de concluir.", go: { status: "awaiting_approval", label: "Enviar para aprovação" } }
        : { title: "Serviço em execução", text: "Quando terminar, conclua para liberar a entrega. O cliente é avisado.", go: { status: "completed", label: "Concluir serviço" } };
    case "testing":
      return pending ? { title: "Há itens sem aprovação", text: "Volte para a execução e envie os itens novos ao cliente.", go: { status: "in_service", label: "Voltar para execução" } }
        : { title: "Veículo em teste", text: "Se estiver tudo certo, conclua para liberar a entrega. O cliente é avisado.", go: { status: "completed", label: "Concluir serviço" } };
    default:
      return { title: "Entregar veículo", text: "" };
  }
}
