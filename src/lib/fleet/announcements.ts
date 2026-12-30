import { z } from "zod";

export const SEGMENTS = ["all", "owners", "workshops", "plan"] as const;
export type Segment = (typeof SEGMENTS)[number];
export const SEGMENT_LABEL: Record<Segment, string> = { all: "Todas as pessoas", owners: "Donos de contas com veículos", workshops: "Equipes de oficinas", plan: "Pessoas em contas de um plano" };

export const announcementSchema = z.object({
  title: z.string().trim().min(3, "Escreva um título.").max(120, "O título pode ter até 120 caracteres."),
  body: z.string().trim().min(5, "Escreva a mensagem.").max(1000, "A mensagem pode ter até 1.000 caracteres."),
  link: z.string().trim().max(200).regex(/^(\/app(\/[A-Za-z0-9/_?=&-]*)?)?$/, "Use um endereço do app, começando com /app."),
  segment: z.enum(SEGMENTS, "Escolha o público."),
  plan: z.string().regex(/^[a-z0-9_]{0,40}$/),
}).refine((v) => v.segment !== "plan" || v.plan !== "", { message: "Escolha o plano.", path: ["plan"] });
export type AnnouncementInput = z.infer<typeof announcementSchema>;
