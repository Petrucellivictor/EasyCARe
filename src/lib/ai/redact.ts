/**
 * Tira do texto livre o que identifica pessoas ou o veículo antes de sair do servidor.
 * Usa os nomes que a conta já conhece e padrões de escrita. Nome fora desses padrões
 * pode passar, e a tela de autorização avisa disso.
 */
const WORD = "[\\p{L}\\p{M}'’-]";
const NAME = `\\p{Lu}${WORD}+(?:\\s+(?:d[aeo]s?|e)\\s+\\p{Lu}${WORD}+|\\s+\\p{Lu}${WORD}+)*`;

/** Prenomes comuns no Brasil. Ficam de fora os que também são carro, cidade ou palavra comum (Mercedes, Vitória, Rosa). */
const FIRST_NAMES = ("Adriana Adriano Alan Alessandra Alessandro Alex Alexandre Alice Aline Amanda Ana Anderson André Andréa Andreia Ângela Antônia Antônio Arthur Artur Beatriz Benedito Bernardo Bianca Bruna Bruno Caio Camila Carla Carlos Carolina Cauã Cecília Célia César Cíntia Cláudia Cláudio Cristiane Cristiano Cristina Daniel Daniela Danilo Davi David Débora Denise Diego Diogo Douglas Edson Eduarda Eduardo Elaine Eliane Elisa Emanuel Emerson Enzo Érica Érika Fabiana Fabiano Fábio Felipe Fernanda Fernando Flávia Flávio Francisca Francisco Gabriel Gabriela Geraldo Gilberto Giovana Giovanna Guilherme Gustavo Heitor Helena Henrique Hugo Igor Isabel Isabela Isabella Ivan Jair Janaína Jaqueline Jéssica Joana João Joaquim Jorge José Josefa Juliana Juliano Júlia Júlio Karina Kátia Kelly Laís Larissa Laura Leandro Leonardo Letícia Lívia Lorena Lourdes Luan Lucas Lúcia Luciana Luciano Luís Luísa Luiz Luiza Luzia Manoel Manuel Manuela Marcela Marcelo Márcia Márcio Marcos Maria Mariana Marina Mário Marlene Marta Mateus Matheus Maurício Mauro Melissa Michele Michelle Miguel Mônica Murilo Natália Nathália Nicole Osvaldo Otávio Pamela Patrícia Paula Paulo Pedro Priscila Rafael Rafaela Raimunda Raimundo Raquel Raul Regina Reginaldo Renan Renata Renato Ricardo Rita Roberta Roberto Robson Rodrigo Rogério Ronaldo Rosana Rosângela Samuel Sandra Sebastião Sérgio Silvana Sílvia Simone Sofia Sônia Sophia Sueli Suzana Taís Tatiana Tatiane Teresa Thaís Thiago Tiago Valentina Valéria Vanessa Vera Verônica Vinícius Vitor Víctor Victor Wagner Wellington Wesley William Willian Yasmin Yuri").split(" ");
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "");
const names = [...new Set(FIRST_NAMES.flatMap((n) => [n, plain(n)]))];
const either = (list: string[]) => `(?:${list.join("|")})`;

