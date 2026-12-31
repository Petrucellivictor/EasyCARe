# Ata: encerramento da rodada 2, 31/12/2026

**Presentes:** auditor, programador_backend e Piloto.
**Volta 1: reprovado.** **Volta 2: aprovado com ressalvas baixas.**

| Achado | Gravidade | Situação |
|---|---|---|
| Serviço recusado pelo cliente ainda podia reiniciar o plano | alto | corrigido no banco e na tela |
| Cliente aprovava o orçamento sem ver qual item do plano ele marcava | médio | mostrado, e trocar o item pede nova conferência |
| Aviso de pedido sem vínculo podia ser pulado chamando o banco direto | médio | o banco exige a confirmação e a registra |
| Falha do banco virava lista vazia em Solicitações | baixo | corrigido |
| Segundo tanque na mesma quilometragem sumia do custo | baixo | corrigido |

**Testes:** 299 unitários, banco completo e 95 de ponta a ponta.

## Para a próxima abertura
- A trava do serviço recusado usa o vínculo atual do cadastro da oficina. Gravar o vínculo no item do orçamento.

## Aprendizados
- Regra que olha só uma coluna falha quando a mesma informação chega por outra. O auditor achou porque tentou o caminho que ninguém descreveu.
