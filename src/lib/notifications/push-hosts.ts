/**
 * Serviços de push dos navegadores. O servidor chama o endereço que o navegador
 * informou, então só estes valem: qualquer outro permitiria usar o EasyCARe para
 * alcançar a rede interna (SSRF). A restrição push_endpoint_host repete a lista no banco.
 */
const HOSTS = ["fcm.googleapis.com"]; // Chrome, Edge no Android, Samsung Internet
const DOMAINS = [".push.services.mozilla.com", ".notify.windows.com", ".push.apple.com"]; // Firefox, Edge no Windows, Safari

export function isPushEndpoint(endpoint: string): boolean {
  let u: URL;
  try { u = new URL(endpoint); } catch { return false; }
  return u.protocol === "https:" && u.port === "" && !u.username && !u.password
    && (HOSTS.includes(u.hostname) || DOMAINS.some((d) => u.hostname.endsWith(d)));
}
