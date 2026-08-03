# Prompts de Desenvolvimento — EasyCARe

Prompts prontos para usar com Claude (Cowork, Claude Code ou chat) ao trabalhar neste projeto. Copie, ajuste o trecho entre `[ ]` e envie.

## Implementar a próxima tarefa do roadmap

```
Leia CLAUDE.md e todos os arquivos em docs/. Analise o estado atual do projeto
(frontend/, backend/, database/, tests/) e identifique o que já existe.
Consulte docs/07-roadmap/roadmap.md e escolha a próxima tarefa lógica do MVP
que ainda não foi implementada e cujas dependências já existem.
Antes de implementar, explique: o que será feito, por que agora, quais arquivos
serão criados/alterados, e quais impactos terá. Aguarde minha aprovação antes
de escrever qualquer código.
```

## Corrigir um bug

```
Foi reportado o seguinte problema: [descreva o bug].
Antes de corrigir: leia os arquivos relevantes, identifique a causa raiz
(não só o sintoma), verifique se o mesmo padrão de erro existe em outro lugar
do código. Proponha a correção e o motivo antes de aplicar.
```

## Revisar código antes de mesclar

```
Revise as mudanças em [arquivo(s)/PR] usando .claude/agents/review.agent.md
como checklist. Verifique aderência a STYLE_GUIDE (docs/03-arquitetura),
DESIGN_SYSTEM (docs/04-ui-ux), zero uso de `any`, cobertura de estados de
loading/vazio/erro, e se alguma funcionalidade existente foi quebrada.
```

## Criar uma nova feature completa (frontend + backend)

```
Quero implementar: [nome da funcionalidade, referenciar RF do PRD se houver].
Siga o fluxo obrigatório: leia a documentação relevante em docs/, identifique
dependências, implemente apenas esta etapa (types → repository → service →
controller → route → service de frontend → hook → componente), valide
TypeScript/acessibilidade/segurança, atualize CHANGELOG e docs afetados, e
finalize com um relatório do que foi feito.
```

## Atualizar documentação após mudança de arquitetura

```
A seguinte decisão foi tomada: [descreva a decisão].
Registre-a em docs/09-decisoes/ seguindo o formato existente (contexto,
alternativas, decisão, justificativa, impacto). Atualize também qualquer
arquivo em docs/ que passe a estar desatualizado por causa dessa decisão.
```

## Gerar testes para uma funcionalidade existente

```
Gere testes para [arquivo/funcionalidade], cobrindo o caminho feliz e pelo
menos um caso de erro de negócio relevante (ver docs/02-regras-de-negocio).
Siga os padrões de .claude/skills/testing.skill.md.
```
