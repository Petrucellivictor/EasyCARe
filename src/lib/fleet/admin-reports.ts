import { z } from "zod";

export const growthSchema = z.array(z.object({ month: z.string(), users: z.number(), vehicles: z.number(), workshops: z.number(), records: z.number(), appointments: z.number(), active_users: z.number() }));
export const financeSchema = z.array(z.object({ month: z.string(), received_cents: z.number(), received_count: z.number(), overdue_cents: z.number(), overdue_count: z.number(), canceled: z.number() }));
export const snapshotSchema = z.object({ mrr_cents: z.number(), active: z.number(), manual: z.number(), trialing: z.number(), past_due: z.number(), canceled: z.number(), signed_in_30d: z.number() });
export const PERIODS = [6, 12, 24] as const;
export const parsePeriod = (v: string | null | undefined) => PERIODS.find((p) => String(p) === v) ?? 12;
