# Guia de design: "Raio-X" (DT-037)

O veículo é a interface. Ele aparece em 3D, com a lataria transparente, e cada peça acende na cor da situação da manutenção. O resto da tela serve a ele.

## O veículo em 3D (`src/components/twin/`)
- `TwinScene`: a cena completa, com peças clicáveis, etiquetas e a fita "Viagem no tempo". Uma por tela, no Início e na visão geral do veículo.
- `TwinShot`: retrato parado, para cartões e cabeçalhos. `solid` fecha a lataria e serve quando não há situação a mostrar. Uma lista longa só desenha o que está perto da tela.
- `QuoteTwin` (`components/workshop`): o orçamento no veículo. Acende, no azul de programada (o mesmo da OS na oficina), as peças dos itens ligados ao catálogo e apaga a de quem o cliente desmarca.
- `PartShot`: a peça sozinha, nas listas de manutenção.
- `TwinIdle`: o veículo girando devagar, só na entrada.
- O desenho é genérico por tipo de veículo. Não representa a marca nem o modelo, e a tela não promete isso.
- **A cena nunca é o único caminho.** Toda informação dela também está em texto ou em botão fora do desenho. Sem WebGL, entra a silhueta.
- Uma peça só muda de cor pela situação real. Sem plano, fica cinza.
- A "Viagem no tempo" usa a média semanal e os intervalos do plano (`lib/maintenance/travel.ts`). Sem média, anda só em quilômetros: a data e os limites por tempo ficam parados, e a tela avisa. A conta parte da quilometragem estimada de hoje.

## Letra
- **Saira**, com largura variável. Títulos (h1 a h3, `font-display`) mais estreitos, texto normal.
- Números, placas e valores com a classe `num`. Saira é larga: valor em dinheiro leva `whitespace-nowrap` e espaço para caber.
- Título de página 34/46px pelo `PageHeader`. Seção `text-[22px]`, bloco lateral `text-[19px]`. Texto corrido 15 ou 16px. Nada abaixo de 13px, salvo a faixa "BRASIL" da placa.
- Sem frases todas em maiúsculas e sem letras afastadas.

## Cor
- Marinho, azul-claro e verde-água. O tema **escuro é o padrão**; o claro e o do aparelho ficam em Tema.
- Verde-água é a ação de registrar e a marca do que está ativo.
- Cores de estado só dizem estado. Nunca decoram.

## Forma
- `card` 12px, sem contorno forte; botão e campo 10px. Pílula só em selo.
- Coisas da mesma lista ficam em um painel só, com linhas divididas.
- Não repetir a mesma grade de cartões iguais. O que mais importa na tela tem mais tamanho.

- Lista de escolha e caixa de marcar têm desenho próprio em `globals.css`. Não estilize uma por uma.
- Não deixe texto importante cortado com reticências no celular: quebre a linha ou empilhe.

## Navegação
- `AppNav`: cabeçalho discreto e menu flutuante embaixo, igual no computador e no celular. "Mais" abre o mapa com todas as telas.
- O registro rápido fica no centro do menu. Some para quem só lê.

## Movimento
- Movimento mostra de onde a coisa veio: a marca do menu desliza, a página entra de baixo, a peça escolhida vem para a frente.
- Interface abaixo de meio segundo. Só a cena 3D tem tempos maiores.
- Com "reduzir movimento" ligado, nada gira, desliza ou varre sozinho.
- A cena para de desenhar fora da tela. Em aparelho lento ela baixa a resolução e, se não bastar, troca o movimento por um quadro só: a página vem antes do efeito.

## Interação
- A linha inteira da lista é clicável e a ação mais comum fica na própria linha.
- Uma ação principal por tela (`primary`). O resto é `secondary`, `ghost` ou a classe `link`.
- Ação sem volta pede confirmação com `ConfirmForm`, no lugar. Janela só quando a tarefa pede foco, com `useDialogFocus`.
- O texto diz o que acontece: "Salvar quilometragem", e não "Enviar". Vazio diz o que fazer em seguida.

## Limites
WCAG AA, alvo de toque de 44px, 390px primeiro, claro e escuro, sem rolagem lateral da página.
