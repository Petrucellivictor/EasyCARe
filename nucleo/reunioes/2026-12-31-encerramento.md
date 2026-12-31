# Ata: encerramento da rodada 1, 31/12/2026

**Presentes:** auditor, os dois programadores e o Piloto.
**Pauta:** os 8 acordos da [abertura](2026-12-31-abertura.md) estão prontos para publicar?

**Veredito do auditor:** aprovado com ressalvas, sem achado crítico nem alto. Os três médios e os três baixos foram corrigidos antes da publicação, como manda o portão.

| # | Achado | Gravidade | Correção |
|---|---|---|---|
| 1 | Falha ao ler o destinatário ou enviar o e-mail passava como sucesso na tarefa diária | médio | conta como erro, e a tarefa responde 500 |
| 2 | Avaliações, denúncias e Configurações ainda mostravam vazio quando o banco falhava | médio | tela de erro |
| 3 | Suporte podia reescrever o texto e a data de um pedido de privacidade (já existia) | médio | o banco só aceita mudar situação e resposta |
| 4 | Ano ou endereço de veículo inválido caía na tela de erro | baixo | validação antes da consulta |
| 5 | Endereço editado à mão forjava o aviso "Manutenção registrada" | baixo | só aparece com um serviço que existe |
| 6 | Descrição de agendamento sem limite no banco | baixo | 2.000 caracteres |

## Aprendizados
- Limite que só existe no servidor do app não é limite: a API do banco é pública para quem tem conta.
- Consulta que ignora o erro mente para o usuário. Use `mustData` em toda leitura que vira tela.
