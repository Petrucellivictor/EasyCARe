import { z } from "zod";

export const AI_CONSENT_VERSION = "2026-12-30";
export const URGENCY = ["stop", "today", "week", "routine"] as const;
export type Urgency = (typeof URGENCY)[number];
export const URGENCY_LABEL: Record<Urgency, string> = {
  stop: "Pare de rodar", today: "Leve à oficina hoje", week: "Resolva nesta semana", routine: "Pode esperar a próxima revisão",
};

export const diagnosisSchema = z.object({
  summary: z.string().describe("Uma ou duas frases sobre o que o relato sugere, sem afirmar certeza."),
  urgency: z.enum(URGENCY).describe("stop: risco à segurança; today: hoje; week: em poucos dias; routine: próxima revisão."),
  urgency_reason: z.string().describe("Por que essa urgência, em uma frase."),
  causes: z.array(z.object({
    name: z.string(), likelihood: z.enum(["high", "medium", "low"]), why: z.string().describe("O que no relato aponta para isso."),
  })).describe("De 2 a 5 causas possíveis, da mais para a menos provável."),
  safe_checks: z.array(z.string()).describe("Verificações visuais seguras, com motor desligado e frio, sem ferramentas e sem desmontar nada."),
  workshop_questions: z.array(z.string()).describe("Perguntas para fazer à oficina."),
  missing_info: z.array(z.string()).describe("Informações que ajudariam a entender melhor."),
});
export type Diagnosis = z.infer<typeof diagnosisSchema>;
export const LIKELIHOOD_LABEL: Record<Diagnosis["causes"][number]["likelihood"], string> = { high: "Mais provável", medium: "Possível", low: "Menos provável" };

/** Com aviso de segurança ligado, a resposta nunca fica abaixo de "pare". */
export function enforceSafety(d: Diagnosis, hasAlert: boolean): Diagnosis {
  return hasAlert && d.urgency !== "stop"
    ? { ...d, urgency: "stop", urgency_reason: "O sintoma envolve um item de segurança. Não rode até uma oficina avaliar." } : d;
}
