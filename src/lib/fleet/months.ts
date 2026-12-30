const SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const LONG = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** "2026-12-01" vira { label: "dez", full: "dezembro de 2026" } sem passar por fuso horário. */
export function monthLabels(iso: string) {
  const [y, m] = iso.split("-").map(Number);
  return { label: SHORT[m - 1] ?? "", full: `${LONG[m - 1] ?? ""} de ${y}` };
}
