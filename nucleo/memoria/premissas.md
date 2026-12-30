# Premissas assumidas (validar com o Victor)

- Preços definidos pela equipe a pedido do Victor (DT-024, `docs/PRECOS.md`); rever em 90 dias.
- Faixas de status: urgente ≤ 7 dias / ≤ 3% do intervalo; próxima ≤ 30 dias / ≤ 10%; programada ≤ 60 dias ou com agendamento.
- Gateway: Asaas (Pix, boleto, cartão). Trocar exige só um novo provedor em `src/lib/payments`.
- Antecedência de cancelamento de agendamento na oficina: ainda não definida.
- Taxa de 15% por serviço (modelo antigo): fora do escopo atual (DT-007).
- Assistente de IA e telemetria valem em todos os planos; IA com 10 consultas por dia por conta e por pessoa, e 3, 10, 30 ou 60 por mês conforme o plano.
- Documento de verificação recusada é apagado após 90 dias.
- "Histórico regular" no anúncio: 3 serviços ou mais, sem intervalo maior que 12 meses.
- Atraso no pagamento: 7 dias de carência antes de voltar ao Gratuito. Estorno suspende na hora. Cancelamento vale até o fim do período pago.
- Limites por pessoa: 3 contas gratuitas além da pessoal e 3 oficinas aguardando aprovação.
- Motorista pode assinar checklist; quem só visualiza, não.
