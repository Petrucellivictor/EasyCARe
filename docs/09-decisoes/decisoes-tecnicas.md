# Decisões Técnicas — EasyCARe

Registro de decisões técnicas relevantes: contexto, alternativas consideradas, decisão e justificativa.

---

## DT-001 — Produto exclusivamente web (sem app nativo)

**Contexto:** o briefing original citava "aplicativo e plataforma web". Era preciso decidir se o MVP incluiria app mobile nativo.

**Decisão:** o EasyCARe é um produto **exclusivamente web**, responsivo (mobile-first), acessível de qualquer dispositivo via navegador — sem app nativo (iOS/Android) nesta fase.

**Justificativa:** reduz superfície de manutenção (uma única base de código), acelera entrega do MVP, e cobre o uso real esperado (proprietários e mecânicos acessando pelo navegador do celular). App nativo pode ser reavaliado como extração futura se houver demanda comprovada (ver backlog em `docs/legado/07-roadmap/`).

## DT-002 — Stack: React + TypeScript + Tailwind, Node.js + Express + PostgreSQL

**Contexto:** o domínio do produto exigiu tipagem rica (veículos, orçamentos, ordens de serviço, dados financeiros) e o vocabulário do briefing (hooks, Context, Atomic Design, proibição de `any`) apontava para React.

**Decisão:** frontend em React + TypeScript strict + Tailwind CSS; backend em Node.js + Express + TypeScript; banco PostgreSQL; storage de arquivos S3-compatível.

**Justificativa:** stack madura, amplamente documentada, com tipagem forte de ponta a ponta — importante para dados financeiros (taxa de 15%) e regras de negócio com múltiplos estados (orçamento, ordem de serviço).

## DT-003 — Autenticação via JWT + Refresh Token em cookie HttpOnly

**Decisão:** access token JWT (15 min) + refresh token em cookie `HttpOnly`, `Secure`, `SameSite=Strict`.

**Justificativa:** evita exposição do token a XSS (diferente de `localStorage`), mantendo a API stateless para o access token.

## DT-004 — Soft delete para dados de veículo, serviço e financeiros

**Decisão:** `deleted_at` em vez de `DELETE` físico em `vehicles`, `service_orders`, `payment_records`.

**Justificativa:** preserva histórico para auditoria e disputas sobre serviços/pagamentos, além de permitir recuperação em caso de erro operacional.

## DT-005 — Pagamento como registro declarativo no MVP (sem gateway)

**Contexto:** o modelo de monetização (taxa de 15%) depende de saber o valor e o meio de pagamento de cada serviço, mas processar pagamento real (gateway, split automático) é uma peça de complexidade e compliance significativa.

**Decisão:** no MVP, o sistema **registra** o meio de pagamento e o valor informados pela oficina ao concluir o serviço, calculando e armazenando a taxa da plataforma — sem custodiar ou processar dinheiro de fato.

**Justificativa:** reduz risco regulatório e de implementação na primeira fase, permitindo validar o produto e o modelo de cobrança antes de investir em integração de gateway. Gateway real e split automático ficam no backlog (`docs/legado/07-roadmap/`).

**Trade-off aceito:** risco de "pagamento por fora" sem registro — mitigado por incentivo de produto (valor do histórico completo), não por bloqueio técnico. Reavaliar ao evoluir para processamento real.

---

*Novas decisões devem ser adicionadas no formato acima, numeradas sequencialmente (DT-006, DT-007, ...).*

---

## DT-006 — Nova stack: Next.js + Supabase (substitui DT-002 e DT-003)

**Contexto:** em 08/12/2026 o projeto foi reiniciado como SaaS completo (proprietário, oficina, admin, frotas), com exigência de RLS, MFA, storage privado e tarefas agendadas.

**Decisão:** Next.js 16 (frontend e backend no mesmo projeto, Server Actions e Route Handlers REST) + Supabase (PostgreSQL 16, Auth com MFA, Storage privado). Express e JWT próprios deixam de ser usados.

**Justificativa:** menos infraestrutura para operar, segurança por RLS no próprio banco (vale para web, futuros apps e API), Auth pronto com MFA e proteção contra abuso, e deploy simples na Vercel. O banco continua sendo Postgres padrão com migrations SQL versionadas, sem aprisionamento.

## DT-007 — Monetização por assinatura (revisa DT-005)

**Decisão:** o modelo principal passa a ser assinatura por organização (Gratuito, Família, Frota, Frota Pro), com preços configuráveis no Admin e cobrança recorrente via Asaas. A taxa de 15% por serviço da versão anterior fica como possibilidade futura para o módulo Oficina, sem implementação agora.

## DT-008 — Regras críticas no banco

**Decisão:** limite de veículos por plano, km só por leituras, histórico imutável (anulação com motivo), aprovação de orçamento só pelo cliente, selo de anúncio verificado só com verificação aprovada e número sequencial de OS são garantidos por gatilhos/RLS, testados em `supabase/tests`.

## DT-009 — Intervalos de manutenção sem valores universais

**Decisão:** o catálogo traz apenas os itens. Intervalos vêm do catálogo técnico (por modelo/versão, com fonte e confiabilidade obrigatórias) ou do próprio usuário (fonte "Informado por você"). Sem intervalo, a manutenção aparece como "não configurada"; sem última realização, como "informe a última realização".

## DT-010 — Fluxo Oficina ↔ Cliente (Etapa 3)

**Decisões:**
- A oficina só acessa um veículo com **autorização do proprietário**, criada ao pedir o agendamento (90 dias, revogável em "Agendamentos e OS"). Escopo básico por padrão; histórico só se o cliente marcar.
- Agendar e autorizar oficinas exige papel titular/administrador/gestor (motoristas não concedem acesso a terceiros).
- Transições de agendamento e de OS são validadas no banco. Execução (`in_service` em diante) é bloqueada enquanto houver item pendente de aprovação; itens decididos ficam travados; itens incluídos depois da decisão são marcados como adicionais.
- A **entrega** só acontece pela função `deliver_service_order`, que grava o registro imutável no histórico do veículo (com peças, itens do plano e desconto) e a leitura de km de saída.
- Checklist confirmado pelo cliente fica travado. A "assinatura" é a confirmação autenticada no app (data/hora e usuário), sem assinatura desenhada nesta fase.
- Avaliação só por membro da conta dona do veículo, após OS entregue, uma por OS.
- Horários de agenda são interpretados no horário de Brasília (UTC−03:00, sem horário de verão). Oficinas em outros fusos ficam para evolução futura.
- Limite de pessoas por conta (`max_members` do plano) validado no banco, contando convites pendentes. Convite guarda só o hash do token e exige o mesmo e-mail.
- Veículos são vinculados automaticamente ao catálogo técnico por nome de marca/modelo/versão (gatilho), e o Admin pode revincular após cadastrar modelos.

