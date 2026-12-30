# Premissas assumidas (validar com o Victor)

- Preços dos planos pagos: não definidos (ficam R$ 0 e não contratáveis até o Admin definir).
- Faixas de status: urgente ≤ 7 dias / ≤ 3% do intervalo; próxima ≤ 30 dias / ≤ 10%; programada ≤ 60 dias ou com agendamento.
- Gateway: Asaas (Pix, boleto, cartão). Trocar exige só um novo provedor em `src/lib/payments`.
- Antecedência de cancelamento de agendamento na oficina: ainda não definida.
- Taxa de 15% por serviço (modelo antigo): fora do escopo atual (DT-007).
