# Ata: encerramento da rodada 4, 31/12/2026

**Presentes:** auditor, programador_backend, programador_frontend e Piloto.
**Volta 1: reprovado** (parte foi auditada antes de ficar pronta, falha de coordenação do Piloto). **Volta 2:** aprovado com ressalvas; a média foi corrigida como o auditor propôs e coberta por teste antes de publicar.

| Achado | Gravidade | Situação |
|---|---|---|
| "Encerrar as demais sessões" dizia ter encerrado sem conferir | alto | corrigido, também em "Sair de todos" |
| Serviço de login fora do ar era tratado como sessão encerrada | médio | corrigido, com mensagem própria |
| Pedido de exclusão podia ser concluído sem excluir a conta | médio | o banco recusa |
| Liberar acesso a uma oficina pendente mostrava o CNPJ dela | baixo | corrigido |
| Chave de serviço pode excluir conta sem pedido registrado | baixo | aceito: só o servidor usa, e o app sempre envia o pedido |

**Testes:** 383 unitários, banco completo e 111 de ponta a ponta.

## Para a próxima abertura
- Formulários fora do `useKeepAction` ainda trocam a página pela mensagem de sessão encerrada.
- Lista de oficinas do administrador mostra 200 por situação, sem busca.

## Aprendizados
- O auditor só é chamado depois que todos os donos entregaram.
