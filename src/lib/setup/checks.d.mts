export type CheckStatus = "ok" | "warn" | "fail" | "off";
export interface CheckItem { group: string; label: string; status: CheckStatus; detail: string; fix?: string }
export type EnvMap = Record<string, string | undefined>;
export const REQUIRED_MIGRATION: string;
export const STATUS_TEXT: Record<CheckStatus, string>;
export function vapidPair(): { publicKey: string; privateKey: string };
export function checkEnv(env: EnvMap, opts?: { production?: boolean }): CheckItem[];
export function checkRemote(env: EnvMap, opts?: { production?: boolean; localMigrations?: string[]; fetch?: typeof fetch }): Promise<CheckItem[]>;
