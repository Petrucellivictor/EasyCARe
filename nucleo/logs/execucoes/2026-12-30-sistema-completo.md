# 30/12/2026: sistema completo com equipe de agentes

**Pedido:** desenvolver o sistema completo com um Piloto e uma equipe de agentes, com auditoria, correção e memória.

**Construído:** equipe e núcleo de memória; classificados; oficina ampliada e conversas em tempo real; frota, API, telemetria, GPS; assistente de IA; avisos e relatórios do Admin; app instalável.

**Auditoria**
| Volta | Resultado |
|---|---|
| 1 | 5 áreas reprovadas, 3 aprovadas com ressalvas. Mais grave: duas etapas podiam ser puladas pela URL. |
| 2 | 3 pontos reprovados: preço trocado entre itens, exclusão de conta que falhava, IA quebrada por regressão. |
| 3 | 1 ponto reprovado: preço alternado durante a carga da página do orçamento. Corrigido; o mesmo ataque, repetido em 92 cargas, não gravou nenhum valor diferente do visto (25 aprovações). |

**O que aprendemos**
- Teste com a integração desligada não vê a integração quebrada: toda integração precisa de um servidor falso nos testes.
- Conferir só o total não basta. O que a pessoa aprova é tudo que ela vê, lido em uma só consulta.
- Limite de segurança só na tela ou no proxy é contornável; a regra fica no banco.