const TECH = "\\s*(?:km|quil|rpm|giros|mil\\b|ml\\b|litros?\\b)";
const RULES: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[e-mail]"],
  [/(https?:\/\/|www\.)\S+/gi, "[link]"],
  [/\b(renavam|cpf|cnh|rg|cnpj)\b([^\p{L}\d]|\b(é|e|do|da|n|no|num|número|numero|nº|n°)\b){0,8}\d[\d.\/ -]{4,18}[\dxX]\b/giu, "[documento]"],
  [/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, "[documento]"],            // CNPJ
  [/(?<![\d.,])\d{3}[.\s]?\d{3}[.\s]?\d{3}[\s.-]{0,3}\d{2}(?![\d])/g, "[documento]"],                     // CPF, CNH, RENAVAM (11 dígitos)
  [/\b\d{2}\.\d{3}\.\d{3}-[\dxX]\b/g, "[documento]"],                       // RG
  // Inscrição de embarcação na Marinha, depois do nome do documento (o formato muda por Capitania).
  [/(?<![\p{L}\d[])(inscri[çc][ãa]o|tiem?)(?![\p{L}\d])([^\p{L}\d]|\b(é|e|da|do|n|no|num|número|numero|nº|n°)\b){0,8}(?=[A-Z\d./-]*\d)[A-Z\d][A-Z\d./-]{2,19}/giu, "[inscrição]"],
  [/(?<![\p{L}\d])[A-Z]{3}[\s-]?\d[A-Z0-9]\d{2}(?![\p{L}\d])/giu, "[placa]"],
  // Endereço com nome próprio (Rua das Flores), com número depois da vírgula, ou apartamento.
  [new RegExp(`(?<![\\p{L}\\d])(?:[Rr]ua|RUA|[Aa]venida|AVENIDA|[Aa]v\\.|[Aa]lameda|[Tt]ravessa|[Rr]odovia|[Ee]strada|[Pp]raça|[Ll]argo|[Vv]iela)\\s+(?:d[aeo]s?\\s+)?(?:\\p{Lu}${WORD}*|\\d{1,2}(?=\\s+de\\s))(?:\\s+(?:(?:d[aeo]s?|e)\\s+)?(?:\\p{Lu}${WORD}*|\\d{1,2}\\b(?!${TECH})))*(?:\\s*,?\\s*(?:n[º°.]?|número|numero)?\\s*\\d{1,5}\\b(?!${TECH}|[-.,]\\d))?`, "gu"), "[endereço]"],
  [new RegExp(`(?<![\\p{L}\\d])(?:rua|avenida|av|alameda|travessa|rodovia|estrada|praça)\\.?\\s+(?:${WORD}+\\s+){0,4}${WORD}+\\s*(?:,\\s*(?:n[º°.]?|número|numero)?|\\s(?:n[º°.]?|número|numero))\\s*\\d{1,5}\\b(?!${TECH}|[-.,]\\d)`, "giu"), "[endereço]"],
  [/(?<![\p{L}\d])(apto|apartamento|ap)\.?\s*\d+\p{L}?(?![\p{L}\d])/giu, "[endereço]"],
  [/\b\d{5}-\d{3}\b|\bcep\D{0,4}\d{8}\b/gi, "[endereço]"],
  [/(?<![\d.,])(\+?55[\s.-]?)?\(?\d{2}\)?[\s.-]?9?\d{4}[\s.-]?\d{4}(?![\d])/g, "[telefone]"],
  // Sem DDD. Um intervalo de anos (2019-2020) ou de rotação (2500-3000 rpm) não é telefone.
  [/(?<![\d.,])9[\s.]?\d{4}[\s.-]?\d{4}(?!\d)/g, "[telefone]"],
  [new RegExp(`(?<![\\d.,])(?!(?:19|20)\\d\\d-(?:19|20)\\d\\d\\b)[2-9]\\d{3}-\\d{4}(?!\\d|${TECH})`, "gi"), "[telefone]"],
  [/(?<![\d.,])[2-9]\d{7}(?!\d)/g, "[telefone]"],
  [/(?<![\d.,])\d{9,11}(?!\d)/g, "[documento]"],                            // RENAVAM antigo (9 dígitos)
  // Nomes: depois de uma apresentação (em qualquer caixa) ou de um tratamento, e prenomes comuns com o sobrenome.
  [/(?<![\p{L}])(meu nome é|meu nome e|me chamo)\s+[\p{L}'’-]+(\s+(d[aeo]s?\s+)?\p{Lu}[\p{L}'’-]+)*/giu, "$1 [nome]"],
  [new RegExp(`(?<!\\p{L})((?:[Ss]rt?a?|SRA?|[Dd]ra?)\\.|[Ss]enhora?|[Dd]ona|[Ff]alar com(?:\\s+[oa])?|[Pp]rocurar(?:\\s+(?:por|pel[oa]|[oa]))?|[Mm]ecânic[oa]|[Mm]otorista)\\s+${NAME}`, "gu"), "$1 [nome]"],
  [new RegExp(`(?<!\\p{L}|S[ãa]o )${either(names)}(?!\\p{L})(?:\\s+(?:d[aeo]s?\\s+)?\\p{Lu}${WORD}+)*`, "gu"), "[nome]"],
];