## DT-011 — Design system "Painel de instrumentos"

**Contexto:** a primeira versão tinha visual genérico. Victor aprovou em 2026-12-09 uma nova direção (protótipo navegável publicado como artefato).

**Decisões:**
- Conceito: o app se comporta como o painel de um veículo. Azul "ponteiro" para o que a pessoa controla, laranja "sinal" para o que pede ação, luzes de estado com ícone do sistema (motor, freios...). Urgente e vencida pulsam.
- Temas claro e escuro. Cada token em `globals.css` é `light-dark(claro, escuro)`; o `<html>` segue o sistema e `data-theme` (salvo em `localStorage`, aplicado antes da pintura) força um tema. A barra lateral e os palcos de veículo são escuros nos dois temas.
- Tipografia (substituída no DT-012): Instrument Sans (texto e títulos de 32–64 px, tracking negativo) e JetBrains Mono (km, placas, valores).
- Componentes próprios: placa Mercosul, odômetro com dígitos rolantes, anel de saúde segmentado por item do plano, "estrada da manutenção" em escala real de km, luz de estado, busca rápida Ctrl K.
- Movimento: entradas em sequência (600 ms, +70 ms), troca de tela com `<ViewTransition>` do React (veículo "voa" do cartão para o cabeçalho), curva `cubic-bezier(.2,.8,.2,1)`. Tudo desliga com "reduzir movimento".
- Laranja de botão escurecido (`#c2410c`) para manter contraste AA com texto branco.

