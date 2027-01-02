/**
 * Configuração por variáveis de ambiente.
 * Integrações externas ficam DESLIGADAS até que suas credenciais existam;
 * a interface mostra claramente quando algo ainda não está configurado.
 */
function opt(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== "" ? v : undefined;
}

export const env = {
  appUrl: opt("NEXT_PUBLIC_APP_URL") ?? "http://localhost:3000",
  supabaseUrl: opt("NEXT_PUBLIC_SUPABASE_URL"),
  supabasePublishableKey: opt("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
  vapidPublicKey: opt("NEXT_PUBLIC_VAPID_PUBLIC_KEY"),
};

export function requireSupabaseEnv() {
  if (!env.supabaseUrl || !env.supabasePublishableKey) {
    throw new Error(
      "Supabase não configurado: defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (ver docs/SETUP.md).",
    );
  }
  return { url: env.supabaseUrl, key: env.supabasePublishableKey };
}

/** Somente no servidor. */
export const serverEnv = {
  get supabaseSecretKey() { return opt("SUPABASE_SECRET_KEY"); },
  get cronSecret() { return opt("CRON_SECRET"); },
  get resendApiKey() { return opt("RESEND_API_KEY"); },
  get emailFrom() { return opt("EMAIL_FROM"); },
  get vapidPrivateKey() { return opt("VAPID_PRIVATE_KEY"); },
  get vapidSubject() { return opt("VAPID_SUBJECT"); },
  get asaasApiKey() { return opt("ASAAS_API_KEY"); },
  get asaasBaseUrl() { return opt("ASAAS_BASE_URL") ?? "https://api-sandbox.asaas.com/v3"; },
  get asaasWebhookToken() { return opt("ASAAS_WEBHOOK_TOKEN"); },
  // Consultas públicas e gratuitas, sem chave. O endereço só muda nos testes.
  get cepBaseUrl() { return opt("CEP_BASE_URL") ?? "https://viacep.com.br/ws"; },
  get cnpjBaseUrl() { return opt("CNPJ_BASE_URL") ?? "https://brasilapi.com.br/api/cnpj/v1"; },
  get dataEncryptionKey() { return opt("DATA_ENCRYPTION_KEY"); },
  get anthropicApiKey() { return opt("ANTHROPIC_API_KEY"); },
  get anthropicModel() { return opt("ANTHROPIC_MODEL") ?? "claude-opus-5-6"; },
};

export const integrations = {
  get email() { return Boolean(serverEnv.resendApiKey && serverEnv.emailFrom); },
  get push() { return Boolean(env.vapidPublicKey && serverEnv.vapidPrivateKey && serverEnv.vapidSubject); },
  get payments() { return Boolean(serverEnv.asaasApiKey && serverEnv.asaasWebhookToken); },
  get ai() { return Boolean(serverEnv.anthropicApiKey); },
  whatsapp: false, // depende de integração autorizada (WhatsApp Business API)
};
