# Ata: encerramento da rodada 6, 31/12/2026

**Presentes:** auditor, programador_backend e Piloto.
**Volta 1:** aprovado com ressalvas, 2 médias, então não publicou. **Volta 2: aprovado.**

| Achado | Gravidade | Situação |
|---|---|---|
| Motorista limitado cancelava e aceitava horário de veículo que não é dele | médio | barrado no banco e na tela, também em conversa, anexo e avaliação |
| Reenvio de e-mail podia ocupar o tempo das outras tarefas diárias | médio | roda por último, com limite de tempo |
| Endereço com busca repetida derrubava a lista do administrador | baixo | corrigido em todas as páginas |
| Depois das 21h, a previsão por quilometragem saía com um dia a mais | médio | achado pela suíte rodada à noite; corrigido e com teste |

**Testes:** 441 unitários, banco completo e 124 de ponta a ponta (o da previsão repetido depois da correção).

## Para a próxima abertura
- O papel Leitura ainda conversa com a oficina e avalia, mais do que o motorista limitado.

## Aprendizados
- Rodar a suíte entre 21h e 0h de Brasília pega erro de fuso que de dia não aparece.
