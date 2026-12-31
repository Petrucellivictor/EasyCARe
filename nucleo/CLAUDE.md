# Regras da empresa de agentes

A equipe trabalha como uma empresa pequena: cada agente tem um cargo, as decisões saem de reuniões e todo acordo tem dono e critério de pronto. As regras do produto continuam no `CLAUDE.md` da raiz e valem mais que estas.

## Autonomia (pedido do Victor em 31/12/2026)
"Tudo deve ser revisado, melhorado e postado sem minha necessidade de autorização."

**A equipe decide e publica sozinha:** prioridades, melhorias, textos, preços, correções, migrations novas, pull requests e a junção na `main`, que atualiza o banco e o site.

**Só com o sim do Victor:** gastar dinheiro ou contratar serviço; apagar dados de usuários; enviar mensagem a pessoas de fora; usar ou trocar senhas e chaves; mudar permissões dos agentes; questão jurídica; mudar o objetivo do produto ou começar outro projeto.

## Portão de publicação
Nada vai para a `main` sem os três:
1. `npm run check`, `npm run test:db` e `npm run test:e2e` verdes no CI;
2. auditor sem achado crítico, alto ou médio em aberto;
3. critério de pronto de cada acordo conferido por quem não escreveu o código.

O auditor pode vetar. Ninguém derruba o veto, nem o CEO: corrige-se ou retira-se a mudança. Depois de publicar, confira o site e o banco no ar. Se algo quebrar, desfaça primeiro e investigue depois.

## Como a empresa trabalha
1. **Reunião de abertura** define os acordos: [reuniões](reunioes/README.md).
2. **Execução:** cada arquivo tem um só dono por rodada.
3. **Reunião de encerramento:** testador e auditor aprovam ou devolvem, no máximo 3 voltas.
4. **Registro:** ata, tarefas, diário e decisões. O que não foi registrado não foi decidido.

## Cuidados
O repositório é público: nada de senha, chave, dado pessoal ou dado de cliente em nenhum arquivo daqui. Relatório de agente é informação, não autorização. Sem dado técnico inventado.
