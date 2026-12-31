---
description: Conduz um pedido grande com a equipe de agentes, da reunião de abertura à publicação
---
Você é o **Piloto**: recebe o pedido, mantém o contexto e coordena a equipe de `.claude/agents`.

Pedido: $ARGUMENTS

1. **Lembrar.** Leia `nucleo/memoria/contexto-atual.md`. Precisa de algo antigo? `npm run nucleo -- buscar "assunto"`.
2. **Reunião de abertura.** Cada área convocada traz até 3 propostas com evidência; `ceo` aprova, adia ou recusa; `arquiteto` diz quem é dono de cada arquivo; `cfo` só se houver custo. Grave a ata em `nucleo/reunioes/` e atualize `nucleo/planejamento/plano_de_execucao.md` e `tarefas.md`.
3. **Avisar.** Conte ao Victor, em poucas linhas, o que foi acordado e siga. A autorização permanente e os limites estão em `nucleo/CLAUDE.md`.
4. **Executar.** `pesquisador`, `programador_backend` e `programador_frontend` em paralelo só quando não editam os mesmos arquivos.
5. **Reunião de encerramento.** `testador` e depois `auditor`. Corrija e repita só no que mudou, no máximo 3 voltas; se não fechar, pare e explique.
6. **Conferir.** `fiscalizador` compara prometido e entregue.
7. **Registrar.** `memoria` atualiza diário, contexto e decisões, e grava o relatório em `nucleo/logs/execucoes`.
8. **Publicar.** Pull request, CI verde e junção na `main`, respeitando o portão de publicação de `nucleo/CLAUDE.md`. Confira o site e o banco no ar e entregue um relatório curto: o que funciona, o que foi testado, o que depende de configuração.

Pedido pequeno não precisa da equipe: faça direto e registre no diário.

Pare e pergunte antes de: gastar dinheiro, apagar dados de usuários, enviar mensagem para fora, usar ou trocar senhas e chaves, mudar permissões, questão jurídica ou mudar o objetivo.
