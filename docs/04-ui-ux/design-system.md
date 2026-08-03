# Design System — EasyCARe

## Identidade Visual

Confiabilidade técnica e transparência. Visual objetivo, orientado a dados (KM, valores, datas), sem excesso de decoração. Projeto **web responsivo** — o mesmo visual deve funcionar bem de 320px (celular) a 1920px (desktop).

## Tipografia

```css
--font-family-base: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
--font-family-mono: "SF Mono", "Roboto Mono", monospace; /* KM, valores, placas */
```

| Papel | Tamanho | Peso |
|---|---|---|
| H1 | 32px | 700 |
| H2 | 24px | 700 |
| H3 | 20px | 600 |
| Corpo | 16px | 400 |
| Legenda | 14px | 400 |
| Dado numérico destacado | 18px | 600, mono |

## Cores

Paleta alinhada à logo oficial (`assets/brand/LogoEasyCARe.png`, incorporada em 2026-08-03) — navy transmite segurança/confiança, verde-água (accent) transmite tecnologia/clareza. Substitui a paleta azul/laranja original desta seção, que precedia a logo.

```css
--color-primary: #123C61;      /* navy da logo — confiança/segurança */
--color-primary-dark: #0B2A46;
--color-primary-light: #E4ECF3;
--color-accent: #14A487;       /* verde-água da logo — tecnologia/clareza */
--color-accent-dark: #0E7C64;
--color-accent-light: #DFF7F0;
--color-secondary: #EA580C;    /* ação/urgência (alertas, ex: manutenção atrasada) */
--color-success: #16A34A;
--color-warning: #D97706;
--color-danger: #DC2626;
--color-text: #1F2937;
--color-text-muted: #6B7280;
--color-bg: #FFFFFF;
--color-bg-alt: #F9FAFB;
--color-border: #E5E7EB;
```

## Espaçamentos e Grid

Escala em múltiplos de 4px. Container máximo 1200px. Mobile-first: breakpoints `sm` (≥640px), `md` (≥768px), `lg` (≥1024px).

## Componentes-chave

- **VehicleCard**: foto, marca/modelo/ano, KM atual, badge de status de manutenção.
- **ServiceTimeline**: linha do tempo cronológica de serviços de um veículo.
- **QuoteApprovalModal**: resumo claro (valor, descrição, oficina) antes da aprovação — ação financeira exige clareza extra.
- **Chat**: indicação visual distinta para anexos (foto/documento) vs. texto.
- **Tabelas de relatório**: colapsam para cartões em telas pequenas.

## Estados Obrigatórios

- Loading: skeleton screens para listas, spinner com `aria-live="polite"` para ações pontuais.
- Vazio: sempre com ação sugerida (ex: "Nenhum veículo cadastrado ainda. Cadastrar veículo.").
- Erro: mensagem clara e não técnica, com ação de recuperação.

## Acessibilidade

WCAG 2.1 AA, contraste mínimo 4.5:1, navegação completa por teclado, área mínima de toque 44x44px (mesmo em web, considerando uso via celular).
