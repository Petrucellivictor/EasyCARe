# Ata: encerramento da rodada 5, 31/12/2026

**Presentes:** auditor, programador_backend, programador_frontend e Piloto.
**Volta 1: reprovado.** **Volta 2: aprovado, sem achado aberto.**

| Achado | Gravidade | Situação |
|---|---|---|
| Registrar por engano e anular apagava para sempre o aviso de item vencido | alto | o aviso volta ao anular, sem novo e-mail |
| A limpeza dos testes aceitava um banco fora da máquina | médio | só aceita banco local |
| Aviso de ciclo antigo, registro repetido, disputa entre inserções, lentidão com 20 mil registros e rascunho no navegador | baixo (5) | corrigidos |

A leitura do histórico foi reescrita por desempenho (4,7 s para 0,01 s com 20 mil registros). O auditor comparou a regra de acesso antiga e a nova em 42 combinações, sem diferença.

**Testes:** 421 unitários, banco completo e 119 de ponta a ponta.

## Para a próxima abertura
- Motorista limitado aos próprios veículos ainda lê o histórico de todos os veículos da conta pela API.
- E-mail e push de alerta saem sem a placa.
- Buscar oficina na lista do administrador.
- Aviso cujo e-mail falhou não é reenviado.

## Aprendizados
- Marcar aviso como resolvido exige desenhar também o caminho de volta.
- Teste que falha só no GitHub pode ser defeito de verdade: foi assim com "papel do membro" na rodada 4.
