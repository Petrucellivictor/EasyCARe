/** Gera as chaves que você mesmo cria. Mostra só no terminal: não grava arquivo e não envia nada. */
import { randomBytes } from "node:crypto";
import { vapidPair } from "../src/lib/setup/checks.mjs";

const v = vapidPair();
console.log(`
Chaves novas do EasyCARe. Copie cada linha para as variáveis de ambiente e guarde uma cópia em um gerenciador de senhas.
Elas não ficam salvas em lugar nenhum: fechou o terminal, perdeu. Não mande por e-mail nem por mensagem.

CRON_SECRET=${randomBytes(32).toString("hex")}
DATA_ENCRYPTION_KEY=${randomBytes(32).toString("base64")}
ASAAS_WEBHOOK_TOKEN=${randomBytes(32).toString("base64url")}
NEXT_PUBLIC_VAPID_PUBLIC_KEY=${v.publicKey}
VAPID_PRIVATE_KEY=${v.privateKey}

Atenção:
- DATA_ENCRYPTION_KEY: se o app já está no ar, NÃO troque. Os dados guardados com a antiga não abrem com a nova.
- As duas VAPID formam um par: troque sempre juntas. Quem já ativou os avisos precisa ativar de novo.
- ASAAS_WEBHOOK_TOKEN: o mesmo valor vai no cadastro do webhook, no painel do Asaas.
`);
