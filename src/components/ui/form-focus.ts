const CONTROL = "input:not([type=hidden]), select, textarea, button, a[href], [tabindex]";
const usable = (el: HTMLElement) => !el.matches(":disabled") && el.getClientRects().length > 0;

/** Centraliza o elemento: longe do cabeçalho fixo e da barra de atalhos. Sem animação, para valer também com "reduzir movimento". */
export function reveal(el: HTMLElement) {
  el.scrollIntoView({ block: "center", behavior: "instant" });
}

/** Primeiro campo com erro, na ordem da tela. Grupo marcado com `data-invalid` entrega o primeiro controle dele. */
function firstInvalid(form: HTMLFormElement, names: string[]): HTMLElement | null {
  for (const el of form.querySelectorAll<HTMLElement>("[aria-invalid=true], [data-invalid], [name]")) {
    const marked = el.matches("[aria-invalid=true], [data-invalid]") || names.includes(el.getAttribute("name") ?? "");
    if (!marked) continue;
    const target = el.matches(CONTROL) ? el : [...el.querySelectorAll<HTMLElement>(CONTROL)].find(usable) ?? el;
    if (!target.matches("[type=hidden]") && usable(target)) return target;
  }
  return null;
}

/** Leva o foco ao primeiro campo com erro ou, se nenhum campo foi apontado, à mensagem. */
export function focusError(form: HTMLFormElement, names: string[] = []) {
  const target = firstInvalid(form, names) ?? form.querySelector<HTMLElement>("[role=alert]");
  if (!target) return;
  if (!target.matches(CONTROL)) target.tabIndex = -1;
  target.focus({ preventScroll: true });
  reveal(target);
}

/** A pessoa continua onde estava ao enviar (ou em lugar nenhum: o botão desligado perde o foco). */
export function stayedPut(before: Element | null) {
  const now = document.activeElement;
  return !now || now === document.body || now === before;
}
