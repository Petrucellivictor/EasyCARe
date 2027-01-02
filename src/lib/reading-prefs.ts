/** Opções de leitura guardadas neste aparelho. O script em app/layout.tsx lê as mesmas chaves antes da primeira pintura. */
export const READING_PREFS = { text: ["normal", "large", "larger"], contrast: ["normal", "more"], motion: ["normal", "reduce"] } as const;
export type ReadingPref = keyof typeof READING_PREFS;

/** Movimento reduzido pelo aparelho ou pela opção do app. Use antes de animar por JavaScript. */
export function prefersLessMotion(): boolean {
  return document.documentElement.dataset.motion === "reduce" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
