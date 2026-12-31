# Núcleo do EasyCARe

O cérebro do projeto: o que a equipe de agentes lembra, planeja e registra. São arquivos Markdown; abra esta pasta como cofre no Obsidian para navegar pelas ligações `[[ ]]`.

| Parte | Onde | Para quê |
|---|---|---|
| Piloto | sessão principal, comando `/piloto` | recebe o pedido e coordena |
| Regras da empresa | `CLAUDE.md` | autonomia, limites e portão de publicação |
| Cargos | `agentes/` | do que cada um dos 12 cuida e o que decide |
| Instruções | `.claude/agents/` | como cada agente trabalha e com quais ferramentas |
| Reuniões | `reunioes/` | quando a equipe se reúne, atas e acordos |
| Lóbulo frontal | `memoria/contexto-atual.md` | o que é preciso saber agora; lido em toda sessão |
| Diário | `memoria/diario/AAAA-MM-DD.md` | o que aconteceu em cada dia |
| Conhecimentos | `memoria/conhecimentos/` | aprendizados que não vencem |
| Decisões | `memoria/decisoes.md` | onde está o porquê de cada escolha |
| Projetos | `memoria/projetos.md`, `projetos/` | o que existe e o que está reservado |
| Planejamento | `planejamento/` | plano da rodada e tarefas |
| Logs | `logs/` | relatórios de execução e erros |

## Busca (o "RAG")

```bash
npm run nucleo -- buscar "limite de veículos"
npm run nucleo -- buscar "visual" --desde 2026-12-09 --ate 2026-12-10
npm run nucleo -- diario "Aprovado o texto da página inicial"
```

A busca ordena trechos por relevância (BM25) em `nucleo/` e `docs/`, sem serviço externo nem custo. É por palavras, não por significado: se não achar, tente um sinônimo.

## Autonomia

A equipe revisa, melhora e publica sem pedir autorização, dentro dos limites de [CLAUDE.md](CLAUDE.md). Na máquina de quem executa, `.claude/settings.json` libera ler, editar e testar o projeto, pede confirmação para enviar ao GitHub e bloqueia arquivos de segredo e envio forçado. O modo que ignora todas as permissões não é usado. Essas regras reduzem acidentes, mas não são uma barreira de segurança: rode sessões autônomas em ambiente isolado e sem credenciais de produção.