const NOT_CHASSIS = /^(?:km|rpm|mil|em|de|da|do|na|no|um|ml|cv|hp|com|cpf|cnh|rg|\p{L}{4,})$/iu;
/** Chassi: 17 letras e números, juntos ou separados por espaço, ponto ou hífen ("9BW ZZZ377 VT0 04251"). */
function hideChassis(text: string): string {
  const tokens = [...text.matchAll(/[\p{L}\d]+/gu)].map((m) => ({ s: m[0], from: m.index, to: m.index + m[0].length }));
  let out = "", at = 0;
  for (let i = 0; i < tokens.length; i++) {
    let joined = "", k = i;
    while (k < tokens.length && joined.length < 17 && (k === i || /^[\s.-]{1,2}$/.test(text.slice(tokens[k - 1].to, tokens[k].from))) && !NOT_CHASSIS.test(tokens[k].s)) joined += tokens[k++].s;
    if (!/^[A-HJ-NPR-Z0-9]{17}$/i.test(joined) || (joined.match(/\d/g)?.length ?? 0) < 5 || (k > i + 1 && !/[A-Z]{2}/i.test(joined))) continue;
    out += `${text.slice(at, tokens[i].from)}[chassi]`;
    at = tokens[k - 1].to;
    i = k - 1;
  }
  return out + text.slice(at);
}

/** Sobrenomes que também são palavras comuns no relato ("correia dentada", "luz do painel"): só saem com maiúscula. */
const ALSO_WORDS = new Set("aires barros branco bueno campos chaves coelho correia costa cruz dias duarte ferro flores fontes forte franco frente guerra lago leal leite lobo luz machado matos motor neves passos paz pinto pires ponte pontes porto prado prata preto ramos reis rocha roda rosa salles sales santos serra sol torres vale valente ventura verde vital".split(" "));
const ACCENTS: Record<string, string> = { a: "aáàâã", e: "eéê", i: "ií", o: "oóôõ", u: "uúü", c: "cç" };
/** Padrão que aceita o nome com ou sem acento. */
const loose = (s: string) => plain(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[aeiouc]/gi, (l) => {
  const set = ACCENTS[l.toLowerCase()];
  return `[${l === l.toLowerCase() ? set : set.toUpperCase()}]`;
});

/** Nomes da conta, com ou sem acento e em qualquer caixa. Só os que também são palavra comum exigem maiúscula. */
function knownNames(text: string, people: string[], places: string[]): string {
  let t = text;
  const whole = [...people, ...places].map((n) => n.trim()).filter((n) => n.length > 2).sort((a, b) => b.length - a.length);
  for (const n of whole) t = t.replace(new RegExp(`(?<!\\p{L})${loose(n).replace(/\s+/g, "\\s+")}(?!\\p{L})`, "giu"), "[nome]");
  const parts = new Set(people.flatMap((n) => n.split(/\s+/)).filter((p) => p.length > 2 && !/^d[aeo]s?$/i.test(p)));
  for (const p of parts) {
    const cap = p[0].toUpperCase() + p.slice(1).toLowerCase();
    t = ALSO_WORDS.has(plain(p).toLowerCase())
      ? t.replace(new RegExp(`(?<!\\p{L})(?:${loose(cap)}|${loose(p.toUpperCase())})(?!\\p{L})`, "gu"), "[nome]")
      : t.replace(new RegExp(`(?<!\\p{L})${loose(p)}(?!\\p{L})`, "giu"), "[nome]");
  }
  return t;
}

/** `people`: pessoas da conta. `places`: conta, oficinas e prestadores (só o nome inteiro). `ids`: inscrições de embarcação, com ou sem pontuação. */
export function redactPersonal(text: string, known: { people?: string[]; places?: string[]; ids?: string[] } = {}): string {
  for (const id of known.ids ?? []) {
    const chars = id.replace(/[^\p{L}\d]/gu, "");
    if (chars.length >= 3) text = text.replace(new RegExp(`(?<![\\p{L}\\d])${[...chars].join("[\\s./-]*")}(?![\\p{L}\\d])`, "giu"), "[inscrição]");
  }
  const t = RULES.reduce((acc, [re, to]) => acc.replace(re, to), hideChassis(knownNames(text, known.people ?? [], known.places ?? [])));
  return t.replace(/\[nome\](\s+\[nome\])+/g, "[nome]");
}
