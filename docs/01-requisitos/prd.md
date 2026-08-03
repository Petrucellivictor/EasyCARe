# PRD — Requisitos do Produto — EasyCARe

## Funcionalidades

### Para proprietários
- Cadastro e login.
- Cadastro de veículo(s): marca, modelo, ano, combustível, câmbio, motorização, KM atual, KM médio semanal, tipo (carro/moto/caminhão/ônibus).
- Solicitação de orçamento a uma oficina.
- Aprovação digital de orçamento.
- Agendamento de serviço.
- Notificações de manutenção preventiva (tempo/KM).
- Chat com a oficina.
- Upload de fotos do veículo e documentos de garantia.
- Histórico completo de serviços do veículo.
- Exportação de relatórios (PDF/Excel).
- Confirmação do meio de pagamento ao concluir um serviço.

### Para oficinas
- Cadastro da oficina e equipe.
- Gestão de clientes e veículos vinculados.
- Criação e envio de orçamentos.
- Registro de serviços realizados (data, tipo, valor, descrição).
- Checklist de entrada do veículo (opcional).
- Chat com o proprietário.
- Upload de fotos/documentos vinculados ao serviço.
- Registro do meio de pagamento e valor final.
- Relatórios de serviços e faturamento (PDF/Excel).
- Alertas de veículos de clientes próximos da revisão.

## Escopo do MVP

- Cadastro/login de proprietários e oficinas.
- Cadastro de veículos.
- Fluxo orçamento → aprovação → agendamento → serviço concluído.
- Registro do meio de pagamento (sem gateway real).
- Histórico básico de serviços.

## Fora do escopo (nesta fase)

- Processamento real de pagamento (gateway/split automático).
- Aplicativo mobile nativo — **decisão confirmada: projeto é web apenas**, responsivo para funcionar em qualquer dispositivo via navegador.
- IA para previsão de falhas mecânicas.
- Marketplace público de oficinas.
- Integração com seguradoras, montadoras e frotas.

## Requisitos Funcionais

- RF01: Cadastro e login de proprietários e oficinas (e-mail/senha).
- RF02: Cadastro completo de veículo com todos os atributos especificados.
- RF03: Solicitação de orçamento pelo proprietário.
- RF04: Envio de orçamento pela oficina e aprovação digital pelo proprietário.
- RF05: Registro de serviço realizado, vinculado ao veículo e ao orçamento/agendamento original.
- RF06: Upload de fotos do veículo e documentos de garantia.
- RF07: Notificações automáticas de manutenção preventiva (tempo/KM).
- RF08: Chat entre proprietário e oficina, vinculado a um veículo/serviço.
- RF09: Exportação de relatórios de histórico e gastos em PDF e Excel.
- RF10: Registro do meio de pagamento ao concluir um serviço.
- RF11: Cálculo e registro da taxa de 15% sobre o valor final de cada serviço concluído.

## Requisitos Não Funcionais

- RNF01: Responsivo, 320px a 1920px, mobile-first — **web único**, funcionando em todos os dispositivos via navegador.
- RNF02: WCAG 2.1 nível AA.
- RNF03: Dados financeiros com trilha de auditoria (nunca sobrescritos sem histórico).
- RNF04: Tempo de resposta da API < 500ms em 95% das requisições sob carga normal.
- RNF05: Upload de arquivos validado (tipo, tamanho) e armazenado com segurança.
- RNF06: TypeScript strict, sem uso de `any`, em todo o frontend e backend.
