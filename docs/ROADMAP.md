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
| Intervalos por veículo (usuário) e por modelo/versão (catálogo técnico com fonte) | ✅ |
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
| Gestão de membros da família/frota (convites, papéis, várias contas) | ✅ (e-mail do convite depende do Resend; sem ele o link é exibido para envio manual) |

## Etapa 3 — EasyCARe Oficina ✅
| Item | Situação |
|---|---|
| Cadastro de oficina com análise/aprovação pelo Admin | ✅ |
| Busca de oficinas aprovadas (cidade, UF, tipo de veículo), perfil, serviços e avaliações | ✅ |
| Agendamento com autorização de acesso ao veículo (básico/histórico), confirmação, recusa e proposta de novo horário | ✅ |
| Ordem de serviço: abertura, diagnóstico, técnico, previsão, status com histórico | ✅ |
| Orçamento com aprovação total/parcial/recusa/dúvida só pelo cliente; adicionais marcados | ✅ |
| Checklists de entrada e saída com confirmação do cliente (trava) | ✅ (assinatura = confirmação autenticada; sem desenho) |
| Garantias de peças e serviços no veículo | ✅ |
| Entrega gera registro imutável no histórico e atualiza km e plano | ✅ |
| Chat cliente ↔ oficina por OS | ✅ (atualiza ao enviar/recarregar; tempo real fica para depois) |
| Clientes (CRM mínimo), serviços e preços, equipe com funções | ✅ |
| Relatórios da oficina | ⏳ |

## Etapa 4 — Admin ✅
Visão geral, planos/preços (inclui limite de pessoas), aprovação de oficinas, catálogo de manutenção, base de veículos e intervalos técnicos com fonte. Usuários e níveis de acesso (só super_admin altera; bloqueio de login com motivo auditado), contas e assinaturas (mudança de plano validada no banco, pagamentos e histórico), moderação (avaliações, denúncias, pedidos LGPD com prazo), auditoria com filtros, menu por papel. Relatórios da oficina (faturamento mensal, ticket médio, aprovação, andamento, serviços que mais faturam).

## Design system ✅
"Painel de instrumentos" (DT-011): temas claro/escuro, animações e transições, componentes próprios.
Visual "Marinho e verde-água" (DT-012): azul-marinho, azul-claro, verde-água e branco da referência do Victor, menu inferior no celular, veículos em estúdio.

## Melhorias de 09/12 ✅
| Item | Situação |
|---|---|
| Prazos do veículo (licenciamento, IPVA, seguro, inspeção, tacógrafo, ANTT, extintor) com conclusão, renovação e cancelamento justificado | ✅ (DT-013) |
| Avisos de vencimento de prazos sem duplicidade | ✅ (e-mail/push dependem de credenciais) |
| Central de alertas com abas (manutenção, documentos, oficina, conta) | ✅ |
| Boas-vindas em 3 passos para conta sem veículo | ✅ |
| Painel da oficina com faturamento do mês (12 meses) e agenda de hoje | ✅ |
| Ilustrações 3/4 de carro, moto, caminhão e ônibus (referência do Victor) | ✅ (picape e van ainda com perfil vetorial) |
| Abastecimentos: consumo real, custo de combustível e custo total por km | ✅ (DT-014) |

## Melhorias de 12/12 ✅
| Item | Situação |
|---|---|
| Histórico para venda: link público com validade, revogação, contador de visualizações e placa parcial | ✅ (DT-015) |
| Checklist pré-viagem por tipo de veículo, com aviso aos gestores | ✅ (DT-016) |
| Caixa de solicitações da oficina, tempo de resposta e mensagens lidas | ✅ (DT-017) |

## Etapa 5 — Avançado ⏳
Classificados (estrutura e criptografia de RENAVAM/chassi prontas), verificação documental, GPS/OBD-II (estrutura de telemetria e consentimento pronta), APIs externas, IA de apoio ao diagnóstico.
