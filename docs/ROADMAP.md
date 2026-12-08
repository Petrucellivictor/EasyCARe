# Roadmap por etapas

Legenda: ✅ implementado e testado · 🧱 estrutura pronta (banco/RLS), telas pendentes · ⏳ planejado

## Etapa 1 — Estruturação ✅
Arquitetura, modelo de dados completo (todas as tabelas da especificação), RLS, auditoria, decisões técnicas.

## Etapa 2 — MVP do proprietário ✅
| Item | Situação |
|---|---|
| Cadastro, login, verificação de e-mail, recuperação de senha | ✅ (depende do Supabase Auth configurado) |
| MFA (TOTP), encerrar outras sessões / todas | ✅ |
| Proteção contra tentativas excessivas | ✅ via limites do Supabase Auth (`config.toml`) |
| Cadastro de veículos de qualquer tipo (carro, moto, picape, van, caminhão, ônibus) com foto e uso severo | ✅ |
| Especificações técnicas com fonte | ✅ |
| Quilometragem por leituras registradas (nunca editada direto) | ✅ |
| Catálogo de manutenções por sistema (sem intervalos inventados) | ✅ |
| Intervalos por veículo (usuário) e por modelo/versão (catálogo técnico, via banco) | ✅ / 🧱 tela de admin do catálogo técnico |
| Motor km + tempo, primeiro limite, uso severo, status por cores | ✅ |
| Registro de manutenção (oficina ou por conta própria), peças, garantias, anexos | ✅ |
| Histórico imutável com anulação justificada, linha do tempo, filtros | ✅ |
| Exportação PDF (impressão) e CSV | ✅ |
| Relatórios de gastos por mês, categoria, veículo, oficina | ✅ |
| Notificações no app + e-mail + push, sem duplicidade | ✅ (e-mail/push dependem de credenciais) |
| Planos, limites validados no banco, upgrade/downgrade sem perda de dados | ✅ |
| Cobrança recorrente (Asaas) com webhook idempotente | ✅ código pronto; depende de credenciais e preços |
| LGPD: termos, privacidade, consentimentos, exportação de dados, solicitações do titular | ✅ (textos são minutas para revisão jurídica) |
| Painel do proprietário | ✅ |
| Gestão de membros da família/frota (convites, papéis) | 🧱 |

## Etapa 3 — EasyCARe Oficina 🧱
Banco e RLS prontos e testados (oficinas, funcionários, autorização por veículo, OS com número sequencial e histórico de status, itens com aprovação exclusiva do cliente, checklists, garantias, chat, avaliações). Telas: ⏳ cadastro de oficina, agenda, agendamentos, chat, OS, checklists de entrada/saída com assinatura, aprovação de orçamento, garantias, relatórios.

## Etapa 4 — Admin 🧱
✅ Visão geral (usuários, veículos, oficinas, MRR, cancelamentos, auditoria) e gestão de planos/preços. ⏳ Usuários, aprovação de oficinas, assinaturas/pagamentos, catálogo técnico e recomendações, moderação, níveis de acesso.

## Etapa 5 — Avançado ⏳
Classificados (estrutura e criptografia de RENAVAM/chassi prontas), verificação documental, GPS/OBD-II (estrutura de telemetria e consentimento pronta), APIs externas, IA de apoio ao diagnóstico.
