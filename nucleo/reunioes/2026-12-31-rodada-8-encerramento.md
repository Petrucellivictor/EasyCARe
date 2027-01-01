# Ata: encerramento da rodada 8, 31/12/2026

**Presentes:** auditor e Piloto.
**Volta 1: aprovado**, sem achado médio ou maior. Os 3 baixos foram corrigidos antes de publicar.

| Achado | Gravidade | Situação |
|---|---|---|
| Na moderação, o botão vizinho esticava quando a pergunta abria | baixo | corrigido, um abaixo do outro |
| Botões de um toque perdiam o foco do teclado ao enviar | baixo | corrigido em todos os formulários com mensagem própria |
| Reabrir denúncia já aberta dava a mensagem errada | baixo | corrigido |

**Testes:** 443 unitários e 141 de ponta a ponta. O banco não mudou nesta rodada.

## Aprendizados
- Havia duas confirmações de dois toques no app, e só uma tinha a proteção contra toque duplo. Regra que protege o usuário fica em um componente só.
