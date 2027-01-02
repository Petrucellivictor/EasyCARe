import type { TwinType } from "./models";

/** Jet ski e lancha contam horas de motor; os demais, quilômetros. */
export const inHours = (t: TwinType) => t === "jetski" || t === "boat";
export const unitOf = (t: TwinType) => (inHours(t) ? "h" : "km");
export const amount = (n: number, t: TwinType) => `${Math.round(n).toLocaleString("pt-BR")} ${unitOf(t)}`;
