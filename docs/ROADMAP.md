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
| Cobrança recorrente (Asaas) com webhook idempotente | ✅ código pronto; depende de credenciais e preços. Cancelamento no fim do período pago e devolução pelo Admin (DT-023) |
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
| Checklists de entrada e saída com confirmação do cliente (trava) | ✅ (fotos por item e assinatura desenhada ou confirmação pela conta) |
| Garantias de peças e serviços no veículo | ✅ |
| Entrega gera registro imutável no histórico e atualiza km e plano | ✅ |
| Chat cliente ↔ oficina por OS | ✅ em tempo real, com fotos e documentos |
| Clientes (CRM mínimo), serviços e preços, equipe com funções | ✅ |
| Horários disponíveis, galeria, certificações, distância e rota, garantias com anexos | ✅ |
| Relatórios da oficina | ✅ |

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

## Etapa 5 — Avançado ✅ (30/12)
| Item | Situação |
|---|---|
| Classificados: anúncio a partir da garagem, busca, comparação, favoritos, contato e denúncia | ✅ |
| Verificação de anúncio pela equipe, com RENAVAM e chassi cifrados | ✅ (precisa de `DATA_ENCRYPTION_KEY`) |
| Frota: motoristas por veículo, indicadores, auditoria da conta | ✅ |
| API `/api/v1` com chave por conta (Frota Pro) | ✅ |
| Telemetria por dispositivo e viagem por GPS do celular, com consentimento | ✅ (nenhum rastreador real foi testado) |
| Assistente de sintomas com IA, com limite diário e retirada de dados pessoais | ✅ código pronto; depende de `ANTHROPIC_API_KEY` (testado com servidor falso) |
| Admin: avisos da plataforma e relatórios gerenciais | ✅ |
| App instalável (PWA) | ✅ |
| Duas etapas exigidas no servidor e no banco; auditoria em três voltas | ✅ (DT-018, DT-019, DT-021) |

## Melhorias de 31/12 ✅
| Item | Situação |
|---|---|
| Pagamento antigo contestado depois de contratar de novo vira aviso no Admin | ✅ (DT-025) |
| Acessibilidade conferida por teste automático; erros de formulário anunciados pelo leitor de tela | ✅ (falta testar com leitor de tela real) |

## Melhorias de 02/01/2027 ✅
| Item | Situação |
|---|---|
| Jet ski e lancha com horas de motor, inscrição, prazos e checklist próprios | ✅ (DT-035; classificados na DT-042; sem GPS) |
| Carros e motos elétricos com catálogo próprio | ✅ (DT-035) |
| Cadastro com sugestões, CEP e CNPJ | ✅ (DT-036; serviços reais ainda não conferidos no ar) |
| Tamanho do texto, alto contraste e menos movimento | ✅ (DT-036) |
| Oficina atende cliente sem o app: cadastro, horário, link da OS e resposta ao orçamento | ✅ (DT-038; o cliente pode assumir o veículo na própria conta, DT-041) |
| Recebimentos da oficina: pagamento por OS, devolução, a receber e recebido no mês | ✅ (DT-043) |
| Estoque de peças: saldo, separadas, aviso de repor e baixa na entrega | ✅ (DT-044) |
| Cliente vê na OS e no link o que já pagou e o que falta | ✅ (DT-045) |
| Arquivos na OS, visíveis ao cliente ou internos | ✅ (DT-039) |

## Próximos passos ⏳
- Oficina: atender cliente que não usa o app, agendar por telefone e link para o cliente aprovar o orçamento. Arquivos na OS.
- Configurar Supabase na nuvem e credenciais (passo a passo em `docs/PUBLICAR.md`).
- Conferir Asaas e IA nos serviços reais. Definir com o jurídico os prazos de guarda de dados.
- Ilustrações de picape e van.
