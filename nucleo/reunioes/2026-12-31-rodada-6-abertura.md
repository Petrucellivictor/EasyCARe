# Ata: abertura da rodada 6, 31/12/2026

**Presentes:** Piloto, com as pendências que auditor, testador e programadores deixaram nas rodadas 2 a 5. Tudo cabe na rodada e não custa dinheiro.

## Acordos
| # | O quê | Dono | Critério de pronto | Situação |
|---|---|---|---|---|
| 1 | Motorista limitado aos próprios veículos: o que ele vê e o que ele registra | backend | Tela, banco e texto dizem a mesma coisa; matriz de acesso por papel testada | pronto |
| 2 | E-mail e push de alerta saem sem a placa | backend | Frota com modelos iguais identifica o veículo na mensagem | pronto |
| 3 | Aviso cujo e-mail falhou não é reenviado | backend | Tentado de novo na próxima tarefa, com limite de tentativas e sem duplicar | pronto |
| 4 | Lista de oficinas do administrador corta em 200, sem busca | backend | Busca por nome e CNPJ, com paginação | pronto |

**Correção do acordo 1:** a proposta original pedia limitar a leitura. A tela da frota já promete que a consulta continua liberada e só o registro é limitado, e o banco cumpre isso. O acesso não mudou; os textos foram alinhados e a regra ganhou teste.
