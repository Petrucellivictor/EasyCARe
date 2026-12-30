/** Exportação que falhou: quem clicou no link volta à tela com o aviso; programas recebem 500. */
export function exportFailed(request: Request, back: string): Response {
  const page = (request.headers.get("accept") ?? "").includes("text/html");
  if (!page) return Response.json({ error: "Não foi possível gerar o arquivo completo. Tente de novo." }, { status: 500 });
  return Response.redirect(new URL(`${back}?erro=exportacao`, request.url), 303);
}

const CHUNK_BYTES = 64 * 1024;
/**
 * Arquivo gerado, entregue em pedaços: hospedagens limitam a resposta que sai de uma vez (Vercel: 4,5 MB), não a
 * transmitida. Receba aqui o conteúdo já COMPLETO: assim toda falha de leitura vira erro antes do primeiro byte,
 * e nunca uma planilha cortada que parece inteira.
 */
export function fileResponse(content: string, contentType: string, fileName: string): Response {
  const bytes = new TextEncoder().encode(content);
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (at < bytes.length) c.enqueue(bytes.subarray(at, at += CHUNK_BYTES));
      if (at >= bytes.length) c.close();
    },
  });
  return new Response(body, { headers: { "Content-Type": contentType, "Content-Disposition": `attachment; filename="${fileName}"`, "Cache-Control": "no-store" } });
}
export const EXPORT_ERROR = "Não foi possível gerar o arquivo completo, então nada foi baixado. Tente de novo em alguns minutos.";
