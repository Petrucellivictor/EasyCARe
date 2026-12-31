# Ata: abertura da rodada 3, 31/12/2026

**Presentes:** testador (usou o app como frota, oficina e proprietário em 390 px) e Piloto, que aprova porque tudo cabe na rodada e não custa dinheiro.

## Acordos
| # | O quê | Dono | Critério de pronto | Situação |
|---|---|---|---|---|
| 1 | Quilometragem digitada errada continua valendo depois de anular o registro | backend e frontend | Anular leva à correção com motivo guardado; motorista é orientado a chamar o gestor; teste cobre manutenção e abastecimento | pronto |
| 2 | Início do motorista mostra o veículo de outra pessoa | frontend | Início e checklist abrem o veículo atribuído; a mensagem de acesso diz o motivo real | pronto |
| 3 | Oficina não desfaz um horário proposto errado | backend e frontend | Oficina corrige ou cancela, cliente é avisado, vaga antiga é liberada, aviso fora do expediente | pronto |
| 4 | Valor inválido ("a combinar", "-100") é gravado como zero com mensagem de sucesso | backend | Nada é gravado, o texto permanece no campo; teste por campo | pronto |
| 5 | Trava do serviço recusado depende do cadastro atual da oficina | backend | O vínculo fica gravado no item do orçamento; mudar o cadastro depois não contorna a trava | pronto |
