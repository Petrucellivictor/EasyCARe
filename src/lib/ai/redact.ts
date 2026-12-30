/** Tira do texto livre o que identifica pessoas ou o veículo antes de sair do servidor. */
const RULES: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[e-mail]"],
  [/https?:\/\/\S+/gi, "[link]"],
  [/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, "[documento]"],            // CNPJ
  [/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[documento]"],                     // CPF, CNH, RENAVAM (11 dígitos)
  [/\b[A-HJ-NPR-Z0-9]{17}\b/gi, "[chassi]"],
  [/(?<![\p{L}\d])[A-Z]{3}[\s-]?\d[A-Z0-9]\d{2}(?![\p{L}\d])/giu, "[placa]"],
  [/(\+?55\s?)?\(?\b\d{2}\)?[\s-]?9?\d{4}[\s-]?\d{4}\b/g, "[telefone]"],
];
export function redactPersonal(text: string): string {
  return RULES.reduce((t, [re, to]) => t.replace(re, to), text);
}
