# Ata: encerramento da rodada 7, 31/12/2026

**Presentes:** auditor, programador_backend, programador_frontend e Piloto.
**Volta 1:** aprovado com ressalvas, 2 médias, então não publicou. **Volta 2: aprovado.**

| Achado | Gravidade | Situação |
|---|---|---|
| Toque duplo confirmava o cancelamento | médio | o botão de confirmar só vale meio segundo depois de aparecer |
| Papel Leitura marcava a mensagem como lida para a conta toda | médio | corrigido no banco, também para o motorista limitado |
| Erro antigo reaparecia na confirmação | baixo | corrigido |
| Segundo clique no botão ainda parado tira o foco do teclado | baixo | em aberto, Tab recupera |

**Testes:** 443 unitários, banco completo e 137 de ponta a ponta.

## Aprendizados
- Esta foi a primeira rodada em que o testador não achou nada grave. As próximas devem partir do uso real, e não de mais varredura.
