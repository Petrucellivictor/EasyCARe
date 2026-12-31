# Ata: encerramento da rodada 3, 31/12/2026

**Presentes:** auditor, programador_backend, programador_frontend e Piloto.
**Volta 1:** aprovado com ressalvas, 2 médias, então não publicou. **Volta 2: aprovado.**

| Achado | Gravidade | Situação |
|---|---|---|
| Oficina podia religar uma linha já vista pelo cliente e contornar a trava do serviço recusado | médio | corrigido no banco e na tela |
| "10.5" km virava 105 e "1.5" mês virava 15 | médio | corrigido em todos os formulários |
| Aviso de km errada aparecia ou sumia em casos indevidos (2) | baixo | corrigidos |
| Cancelamento sem motivo e aceite de horário antigo pela API (2) | baixo | corrigidos no banco |

**Testes:** 373 unitários, banco completo e 99 de ponta a ponta.

## Aprendizados
- Leitor de número tolerante esconde erro de digitação. Todo campo numérico usa `src/lib/form-numbers.ts`.
