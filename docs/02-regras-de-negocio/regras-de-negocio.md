# Regras de Negócio — EasyCARe

## Veículos
- Um veículo pertence a exatamente um proprietário, mas pode ter serviços/orçamentos com múltiplas oficinas ao longo do tempo.
- Campos obrigatórios no cadastro: tipo, marca, modelo, ano, combustível, câmbio, KM atual. `motorização` e `KM médio semanal` são opcionais.

## Orçamentos
- No MVP, uma solicitação de orçamento (`quote_request`) é 1:1 com uma oficina — o proprietário escolhe a oficina antes de solicitar.
- Um orçamento (`quote`) só pode ser aprovado ou rejeitado uma vez. Tentativa de decidir novamente retorna erro de negócio.
- Uma ordem de serviço só pode ser criada a partir de um orçamento **aprovado**, ou diretamente pela oficina sem orçamento prévio (serviço avulso).

## Serviços e Pagamento
- A taxa da plataforma (15%) é calculada sobre o valor final **no momento da conclusão** do serviço, nunca antes.
- O registro financeiro é a fonte de verdade — os campos de valor/taxa na ordem de serviço são um espelho de conveniência, não substituem o registro auditável.
- **Não há custódia de dinheiro pela plataforma no MVP.** O pagamento acontece fora do sistema (dinheiro, pix, cartão); o app apenas registra o meio e valor, servindo de base para a cobrança da taxa.
- Risco de negócio conhecido: nada impede tecnicamente "pagamento por fora" sem registro — a mitigação nesta fase é de UX/incentivo (valor do histórico completo na revenda do veículo), não bloqueio técnico. Reavaliar com gateway de pagamento em versão futura.

## Notificações Preventivas
- Regras disparam por tempo OU por quilometragem, o que ocorrer primeiro.
- Regras iniciais sugeridas para validação com oficinas reais: troca de óleo a cada 10.000 km ou 12 meses; revisão geral anual.

## Autorização
- Proprietário só acessa dados dos próprios veículos.
- Oficina só acessa veículos com solicitação de orçamento ou ordem de serviço vinculada a ela — nunca a base completa de veículos da plataforma.
- Dentro de uma oficina, o papel `owner` gerencia a equipe; papéis `attendant`/`mechanic` não.

## Dados Sensíveis
- Dados financeiros nunca expostos a quem não seja o proprietário do veículo ou a oficina envolvida.
- Fotos/documentos de garantia seguem a mesma regra de autorização do veículo/serviço a que pertencem.
