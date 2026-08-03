# Arquitetura — EasyCARe

## Visão Geral

Projeto **exclusivamente web** — uma SPA responsiva que funciona em qualquer dispositivo (desktop, tablet, celular) através do navegador, sem necessidade de app nativo.

Arquitetura cliente-servidor: frontend (React + TypeScript) consome uma API REST (Node.js/Express + TypeScript), que acessa PostgreSQL e um object storage para fotos/documentos.

```mermaid
flowchart LR
    subgraph Cliente["Navegador (React SPA responsiva)"]
        A[Pages] --> B[Features]
        B --> C[Components - Atomic Design]
        B --> D[Hooks customizados]
        D --> E[Services - API client]
    end

    E -->|HTTPS / JSON| F[API REST - Express]
    E -->|Upload via URL assinada| G[(Object Storage)]

    subgraph Servidor["Backend"]
        F --> H[Controllers]
        H --> I[Services de domínio]
        I --> J[Repositories]
    end

    J --> K[(PostgreSQL)]
```

## Frontend

- SPA React, responsiva e mobile-first — mesma base de código atende qualquer tamanho de tela.
- Organização por `features` (veículos, orçamentos, ordens de serviço, oficinas, chat, relatórios).
- Atomic Design para componentes genéricos (`atoms`/`molecules`) e organisms específicos de domínio.
- Estado: Context API para estado global leve (autenticação); hooks customizados para estado de servidor.

## Backend

```
routes → controllers → services (regra de negócio) → repositories (acesso a dados) → banco
```

## Armazenamento de Arquivos

Fotos de veículo, garantias, notas fiscais e checklist: backend gera URL assinada → frontend faz upload direto ao storage → backend salva apenas a referência no banco.

## Fluxo de Autenticação

```mermaid
sequenceDiagram
    participant U as Usuário (proprietário/oficina)
    participant F as Frontend (navegador)
    participant A as API
    participant DB as PostgreSQL

    U->>F: Insere e-mail/senha
    F->>A: POST /api/v1/auth/login
    A->>DB: Busca usuário por e-mail
    A->>A: Compara hash (bcrypt)
    A-->>F: Access token (JWT, 15min) + Refresh token (cookie HttpOnly)
    F->>A: Requisições autenticadas (Authorization: Bearer)
```

## Fluxo — Orçamento até Serviço Concluído

```mermaid
sequenceDiagram
    participant P as Proprietário
    participant O as Oficina
    participant API as API
    participant DB as PostgreSQL

    P->>API: POST /vehicles/:id/quote-requests
    API->>DB: Cria quote_request (status: pending)
    O->>API: POST /quote-requests/:id/quotes
    API->>DB: Cria quote (status: sent)
    P->>API: PATCH /quotes/:id/approve
    API->>DB: quote.status = approved
    O->>API: POST /quotes/:id/service-orders
    API->>DB: Cria service_order (status: scheduled)
    O->>API: PATCH /service-orders/:id/complete
    API->>API: calcula platform_fee = final_value * 0.15
    API->>DB: service_order.status = completed + registro financeiro
```

## Camadas e Responsabilidades

| Camada | Responsabilidade | Não deve fazer |
|---|---|---|
| Routes | Mapear URL → controller, middlewares | Regra de negócio |
| Controllers | Orquestrar entrada/saída HTTP | Acesso direto ao banco |
| Services | Regras de negócio | Formatar resposta HTTP |
| Repositories | Queries e persistência | Regra de negócio |
| Frontend Services | Comunicação com API/storage | Manipular DOM diretamente |
| Components | Renderização e interação de UI | Chamadas de API diretas |

Ver `docs/06-banco-de-dados/` para o schema completo e `docs/05-api/` para o contrato de endpoints.
