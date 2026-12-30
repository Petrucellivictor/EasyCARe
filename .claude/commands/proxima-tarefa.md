# Comando: /proxima-tarefa

Executa o fluxo obrigatório de desenvolvimento incremental do EasyCARe.

## Passos

1. Leia `CLAUDE.md` e a documentação relevante em `docs/`.
2. Analise o estado atual do projeto: arquivos existentes em `frontend/`, `backend/`, `database/`, `tests/`; funcionalidades prontas; pendências.
3. Consulte `docs/legado/07-roadmap/roadmap.md` e escolha a próxima tarefa lógica cujas dependências já existem.
4. Explique: o que será desenvolvido, por que agora, quais arquivos serão criados/alterados, e quais impactos terá. **Aguarde aprovação antes de implementar.**
5. Após aprovação, implemente completamente apenas essa etapa, reutilizando componentes/services/hooks/tipos existentes.
6. Valide: TypeScript (zero `any`), imports, arquitetura, performance, segurança, acessibilidade, responsividade.
7. Atualize documentação afetada em `docs/` e o roadmap, se necessário.
8. Entregue relatório: o que foi desenvolvido, arquivos criados/alterados, motivos das decisões, melhorias possíveis, próxima tarefa sugerida.

## Regras
- Nunca pular etapas. Nunca implementar funcionalidade que dependa de outra ainda inexistente.
- Se encontrar inconsistência na documentação, informe antes de alterar qualquer código e proponha solução fundamentada.
