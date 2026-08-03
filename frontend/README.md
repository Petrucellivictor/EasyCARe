# frontend/

SPA React + TypeScript + Tailwind — produto **exclusivamente web**, responsivo.

Nenhum código foi escrito ainda (fase de fundação). Estrutura preparada conforme `docs/03-arquitetura/estrutura-de-pastas.md`:

```
src/
├── components/{atoms,molecules}   # Genéricos, reutilizáveis, sem lógica de negócio
├── features/{vehicles,quotes,service-orders,shops,chat,reports}
│   └── cada feature: components/ hooks/ services/
├── hooks/          # Hooks genéricos (useDebounce, usePagination)
├── contexts/         # AuthContext, NotificationContext
├── services/           # api-client base
├── pages/                # Composição de rotas
├── types/                  # Tipos de domínio (Vehicle, Quote, ServiceOrder...)
├── constants/                # PLATFORM_FEE_PERCENTAGE, labels de status
├── utils/                       # formatCurrency, formatKm
└── assets/
```

Ver `.claude/agents/frontend.agent.md` e `.claude/skills/react.skill.md`, `typescript.skill.md`, `tailwind.skill.md` antes de implementar.
