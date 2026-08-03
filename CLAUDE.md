# CLAUDE.md — Fonte de Verdade do Projeto EasyCARe

Este arquivo é o contexto permanente e obrigatório para qualquer trabalho de desenvolvimento no EasyCARe. Em caso de dúvida ou conflito entre instruções pontuais e este documento, este documento prevalece — salvo pedido explícito do usuário, e nesse caso este arquivo deve ser atualizado primeiro.

**Antes de qualquer tarefa, leia também `.claude/memory/estado-do-projeto.md`** para saber exatamente o que já existe e o que falta.

## 1. Objetivo do Sistema

EasyCARe conecta **proprietários de veículos** e **oficinas mecânicas**, funcionando como um prontuário digital do veículo: histórico de manutenção, orçamentos, serviços realizados, alertas preventivos, documentos/fotos e comunicação direta. Detalhes completos em `docs/00-visao-geral/` e `docs/01-requisitos/`.

## 2. Decisão de Plataforma

**O EasyCARe é um produto exclusivamente web.** Responsivo, mobile-first, funciona em qualquer dispositivo via navegador — sem aplicativo nativo (iOS/Android) nesta fase. Ver `docs/09-decisoes/decisoes-tecnicas.md` (DT-001).

## 3. Stack Tecnológica

| Camada | Tecnologia |
|---|---|
| Frontend | React + TypeScript (strict) + Tailwind CSS |
| Backend | Node.js + Express + TypeScript |
| Banco de Dados | PostgreSQL |
| Armazenamento de arquivos | Object storage S3-compatível |
| Autenticação | JWT (access + refresh token) via cookie `HttpOnly` |

Detalhes e justificativas em `docs/09-decisoes/decisoes-tecnicas.md` (DT-002 a DT-005).

## 4. Regras Permanentes

1. Nunca quebrar funcionalidades existentes — antes de alterar um arquivo compartilhado, buscar todos os pontos que o utilizam.
2. Toda funcionalidade nova: tipagem completa, tratamento de erro, loading, estado vazio, e teste quando aplicável.
3. **Nunca usar `any` em TypeScript.** Usar `unknown` + type guard quando o tipo é genuinamente desconhecido.
4. Nenhuma lógica de negócio no frontend além de validação de UX — a validação real é sempre do backend.
5. Dados financeiros (valor do serviço, meio de pagamento, taxa da plataforma) exigem trilha de auditoria — nunca sobrescrever, sempre registrar histórico (soft delete, `payment_records`).
6. Commits em Conventional Commits.
7. Decisão técnica relevante → registrar em `docs/09-decisoes/decisoes-tecnicas.md` antes ou junto da implementação.

## 5. Fluxo Obrigatório de Trabalho

Siga sempre esta sequência (ver `.claude/commands/proxima-tarefa.md` para o comando completo):

1. Leia `CLAUDE.md`, `.claude/memory/estado-do-projeto.md` e a documentação relevante em `docs/`.
2. Analise o estado atual do projeto (arquivos existentes, funcionalidades prontas, pendências).
3. Consulte `docs/07-roadmap/roadmap.md` e escolha a próxima tarefa lógica, sem pular dependências.
4. Explique o que será feito, por que agora, quais arquivos serão afetados — e aguarde aprovação antes de implementar.
5. Implemente apenas essa etapa, reutilizando componentes/services/hooks/tipos existentes.
6. Valide TypeScript, arquitetura, segurança, performance, acessibilidade, responsividade.
7. Atualize a documentação afetada e `.claude/memory/estado-do-projeto.md`.
8. Entregue relatório (ver `.claude/templates/relatorio-de-entrega.template.md`).

Se encontrar inconsistência na documentação, informe antes de alterar qualquer código e proponha uma solução fundamentada — não prossiga silenciosamente.

## 6. Estrutura de Pastas

Ver `docs/03-arquitetura/estrutura-de-pastas.md` para o detalhamento completo de `frontend/`, `backend/`, `database/`.

## 7. Padrões de Código, Design e Nomenclatura

Ver:
- `docs/03-arquitetura/arquitetura.md` — arquitetura e camadas.
- `docs/04-ui-ux/design-system.md` — Design System.
- `.claude/skills/` — guias técnicos detalhados (React, TypeScript, Tailwind, API, banco, segurança, acessibilidade, testes, clean code, SOLID, git, documentação).

## 8. Agentes Disponíveis

Ver `.claude/agents/`: frontend, backend, database, uiux, security, testing, performance, devops, architecture, review. Consulte o agente relevante antes de decisões estruturais importantes na sua área.

## 9. Qualidade Exigida

Clean Architecture, SOLID, DRY, KISS, YAGNI, Clean Code, Atomic Design (frontend), TypeScript Strict, WCAG 2.1 AA, Mobile First, Responsive Design — sempre.

## 10. Segurança e Regras de Negócio

Ver `docs/02-regras-de-negocio/regras-de-negocio.md` para as regras específicas do domínio (orçamentos, serviços, pagamento, notificações preventivas, autorização).

---
*Este documento deve ser atualizado sempre que uma decisão registrada aqui for alterada.*
