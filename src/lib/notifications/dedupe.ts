/**
 * O aviso já foi enviado (mesma chave antiduplicação). Só esta restrição conta como "já enviado": qualquer outra
 * violação é erro, e a próxima execução da tarefa diária tenta de novo.
 */
export function alreadySent(error: { code?: string; message: string }): boolean {
  return error.code === "23505" && error.message.includes("uq_notifications_dedupe");
}