## DT-012 — Visual "Marinho e verde-água" (evolui o DT-011)
- Origem: imagem de referência do Victor (11 telas mobile) e prévia aprovada em 2026-12-09 (https://claude.ai/artifact/EyFjFEvw9vnukoYUk6Fg1Z).
- Paleta (ajustada pelo Victor no mesmo dia): azul-marinho `#0e1a2b` (marca, botões, cartões de destaque, menu lateral), azul-claro `#7cc4f5` (apoio, fundo `#eaf3fb`, abas ativas), verde-água `#2ec4b6` (o que pede ação) e branco só em detalhes. Substitui o azul `#1d4ed8` e o laranja `#ea580c`.
- Contraste: verde-água é preenchimento com texto marinho; como texto sobre fundo claro usa `#0d6b63` (AA). Links em `#1b4f8a` com sublinhado verde-água para não depender só da cor.
- Tipografia: Plus Jakarta Sans (títulos em 800) + JetBrains Mono para km, placas e valores.
- Celular: cabeçalho claro com busca e alertas e menu inferior fixo (Início, Veículos, Histórico, Alertas, Mais). Na área da oficina o menu troca para Painel, Pedidos (caixa de solicitações), Agenda e Serviços.
- Veículos ilustrados em "estúdio" até o dono enviar foto: carro, moto, caminhão e ônibus usam as ilustrações 3/4 enviadas pelo Victor (`public/vehicles/*.webp`); picape, van e outros usam o perfil vetorial.
- As cores de estado da manutenção (verde, azul, amarelo, laranja, vermelho, cinza) não mudam.

## DT-013 — Prazos do veículo (licenciamento, IPVA, seguro, inspeção)
- Tabela `vehicle_deadlines` separada de `vehicle_documents`: um prazo existe mesmo sem arquivo (ex.: data do licenciamento pelo calendário do Detran). Pode apontar para um documento enviado.
- Datas sempre informadas pelo dono; nada é estimado (regra 5).
- Regras no banco (gatilho `tg_deadline_rules`): conta e autor vêm do veículo/sessão, tipo e origem imutáveis, prazo concluído/cancelado fica congelado, um prazo aberto por tipo e veículo (exceto "outro"). Sem política de exclusão: cancelamento exige motivo e fica no histórico. Auditoria por `tg_audit`.
- `complete_deadline(prazo, próxima_data)` conclui e, se informado, cria a renovação ligada (`renews_id`) na mesma transação.
- Avisos no job diário (`/api/cron/maintenance`): 30, 15, 7, 1 e 0 dias antes e a cada 7 dias depois de vencido, tipo `document_expiring`. A chave antiduplicação inclui a data, então corrigir a data reabre os avisos.

## DT-014 — Abastecimentos, consumo e custo por km
- Tabela `fuel_logs` (enum próprio `fill_fuel`, com Diesel S10; o `fuel_type` do veículo continua descrevendo o motor). Unidade derivada do combustível: L, m³ (GNV) ou kWh.
- Registro imutável: só anulação com motivo (regra 6); sem delete. Km precisa respeitar a ordem dos abastecimentos válidos (`FUEL_KM_ORDER`); data futura recusada. Km acima da atual gera leitura do hodômetro (o veículo e o plano são recalculados).
- Consumo pelo método tanque cheio a tanque cheio (`src/lib/fuel.ts`, testado): parciais entram no trecho; sem dois tanques cheios não há média (nada estimado); trechos que misturam unidades são descartados; mistura gasolina/etanol é sinalizada.
- Custo total por km = (combustível + manutenção a partir do primeiro abastecimento) ÷ km acompanhada. "Gastos do mês" no Início soma manutenção e combustível.

## DT-015 — Histórico para venda (link público)
- Tabela `vehicle_share_links`: só o hash SHA-256 do token fica no banco; o link aparece uma única vez, ao ser criado. Validade obrigatória entre 1 hora e 180 dias (o app oferece 7, 30 e 90), no máximo 5 links ativos por veículo, revogação definitiva e sem exclusão (auditoria em criação e revogação).
- Leitura pública só pela função `shared_vehicle_report(hash)` (SECURITY DEFINER, liberada para `anon`), que monta uma lista fechada de campos: dados do modelo, km, serviços válidos, itens e peças. Nunca saem RENAVAM, chassi, documentos, anexos, observações, nomes de pessoas ou ids internos. Valores e placa completa só se o dono marcar; por padrão a placa aparece parcial.
- A página `/historico/[token]` não é indexada e usa `referrer: no-referrer`. Mostra se cada serviço foi lançado pela própria oficina (ordem de serviço no EasyCARe) ou informado pelo dono, e aponta quilometragem que diminui com o tempo.

## DT-016 — Checklist pré-viagem
- Tabela `vehicle_checklists`, só inserção (sem update/delete). Resultado calculado no banco: qualquer "problema" vira `blocked`, "atenção" vira `attention`. Itens validados (formato, status, chaves únicas) no gatilho.
- Itens definidos em `src/lib/checklist.ts` por tipo de veículo (moto, caminhão, ônibus etc.). São verificações visuais, sem valores técnicos (regra 5). O servidor monta os itens a partir do tipo do veículo; o cliente só envia o status e a nota.
- Resultado diferente de OK cria aviso `vehicle_check` para responsável, administradores e gestores da conta (menos quem fez). Km informada acima da atual gera leitura do hodômetro.

## DT-017 — Caixa de solicitações da oficina
- `/app/oficina/solicitacoes` junta o que espera resposta: pedidos de horário, respostas de orçamento com a OS ainda aguardando aprovação e mensagens de clientes não lidas. Ordem: quem espera há mais tempo primeiro; selo de espera (até 4 h, até 24 h, mais de 24 h).
- Tempo de resposta: mediana, nos últimos 30 dias, entre o pedido e a primeira mudança de status feita pela oficina (`appointment_events`).
- Mensagens lidas: `mark_conversation_read(os)` marca como lidas apenas as mensagens do outro lado da conversa; é chamada ao abrir o chat. O remetente vê "lida".

## DT-018 — Segurança de login, cobrança e conteúdo (auditoria de 30/12/2026)
- **Duas etapas:** quem ativou o autenticador só acessa dados depois do código, conferido no proxy, em `getContext` e no RLS (`mfa_ok()`). A equipe da plataforma precisa ter as duas etapas para abrir `/admin`; sem elas é levada a Configurações, com explicação.
- **Cobrança:** o plano pago vale por 7 dias depois do vencimento e então a conta passa ao Gratuito, sem apagar dados. Estorno e contestação suspendem o plano na hora. O cancelamento só vale depois da confirmação do Asaas. Na troca, a assinatura antiga é cancelada quando a nova é paga, com nova tentativa na tarefa diária. Pagamento menor que o contratado não libera o plano e fica para a equipe conferir.
- **Mudança de plano pela equipe** cancela a cobrança no Asaas; para voltar a cobrar, o titular contrata de novo.
- **Política de conteúdo (CSP)** com nonce por visita: todas as páginas são geradas na hora. Página estática nova precisa de `await connection()`. Mudou o script de tema em `layout.tsx`, atualize `THEME_BOOT_HASH`.
- **Fotos** são regravadas sem metadados (GPS, data, aparelho) antes de ir para o Storage. Push só aceita os serviços oficiais dos navegadores.

## DT-019 — Correções da auditoria no banco (migration 0500)
- **Vínculos:** ninguém entra em conta ou oficina sem aceitar um convite com token (hash no banco, 7 dias, só para o e-mail convidado). Oficina: `invite_workshop_employee` / `accept_workshop_invitation` e página `/convite/oficina/[token]`.
- **Orçamento:** `decide_quote` só aceita a decisão sobre o que o cliente viu (ver "Segunda rodada" abaixo). A decisão guarda a foto dos itens, do desconto e do total.
- **Quilometragem:** teto de 5.000.000 km; salto máximo por leitura de 5.000 km mais 130 km por hora desde a última. São limites contra erro de digitação, não dados técnicos do veículo. Correção (inclusive para baixo) só por `correct_odometer`, com motivo e auditoria, e bloqueada enquanto houver anúncio ativo.
- **Agendamento:** a oficina confirma só o horário pedido; outro horário vira proposta que o cliente aceita.
- **Oficina aprovada** que muda nome, razão social ou CNPJ volta para análise. **Anúncio verificado** com título ou foto nova perde o selo e volta para a fila.
- **Limites por pessoa:** 3 contas gratuitas além da pessoal, 3 oficinas aguardando aprovação e 10 consultas à IA por dia somando as contas.
- **Arquivos:** excluir a linha põe o arquivo na fila `storage_deletions`; a tarefa diária apaga do Storage depois de uma hora, se nada mais o cita.
- **Exclusão de conta (LGPD):** concluir o pedido chama `anonymize_user`, em uma transação: apaga dados pessoais e acesso e preserva histórico, OS e financeiro sem identificação.
- **Plano vigente:** as regras internas usam `org_plan_internal`; `org_current_plan` só responde a quem é da conta. Mudança no cálculo do plano vai em `org_plan_internal`.

### Segunda rodada (migration 0700)
- **Impressão do que foi visto:** `quote_fingerprint` e `checklist_fingerprint` resumem todos os itens, preços, textos e fotos. A página recebe itens, desconto, checklist e impressões de `service_order_view` (migration 0900), em uma só leitura, e devolve a impressão na decisão. Nunca desenhe esses dados a partir de outra consulta: a oficina pode mudar o preço entre as duas. `decide_quote` e `confirm_checklist` conferem sob a trava e recusam com `QUOTE_CHANGED` ou `CHECKLIST_CHANGED`. Campo novo que o cliente veja no orçamento ou no checklist entra nessas funções. As duas mudaram de parâmetros: banco e aplicação são publicados juntos.
- **Quem confirma o checklist:** quem registra no veículo (inclusive motorista). Quem só visualiza, não.
- **Conta excluída:** `mfa_ok()` também exige conta ativa, então um token emitido antes da exclusão não lê nem escreve em tabela nenhuma.
- **`easycare.anonymize`:** os gatilhos só aceitam o desvio com `anonymizing()`, que exige a configuração ligada e um papel que não seja `authenticated` nem `anon`. Gatilho novo que bloqueie alteração usa essa função.
- **Arquivos:** arquivo citado por um registro não pode ser regravado nem apagado direto no Storage. Documento e anexo: o registro vem antes, e o envio é da mesma pessoa, em até uma hora, com o tamanho declarado. A cota soma o tamanho real. Foto de anúncio: o arquivo vem antes do registro. URL de envio assinada e envio em partes ficam recusados para usuários.
- **Avaliação:** quem trabalha ou já trabalhou na oficina não a avalia (`workshop_former_employees`).
- **Convites de conta** valem no máximo 7 dias. **`vehicle_org`** só responde a quem é da conta; regras internas usam `vehicle_org_internal`.
- **Quilometragem corrigida:** o histórico compartilhado mostra data e valores de cada correção. Viagem encerrada antes da correção não soma de novo.

**O que fica depois da exclusão da conta, e por quê**
| Fica | Motivo |
|---|---|
| Pagamentos, assinaturas e valores das ordens de serviço | Registro contábil e fiscal |
| Histórico técnico do veículo (datas, km, itens, peças, valores), sem placa, chassi, RENAVAM nem textos do titular | Regra 6: histórico não é apagado. Sem vínculo com a pessoa |
| Nota da avaliação, sem o comentário | Mantém a média da oficina correta |
| Diagnóstico, checklist e mensagens escritos pela oficina | São registros da oficina sobre o serviço dela. Podem citar a pessoa se a oficina escreveu o nome |
| Nome da oficina do titular gravado no histórico dos clientes dela | O cliente precisa dele para garantia |
| Registros feitos pelo titular em contas de outras pessoas ou em conta transferida | Pertencem a essas contas. O autor aparece como "Conta excluída" |
| Pedido de exclusão com a resposta enviada, sem o texto do titular | Prova de atendimento do pedido |
| Trilha de auditoria (ação, data, ids), sem textos | Segurança e apuração de fraude |

Prazo de guarda de cada item ainda depende de definição jurídica.

## DT-021 — Cobrança e telas, segunda auditoria (migration 0800)
- **Contratação sem resposta do Asaas:** `gateway_checkout_intents` é gravada antes do pedido e o id dela vai como `externalReference`. Sem resposta, a assinatura é procurada por essa referência na hora, na próxima tentativa, no cancelamento, no aviso de pagamento e na tarefa diária. Depois de dois dias sem aparecer, a intenção é encerrada.
- **Pagamento sem conta conhecida** fica em `payment_webhook_events.error` e aparece para financeiro e administradores em `/admin` e `/admin/assinaturas` até alguém marcar como conferido (com auditoria).
- **Cobrança vencida apagada ou adiada** tira a conta do atraso quando não resta outra vencida nem estorno mais novo. Se foi adiada, o período acompanha o novo vencimento. `payments.activated_at` marca o que liberou o plano: só o estorno dessas cobranças o derruba.
- **Voltar ao Gratuito** valia na hora. Substituído pelo DT-023: o plano segue até o fim do período pago.
- **Anúncios:** abrir contato e enviar mensagem exigem as duas etapas de quem as ativou. **Push:** a lista de serviços também é uma restrição no banco. **PDF** precisa começar com `%PDF-`.
- **Assistente:** nomes da conta saem do texto em qualquer caixa e sem acento. Sobrenome que é palavra comum (Correia, Luz) só sai com maiúscula.

## DT-022 — Envio direto ao Storage e links de arquivo (migration 1000)
- **Problema:** hospedagens limitam o corpo da requisição e da resposta (Vercel: 4,5 MB), e o app promete 15 MB por arquivo e 30 MB por registro.
- **Envio:** formulário com arquivos que somam 4 MB ou mais manda cada um direto ao bucket privado `upload-inbox`. `request_uploads` confere pessoa, duas etapas, tipo, tamanho e limites; o servidor assina a URL (`createSignedUploadUrl`, sem regravar); a server action recebe só a referência e chama `receiveUploads()`, que a usa uma vez (`take_uploads`), baixa e devolve o arquivo no formulário. Daí em diante valem as mesmas validações, a retirada de metadados, a cota e o RLS de antes, e a passagem é apagada. Abaixo de 4 MB o arquivo segue no formulário: é um pedido só e funciona sem a chave secreta.
- **Por que passagem, e não direto ao destino:** no destino o arquivo chegaria com GPS e sem conferência do conteúdo, e seria preciso abrir as regras da migration 0700, que recusam URL de envio assinada.
- **Um caminho só:** `useKeepAction` cuida do envio para `ActionForm`, `KeepForm` e `StableForm`; conversa e fotos do anúncio usam `sendLargeFiles`. Formulário novo com arquivo usa um deles, mostra `<UploadStatus>` e a action chama `receiveUploads()` antes de ler os arquivos. Fora disso, o limite de 4,5 MB em `next.config.ts` recusa o envio.
- **Nova tentativa:** nada é gravado se um arquivo falhar, e só o que falta é reenviado. Se a action recusar o formulário antes de guardar os arquivos, ela chama `keep()` e a referência volta a valer.
- **Limites por pessoa em 24 horas:** 600 arquivos e 3 GB; sem uso, 100 arquivos e 300 MB. A referência vale 12 horas (reaproveitada em nova tentativa só na primeira). Sobras com mais de 24 horas saem na tarefa diária; na exclusão da conta, entram na fila de remoção.
- **Ninguém lê a passagem pelo cliente:** o bucket não tem política nenhuma, nem para o dono.
- **Exportações** (LGPD e CSV) são montadas por completo e só então transmitidas em pedaços (`fileResponse`). Transmitir enquanto lê o banco gastaria menos memória, mas uma falha no meio deixaria uma planilha cortada com cara de inteira. Assim todo erro aparece antes do primeiro byte.
- **Links de arquivo:** nenhuma página guarda URL assinada. Miniaturas apontam para `/api/arquivos`, que confere o acesso a cada abertura e assina por 60 segundos. Preferimos isso a só encurtar a validade: a página pode ficar aberta o dia todo, e quem perde o acesso deixa de ver na hora. Custa um pedido a mais por foto.
- **Anúncio:** o resumo do histórico mostra data e valores de cada correção de quilometragem, sem o motivo. O texto da autorização cita isso (consentimento `anuncio-2`).

## DT-023 — Cancelamento no fim do período, devolução e verificação da configuração (migration 1100)
- **Voltar ao Gratuito** para a cobrança no Asaas e, só com a confirmação dele, liga `subscriptions.cancel_at_period_end`. O plano vale até `current_period_end`, sem carência, e `org_plan_internal` já devolve o Gratuito no minuto seguinte; a tarefa diária (`finish_canceled_subscriptions`) só acerta o registro. A data vem do que foi pago (`paid_period_end`), não de cobrança adiada. A tela mostra o último dia inteiro.
- **Em atraso, ou plano dado pela equipe (sem período pago):** Gratuito na hora.
- **Limite de veículos do Gratuito não impede cancelar.** Obrigar a arquivar veículos para parar de pagar seria injusto. A conta fica acima do limite e só não cadastra outros, como já acontecia na suspensão. A mudança pela equipe continua respeitando o limite.
- **`gateway_subscription_id` fica vazio** ao cancelar, porque nada mais cobra (por isso a exclusão de conta não trava). `ended_gateway_subscription_id` liga o período à assinatura que o pagou: estorno ou contestação dela derruba o plano na hora, e contestação vencida o devolve se ainda houver período.
- **Contratar de novo antes do fim:** no mesmo plano, a primeira cobrança vence no dia em que o período acaba, então nenhum dia se perde. Em outro plano, a cobrança é hoje e os dias restantes se perdem: a pessoa precisa marcar que entendeu, e o servidor confere.
- **Mudança pela equipe** durante o período cancelado vale na hora e encerra o período. O Admin avisa.
- **Cartão avisa duas vezes** (confirmado e, semanas depois, recebido). Se a assinatura foi cancelada ou trocada nesse meio tempo, o segundo aviso marcava como "devolver" um pagamento que valeu. Agora `activated_at` separa os casos.
- **Devolução:** aparece em `/admin/assinaturas` o dinheiro recebido em assinatura cancelada ou trocada, inclusive de conta já excluída. Só financeiro e super administrador devolvem, com duas etapas, valor, conta, motivo e confirmação. Valor sempre total.
  - O pedido é gravado em `payment_refunds` antes de chamar o Asaas; um índice único impede dois pedidos vivos para a mesma cobrança.
  - Aceito não é devolvido. Conclui com o aviso `PAYMENT_REFUNDED` ou quando a consulta da cobrança no Asaas mostra a devolução concluída.
  - Sem resposta do Asaas, o pedido fica travado até "Conferir no Asaas" ou a tarefa diária descobrirem o que houve. Essas conferências só leem.
  - **Boleto** usa outro endereço e devolve um link: quem pagou informa a conta e envia documentos. A tela diz isso e mostra o link para enviar.
  - Nada é devolvido automaticamente.
- **Verificação:** `src/lib/setup/checks.mjs` serve ao `npm run verificar` e a `/admin/configuracao` (só super administrador). Nenhum texto contém valor de variável, e um teste cobra isso. No banco, `setup_status()` só responde à chave secreta, que já lê tudo.
- **Região:** `vercel.json` fixa `gru1`, a mesma do banco (`sa-east-1`). O Hobby da Vercel não serve: os termos restringem a uso pessoal ou não comercial.
- **Exclusão de conta:** o motivo da devolução, escrito pela equipe, é apagado. Valor, situação e datas ficam, como os pagamentos.

## DT-024 — Preços iniciais e limite mensal da IA (migration 1200)
- **Preços** definidos pela equipe em 30/12/2026, a pedido do Victor: Família R$ 14,90 por mês ou R$ 119 por ano; Frota R$ 129 ou R$ 1.290; Frota Pro R$ 399 ou R$ 3.990. Fontes e contas em `docs/PRECOS.md`. Mudam a qualquer momento em `/admin/planos`.
- **Frota Pro até 200 veículos.** Preço fixo sem teto deixaria 500 veículos pelo valor de 51.
- **IA por mês e por conta:** Gratuito 3, Família 10, Frota 30, Frota Pro 60, além do teto de 10 por dia. Só com o teto diário, uma conta Família no limite custaria mais do que paga.
- **Modelo:** mantido o padrão. Um modelo mais barato (`ANTHROPIC_MODEL`) só depois de comparar as respostas em relatos reais, porque o assunto envolve segurança.
- **Anexo que falha** depois de o serviço ser registrado leva ao histórico com aviso, em vez de voltar ao formulário, onde um novo envio duplicaria o registro.

## DT-025 — Estorno do período antigo depois de contratar de novo (migration 20261231000100)
- **Situação:** quem cancela e contrata de novo tem os dias já pagos somados ao plano novo. Se o pagamento antigo é contestado, esses dias ficam sem pagamento.
- **Decisão:** o plano novo está pago e não é cortado. O caso aparece em "Pagamentos para conferir", no Admin, uma vez por cobrança. Some sozinho se a contestação for vencida.
- **Por que não encurtar sozinho:** a próxima cobrança já está marcada no Asaas para o fim do período somado. Mudar a data só no EasyCARe deixaria os dois sistemas diferentes e tiraria acesso de quem está pagando.

## DT-026 — Banco BD-EasyCARe em us-east-2 e funções em cle1
- **Decisão do Victor (31/12/2026):** usar o projeto Supabase que já existia, BD-EasyCARe. Ele estava vazio e fica em `us-east-2` (Ohio). A região não muda depois de criado.
- **Funções da Vercel em `cle1`,** a região vizinha do banco. Substitui o `gru1` da DT-023. Cada página faz várias consultas: longe do banco, cada uma pagaria a viagem entre São Paulo e Ohio.
- **Dados fora do Brasil:** a Política de Privacidade informa a hospedagem nos Estados Unidos. A transferência internacional (LGPD, art. 33) entra na revisão jurídica.
- **Antes de abrir a clientes,** reavaliar a mudança para `sa-east-1`. Quanto menos dados, mais simples.
- **Migrations:** aplicadas pela integração do Supabase com o GitHub, a cada junção na `main`. Todas passam em transação única. O seed não roda na nuvem.

## DT-027 — Limites de abuso, falhas visíveis e site fora da busca (migrations 20261231000200 e 0300)
- **Pedidos LGPD:** um em aberto por tipo e por pessoa, detalhes até 2.000 caracteres. Sem teto diário, para não dificultar um direito. Situação, data e resposta são definidas pelo banco.
- **Agendamentos pedidos pelo cliente:** 3 sem resposta por veículo e oficina (contam os que esperam a oficina e os com novo horário proposto) e 10 pedidos em 24 horas por pessoa, 30 quando a conta tem o recurso `fleet_dashboard`. Cancelados contam no dia. Servidor e tarefas não têm limite.
- **Trava (`pg_advisory_xact_lock`) em vez de índice único:** cobre a contagem e não falha com linhas repetidas que já existam.
- **Consulta que falha vai para a tela de erro** (`mustData`), nunca vira lista vazia nem plano Gratuito. Exceção: endereço de foto, que é complemento.
- **Tarefa diária:** falha parcial responde 500 sem parar as outras. `job_runs` guarda 90 dias de execuções, só com contagens. `/admin/configuracao` alerta sem sucesso há mais de 26 horas.
- **Buscadores:** `X-Robots-Tag: noindex, nofollow` em todo o site até `ALLOW_INDEXING=true` (PUBLICAR, passo 12). O valor é lido na publicação.
- **Planos:** "Suporte prioritário" saiu da tela por não existir. Relatórios de gastos aparecem em todos, porque nunca foram restritos.

## DT-028 — Serviço entregue reinicia o plano (migration 20261231000500)
- **Vínculo é escolha da oficina.** Escolher um pedido do cliente no item do orçamento preenche a descrição e o item do plano; nada é ligado por semelhança de nome. `service_order_items.requested_service_id` guarda o serviço pedido que o item atende e só aceita serviço do agendamento da OS.
- **O cliente aprova o vínculo:** a tela mostra "Conta como: X no plano" e `quote_fingerprint` inclui o item do plano.
- **Entrega:** a regra fica no banco. `deliver_service_order` recusa marcar item recusado ou sem resposta, inclusive pelo serviço pedido (`PLAN_ITEM_NOT_APPROVED`), e exige em `p_confirm_unlinked` os pedidos sem vínculo (`UNLINKED_REQUESTS`). A confirmação vai para a auditoria da conta do cliente.
- **Custo total por km:** combustível, manutenção e distância saem dos mesmos trechos de tanque cheio a tanque cheio.
- **Permissão no veículo:** `vehicleAccess` lança quando a consulta falha; server action usa `accessError`, que devolve mensagem e preserva o formulário.

## DT-029 — Km de registro anulado, proposta de horário e vínculo gravado (migration 20261231000600)
- **Anular não muda a km sozinho.** `voided_km` diz se a km atual ainda é a do registro anulado (km e horário de criação iguais aos da leitura) e sugere a anterior. Quem corrige é `correct_odometer`, com motivo; nenhuma leitura é apagada. O aviso termina com a correção, com outro registro válido na mesma km ou com a confirmação de quem pode corrigir.
- **Horário proposto:** a oficina troca ou cancela (com motivo) enquanto o cliente não responde. `appointment_events` guarda cada horário e texto. O cliente aceita só o horário que estava na tela.
- **Fora do expediente** é aviso, não bloqueio: a oficina pode combinar uma exceção.
- **`requested_catalog_id`** guarda o item do plano do serviço pedido no momento do vínculo. Só o banco define, e ele só bloqueia. Um item recusado só é liberado pelo `catalog_id` de uma linha aprovada, que o cliente viu.
- **Números de formulário** passam por `src/lib/form-numbers.ts`: vazio é nulo, inválido ou negativo é erro do campo e nada é gravado.

## DT-030 — Resposta LGPD inteira e suspensão de oficina (migration 20261231000700)
- **Resposta ao titular** aparece inteira em Configurações (até 4.000 caracteres). O alerta só aponta para lá. Com provedor de e-mail, o texto inteiro também é enviado. Pedido encerrado não é reescrito.
- **Exclusão de conta:** `anonymize_user` tira o e-mail do banco, então exige antes `contacted_at` no pedido (`DSR_CONTACT_REQUIRED`). O banco grava quem contatou e quando, nunca o endereço. Respostas de pedidos anteriores saem na exclusão; a do pedido de exclusão fica como prova.
- **Suspender oficina** só por `set_workshop_status`, com motivo de 5 a 500 caracteres. O gatilho confere que o motivo entrou na auditoria na mesma transação, inclusive para a chave de serviço. O motivo não vai para a oficina nem para o cliente.
- **Avisos na mesma transação:** oficina, quem pediu o horário e titular, administradores e gestores das contas com horário futuro ativo ou OS aberta. Nada é cancelado.
- **Cliente de uma oficina** (agendamento, OS ou autorização) continua lendo o cadastro dela fora da aprovação (`is_workshop_customer`), para ver o nome e a situação.

## DT-031 — Um aviso não lido por item e totais completos (migration 20261231000800)
- **`notifications.item_key`** (pessoa + item do plano, prazo, garantia ou CNH) tem índice único entre os não lidos. O aviso novo marca o anterior da mesma pessoa como lido, sem apagar. E-mail e push continuam decididos pela `dedupe_key`.
- **Resolver marca como lido para a conta toda:** serviço registrado (se for o mais recente do item), ciclo do plano alterado, item desligado, prazo concluído, cancelado ou com nova data, CNH renovada.
- **O ciclo que volta traz o aviso de volta.** Ao anular um serviço, devolver a data de um prazo ou CNH ou religar um item, o último aviso daquele ciclo volta a ficar não lido, se ainda valer e só para quem continua cuidando do veículo. É a mesma linha: não há novo e-mail nem push. Prazo concluído ou cancelado não reabre.
- **Aviso de ciclo que já passou não entra:** a inserção não devolve linha e nada é enviado. Só a violação de `uq_notifications_dedupe` conta como "já enviado".
- **Mesma data e km:** vale o primeiro registro; um repetido não abre ciclo novo nem resolve aviso.
- **A pessoa só altera `read_at`** (permissão por coluna).
- **RLS dos registros** lê as contas da pessoa uma vez por consulta (`my_org_ids`), com a mesma regra de `is_org_member`.
- **Rascunho de conversa** sai do navegador ao sair, ao terminar a sessão e quando outra pessoa entra na aba. Com a conversa aberta, o texto fica na tela e volta a ser guardado quando a mesma pessoa entra de novo.
- **Totais** do Histórico vêm de `history_totals`, que respeita o RLS. O PostgREST corta em 1.000 linhas mesmo com `.limit` maior: soma e exportação usam `fetchAll`; lista usa `fetchPage` e `Pager`, que dizem o total.

## DT-032 — Regra do motorista, placa nos alertas e reenvio de e-mail (migration 20261231000900)
- **"Registrar só nos próprios veículos" limita o registro, não a consulta.** É o que a tela da frota promete, e o motorista tem o botão "Ver todos da conta". O banco já fazia isso (`can_log_vehicle`), então o acesso de leitura não mudou. Mudaram os textos (configuração, tela do motorista e auditoria) e o atalho de registro nos cartões, que sumia para quem podia registrar. A matriz por papel está em `1N_rodada6_test.sql`. A regra vale também para responder à oficina pelo veículo: cancelar ou aceitar horário, abrir e escrever em conversa e avaliar (`driver_blocked`). Quem fez o pedido ainda pode cancelá-lo. Orçamento, autorização e anúncio já exigiam gestor. Esconder veículos do motorista seria outra regra, com outro nome na tela.
- **Placa nos alertas só quando faz falta.** Alerta aparece em tela bloqueada e em caixa de e-mail. O nome é modelo e ano; a placa entra se outro veículo ativo da conta tiver o mesmo modelo e o mesmo ano, ou se faltar o ano em um deles. Vale para manutenção, prazo, garantia e lembrete de horário. O resumo da agenda da oficina continua sem placa.
- **E-mail que falhou** é tentado de novo na tarefa diária seguinte, até 3 tentativas e 4 dias. `claim_email_retry` reserva um por vez e confere de novo: aviso não lido (resolver também marca como lido), preferência, papel na conta e veículo ativo. Lembrete de horário não é reenviado, porque perde o sentido. O e-mail diz de que dia é o aviso.
- **Última tarefa do dia:** o reenvio para aos 240 segundos da execução, quando o provedor recusa por limite (429, sem gastar tentativa) ou quando ele não responde em 20 segundos.
- **Sem duplicar:** a reserva é gravada antes do envio. Se a tarefa cair no meio, o e-mail não sai de novo e o aviso continua no app. Falha de rede é repetida na hora com a mesma chave de idempotência do Resend. Resta um caso raro: as duas respostas se perderem depois de o e-mail ter saído.
- **Sem provedor** o envio fica como `skipped`, que nunca é reenviado. Push não tem reenvio.
- **Parâmetro repetido no endereço** (`?q=a&q=b`) chega como lista e derrubava a página. `single` fica com o primeiro, e um teste confere que toda página que lê `searchParams` o usa.
- **Oficinas do administrador:** a busca vale para nome, razão social e CNPJ, em páginas de 25, e mostra quantas achou em cada situação.

## DT-033 — Papel Leitura e catálogo por tipo de veículo (migration 20261231001000)
- **Leitura só consulta.** `driver_blocked` e `my_blocked_vehicles` passam a incluir o papel, em todos os veículos. Ele não abre nem escreve em conversa, não anexa, não avalia e não responde agendamento, nem o que pediu quando tinha outro papel. A recusa é `READ_ONLY_ROLE`. Continua lendo tudo e cuidando do próprio perfil. Matriz por papel em `1O_rodada7_test.sql`.
- **Catálogo por tipo:** só sai o que claramente não existe no tipo. Dos 51 itens, saíram três, todos da moto: ar-condicionado, filtro de cabine e direção hidráulica. Na dúvida, o item fica (rodízio, pivôs e terminais existem em algumas motos). A migration só muda linha com o `applies_to` da instalação.
- **O que o veículo já usa continua visível.** `catalog_in_use` devolve os itens fora do tipo com intervalo, registro, agendamento, OS ou previsão calculada. Previsão vazia, que toda moto já tinha, não conta como uso: fica no banco e sai da tela.

## DT-034 — Redesenho "Estrada e placa" (substitui a DT-011 e a parte visual da DT-012)
- **Por quê:** Victor pediu interfaces mais autênticas, com interações mais profissionais. O visual anterior tinha o mesmo cartão em toda tela, letra de programador nos números e um menu de 27 itens.
- **Letra:** Barlow e Barlow Semi Condensed, inspiradas em placas de carro e sinalização. Os números usam algarismos de largura fixa no lugar da fonte mono.
- **Cores:** continuam marinho, azul-claro, verde-água e branco em detalhe. As cores de estado não mudaram e coincidem com as das placas de estrada.
- **Início:** a estrada mostra o veículo e uma placa por manutenção, na ordem em que vence. A distância entre placas não é escala, e a escala real continua na página do veículo.
- **Menu:** separado em Garagem e Oficina, com conta, assinatura e tema em um menu próprio. No celular, a barra de baixo tem o registro rápido no meio.
- **Registro rápido:** atualiza a quilometragem de qualquer tela. A regra continua no banco e na mesma ação do servidor. Some para o papel Leitura.
- Guia para telas novas: `docs/DESIGN.md`.

## DT-035 — Jet ski, lancha e elétricos (migrations 20270102000100 e 20270102000200)
- **Embarcação conta horas de motor.** `current_km` e as colunas `km` guardam horas quando o tipo é `jetski` ou `boat`. Uma coluna nova duplicaria o motor de previsões, o histórico e os relatórios. Quem mostra o número usa `formatUsage` e `usageUnit` (`src/lib/usage.ts`); a API e as planilhas dizem a unidade.
- **Identificação:** inscrição na Marinha (`hull_registration`) no lugar da placa. Uma regra do banco impede as duas juntas.
- **Trocar carro por embarcação** só antes da primeira leitura (`USAGE_UNIT_LOCKED`): 45.000 km virariam 45.000 horas.
- **Fora da embarcação:** quilometragem por GPS, que mede distância e não horas. O banco recusa. Os classificados entraram na DT-042.
- **Prazos próprios:** documento da embarcação (TIE ou TIEM) e seguro obrigatório DPEM. A data é sempre a do documento da pessoa.
- **Energia:** o catálogo ganhou itens de alta tensão, casco e propulsão. Elétrico não recebe óleo do motor, vela e afins. Nenhum item veio com intervalo: sem fonte do fabricante, fica "não configurado".

## DT-036 — Preenchimento rápido e opções de leitura
- **CEP e CNPJ:** ViaCEP e BrasilAPI, gratuitos e sem chave, chamados pelo servidor com limite por pessoa. Se falharem, a pessoa preenche à mão. Nada é gravado sem ela salvar.
- **CPF de MEI:** o nome empresarial pode terminar com o CPF do dono. O servidor o retira antes de preencher.
- **CNPJ com letras** (emitido desde julho de 2026) é aceito. Na contratação do plano ele passa pela nossa conferência; se o Asaas o aceita ainda não foi verificado.
- **Marcas e modelos** são sugestões de digitação, nunca uma lista fechada, e não trazem dado técnico.
- **Leitura:** tamanho do texto, alto contraste e menos movimento, guardados no aparelho e aplicados antes da primeira pintura (`src/app/accessibility.css`). Animação em JavaScript consulta `prefersLessMotion()`.

## DT-037 — Interface "Raio-X": o veículo em 3D (substitui a DT-034)
- **Por quê:** Victor achou a DT-034 genérica, com cara de IA, e pediu algo autêntico e mais futurista, com animações e efeitos. A paleta ficou.
- **O que muda:** o veículo em 3D com a lataria transparente vira o centro do Início, da página do veículo, da garagem, da oficina e da frota. Cada sistema acende na cor da situação calculada pelo motor de manutenção.
- **WebGL2 próprio, sem three.js.** Geometria gerada em código, sem arquivo de modelo para baixar nem licença de terceiro. Custa manter os desenhos à mão em `models.ts`. O código só é carregado quando a cena aparece.
- **Um contexto por cena e um estúdio para todos os retratos**, porque o navegador limita contextos WebGL por página.
- **Viagem no tempo** repete a regra de situação do banco na tela, só para mostrar o futuro. O que vale hoje continua vindo do banco.
- **Desenho derrubado pelo navegador** recomeça até duas vezes; depois disso, fica a silhueta com as situações em texto.
- **Sem WebGL ou com "reduzir movimento"** tudo continua em texto e botões.
- **Menu flutuante** no lugar da barra lateral e da barra do topo. Mesma navegação no computador e no celular.
- **Tema escuro por padrão.** Quem escolheu claro ou escuro continua com ele. "Do aparelho" antes não deixava registro, então quem usava essa opção também abre no escuro e precisa escolhê-la de novo; agora ela é gravada.
- **Saira** no lugar da Barlow, com uma fonte variável só.

## DT-038 — Oficina atende cliente que não usa o app (migration 20270102000300)
- **Conta sem membros.** O cadastro de balcão cria uma `organizations` sem titular, ligada a uma única oficina (`walk_in_workshop_id`). Assim OS, entrega, histórico e garantia usam as regras de sempre. Tabelas paralelas duplicariam tudo isso. Limites: 150 cadastros por dia e 50 veículos por cliente.
- **Quem usa o app continua decidindo só pela conta.** As funções novas recusam veículo de conta com titular.
- **Link da OS:** 60 dias, só o hash fica guardado, a oficina encerra quando quiser. Mostra placa mascarada e nenhum contato. Quem está na conta da oficina vê a página, sem responder. Abrir o WhatsApp leva o texto pronto; quem envia é a pessoa.
- **O link não prova quem respondeu.** Ele guarda nome, data, itens e valores vistos, e a origem aparece em toda tela. Confirmação por SMS ou WhatsApp exige serviço pago.
- **Resposta por telefone** é registrada pela oficina com justificativa, no nome de quem registrou, e aparece assim também para o cliente.
- **Agendamento pela oficina** nasce confirmado e disputa as mesmas vagas do app.
- **LGPD:** responsável ou gerente remove os dados do cliente, depois de encerrar OS e horários. Saem nome, contato, placa, fotos, arquivos, avisos e todo texto livre (observação, diagnóstico, condição de garantia); ficam itens, peças, datas e valores. O cadastro removido não volta a ser usado. O cadastro também não muda de oficina: isso passaria o controle dele para outra equipe.
- O cliente assumir o veículo na própria conta veio na DT-041.

## DT-039 — Arquivos da OS (migration 20270102000300)
- Fotos de antes, durante e depois, nota fiscal, laudo e outros, até 60 por OS. Cada arquivo é visível ao cliente ou interno.
- **OS encerrada é registro:** nada é apagado nem escondido. Nota fiscal ainda pode entrar depois da entrega, e um arquivo interno pode ser liberado.
- Cliente do app vê na OS dele; cliente sem o app, pelo link. Nos dois casos o acesso é conferido a cada abertura e a URL vale 60 segundos.

## DT-040 — O orçamento no veículo e a cena em aparelho lento (migration 20270102000400)
- **Página pública da OS:** mostra as etapas e o veículo em 3D com as peças do orçamento acesas. Desmarcar um item apaga a peça. Para isso `order_by_link` passou a informar o sistema de cada item e se o veículo é elétrico; nenhum dado pessoal a mais.
- Item sem vínculo com o catálogo não tem peça para acender. A legenda fala só do desenho, e a lista continua sendo o que vale.
- **Aparelho lento:** depois de alguns quadros acima de 80 ms a cena baixa a nitidez; se continuar lenta, mostra o resultado em um quadro só, como em "reduzir movimento". Vale até a página ser aberta de novo.

## DT-041 — O cliente assume o veículo cadastrado pela oficina (migration 20270102000500)
- **O link não prova quem é.** Quem abre o link da OS e entra na conta só pede. O responsável ou o gerente vê nome e e-mail e confirma ou recusa, o mesmo papel que remove os dados do cliente: entregar o histórico à pessoa errada não tem volta. O resto da equipe vê apenas que há um pedido.
- **Um pedido pendente por cadastro**, até 3 por conta no mesmo link, 10 por link e 10 por conta em 24 horas. Sem resposta em 7 dias, deixa de bloquear outro. Quem pediu pode desistir. Quem trabalha na oficina não pede.
- **Ao confirmar, tudo muda junto:** veículos, agendamentos, histórico e trilha de auditoria vão para a garagem pessoal. O cadastro vira cliente do app, unido ao que já existir. Horário em aberto passa a ser do cliente, como se ele tivesse marcado; o concluído guarda quem marcou, e a auditoria registra a troca. A conta de balcão é apagada só depois de conferir que nada ficou nela.
- **Histórico não é reescrito:** só durante a confirmação os gatilhos deixam trocar o dono da linha e, no horário em aberto, quem o pediu.
- **Sem vaga no plano ou com a mesma placa ativa na conta, nada muda.** Os dois lados são avisados. Não há mesclagem de veículos.
- **OS e acesso:** as OS continuam na oficina, e os links são encerrados. A oficina mantém o acesso ao veículo até o cliente retirar.
- **O link não passa pelo login:** fica em cookie HttpOnly por 24 horas, apagado ao concluir o pedido ou sair da conta, e o `next` leva só `/os/voltar`. O cookie vale para o site todo porque o Next monta o destino dentro do pedido de `/entrar`.
- **LGPD:** o pedido sai com a remoção do cadastro ou a exclusão da conta, que também limpa as respostas dadas antes pelo link ou no balcão.

## DT-042 — Jet ski e lancha nos classificados (migration 20270102000600)
- **A análise confere o título de inscrição (TIE ou TIEM) e a inscrição cadastrada.** Não há placa, RENAVAM nem Detran, e os textos dizem Marinha. Não é consulta oficial.
- **Número do casco é opcional e sem formato fixo.** Não achamos fonte oficial de que ele conste em todo título. Quando informado, é cifrado como o chassi.
- **A verificação reaproveita as colunas:** `plate` guarda a inscrição e `chassis_cipher`, o número do casco. O banco recusa RENAVAM em embarcação e continua exigindo os dois no carro.
- **Inscrição parcial no anúncio**, como a placa, e travada enquanto ele estiver em análise ou no ar.
- **Km e horas não se comparam.** Com todos os tipos na busca, limite e ordem por km valem só para quem roda em km. Ao trocar entre os dois grupos, o limite digitado sai do filtro. Na comparação misturada, ninguém ganha destaque em uso.

## DT-043 — Recebimentos da oficina (migration 20270102000700)
- **É anotação, não cobrança.** A oficina registra valor, forma e data do que recebeu. Nenhum dinheiro passa pelo EasyCARe, e a tela diz isso.
- **Limite é o saldo aprovado, já com desconto.** Sinal vale antes de o serviço ficar pronto. A trava na OS impede que dois registros simultâneos passem do total, e a chave do formulário impede o envio repetido.
- **Nada se apaga.** Erro se anula com motivo de lista fechada, sem texto livre, para não guardar dado do cliente.
- **Devolução é registro próprio:** sai do recebido no mês em que aconteceu e não faz a OS voltar a dever, mas o valor devolvido pode ser pago de novo, como no estorno do cartão seguido de Pix. Um pagamento já devolvido só é anulado depois da devolução.
- **Quem vê:** responsável, gerente e atendente. Anular e devolver são de responsável e gerente. Mecânico não lê. O cliente lê um resumo desde a DT-045.
- **OS encerradas antes desta versão** não entram em "A receber" até o primeiro registro: não sabemos se foram pagas.
- **Sem acesso ao veículo, a dívida continua na lista, sem placa nem modelo.**

## DT-044 — Estoque de peças da oficina (migration 20270102000800)
- **O saldo é a soma das movimentações**, que não mudam nem somem. Entrada, saída e contagem passam por uma função no banco; ninguém escreve o saldo direto. Errou, registra uma contagem.
- **Três números:** total, separadas (aprovadas pelo cliente em OS aberta) e livres. A peça já instalada continua no total até a entrega, por isso a contagem pergunta quantas separadas já saíram da prateleira. O aviso de repor usa as livres.
- **A baixa acontece na entrega do veículo**, uma vez por item. Orçamento não aprovado e OS cancelada não mexem no estoque.
- **A entrega não para por falta de contagem.** Se sair mais peça do que o registrado, o saldo fica negativo e a tela pede a contagem. Já a saída manual não passa do que há.
- **Peça se desativa, não se apaga**, para não perder o histórico.
- **Quem faz:** responsável, gerente e atendente alteram; mecânico consulta e usa a peça na OS. O cliente não vê o estoque.
- **O preço da peça no orçamento é cópia**, e mudar o cadastro não altera OS existente. Custo de compra e fornecedor ficaram de fora.

## DT-045 — O cliente vê o pagamento registrado (migration 20270102000900)
- **Onde:** na OS da conta e no link da OS. Mostra o que foi pago e devolvido, por forma e data, e o que falta do que o cliente aprovou.
- **Sem registro, nada aparece.** O app não diz que alguém deve só porque a oficina não anotou.
- **Anulado não aparece**, nem quem registrou nem o motivo: são assuntos da oficina. A tela da oficina avisa que o cliente vê os registros.
- **A tabela continua fechada ao cliente.** Ele recebe só o resumo montado pelo banco, e o link segue as mesmas travas de prazo e encerramento.
