/**
 * Sintomas de risco: aviso fixo, escrito por nós, sem IA.
 * Na dúvida, avisa: um alerta a mais custa pouco, um a menos pode custar caro.
 */
export type SafetyKey = "brakes" | "steering" | "smoke_fire" | "overheating" | "fuel_leak" | "wheel";
export interface SafetyAlert { key: SafetyKey; title: string; body: string }

const ALERTS: Record<SafetyKey, Omit<SafetyAlert, "key">> = {
  brakes: { title: "Problema no freio", body: "Não dirija. Se estiver em movimento, reduza as marchas, use o freio de mão aos poucos e pare em local seguro. Chame um guincho." },
  steering: { title: "Problema na direção", body: "Não dirija. Pare em local seguro, ligue o pisca-alerta e chame um guincho." },
  smoke_fire: { title: "Fumaça, fogo ou cheiro de queimado", body: "Pare, desligue o motor e afaste-se do veículo com todos os ocupantes. Não abra o capô. Com fogo, ligue 193 (Bombeiros)." },
  overheating: { title: "Motor superaquecendo", body: "Pare em local seguro e desligue o motor. Não abra a tampa do radiador nem do reservatório com o motor quente: há risco de queimadura grave. Chame ajuda." },
  fuel_leak: { title: "Cheiro ou vazamento de combustível", body: "Desligue o motor, não use chama nem acione nada elétrico por perto e afaste-se. Chame ajuda. Com fogo, ligue 193 (Bombeiros)." },
  wheel: { title: "Roda ou pneu com risco", body: "Não dirija. Pare fora da pista, ligue o pisca-alerta e chame ajuda antes de seguir." },
};

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ");
const RULES: [SafetyKey, RegExp][] = [
  ["brakes", /\bfrei(o|os|ando|ar|a|ei|ou|e|agem|adas?)\b|\bnao (para|esta parando) (direito|quando)|\bpedal (baixo|mole|duro|afund|no fundo|vai ate o fundo)|\babs\b/],
  ["steering", /\b(direcao|volante|guidao)\b/],
  ["smoke_fire", /\bfumaca|\bfumegando|\bsoltando fumo|\bfogo\b|\bincendio|\bchamas?\b|\bfaiscas?\b|\bqueimad[oa]\b|\bcheiro de (queima|plastico|borracha)|\bpegando fogo/],
  ["overheating", /\bsuperaquec|\baquecendo\b|\besquentando\b|\besquenta(ndo)? (demais|muito)|\bferv(e|endo|eu|ura)\b|\btemperatura (alta|subi|no vermelho|no maximo|acima)|\bponteiro .{0,30}(vermelho|quente)|\bluz (da|de) temperatura|\bmotor (muito )?quente/],
  ["fuel_leak", /\bcheiro (forte )?(de|a) (gasolina|combustivel|etanol|alcool|diesel|gas|gnv)|\bvaza(ndo|mento)?( de| muita| muito)* (gasolina|combustivel|etanol|alcool|diesel|gas|gnv)|\b(gasolina|combustivel|diesel|gnv) vaza/],
  ["wheel", /\broda (solta|bamba|soltando|caindo|balancando)|\b(pneu|roda)s? .{0,20}(estour|furad|rasgad|bolha)|\bparafusos? da roda/],
];

export function safetyAlerts(text: string): SafetyAlert[] {
  const t = fold(text);
  return RULES.filter(([, re]) => re.test(t)).map(([key]) => ({ key, ...ALERTS[key] }));
}
export const alertByKey = (key: string): SafetyAlert | null => (Object.hasOwn(ALERTS, key) ? { key: key as SafetyKey, ...ALERTS[key as SafetyKey] } : null);
