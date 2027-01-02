# Guia de design: "Estrada e placa" (DT-034)

A linguagem vem do mundo do app: placa de carro, sinalização de estrada, painel do veículo, quadro da oficina. Não de um painel genérico.

## Letra
- **Barlow** no texto e **Barlow Semi Condensed** (`font-display`, já aplicada em h1 a h3) nos títulos. As duas nasceram de placas e sinalização.
- Números, placas e valores com a classe `num`.
- Título de página 32/40px pelo `PageHeader`. Título de seção `text-[22px] font-bold`; de bloco lateral `text-[19px] font-bold`. Texto corrido 15 ou 16px. Nada abaixo de 13px, salvo a faixa "BRASIL" da placa.
- Peso máximo `font-bold`. Sem frases todas em maiúsculas e sem letras afastadas.

## Cor
- Marinho, azul-claro e verde-água. Branco só em detalhe. Verde-água é ação em fundo escuro e marca do item ativo; em fundo claro a ação principal é marinho.
- Cores de estado só dizem estado. Nunca decoram.
- Fundo marinho (`road-sky`, `bg-rail`) só para o que representa o veículo na estrada. Uma cena por tela, no máximo.

## Forma
- Cartão 12px (`card`), botão e campo 10px, cena 16px. Pílula só em selo de estado.
- Coisas da mesma lista ficam em **um painel só**, com linhas divididas (`card divide-y divide-slate-200`), e não em um cartão para cada item.
- Não repetir a mesma grade de cartões iguais. O que mais importa na tela tem mais tamanho.
- Ícone só quando ajuda a reconhecer. Sem quadradinho colorido em volta de todo ícone.

## Interação
- A linha inteira da lista é clicável e a ação mais comum fica na própria linha.
- Uma ação principal por tela (`primary`). O resto é `secondary`, `ghost` ou a classe `link`.
- O registro rápido (`openQuick`, `QuickButton`) atualiza a quilometragem sem sair da tela.
- Ação sem volta pede confirmação com `ConfirmForm`, no lugar. Janela só quando a tarefa pede foco, com `useDialogFocus`.
- Movimento só quando explica algo: a folha que sobe, o veículo que chega. Sempre abaixo de 1 segundo.
- O texto diz o que acontece: "Salvar quilometragem", e não "Enviar". Vazio diz o que fazer em seguida.

## Peças prontas
`PageHeader`, `Card`, `EmptyState`, `Notice`, `Stat`, `buttonClass` (`ui/primitives`); `RoadScene` e `RoadVehicle`; `VehicleRows`; `Plate`; `Odometer`; `StatusLight` e `StatusBadge`; `Tabs` (`ui/Tabs`) para abas sublinhadas.

## Limites
WCAG AA, alvo de toque de 44px, 390px primeiro, claro e escuro, sem rolagem lateral da página.
