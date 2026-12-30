/** Exportação que falhou: quem clicou no link volta à tela com o aviso; programas recebem 500. */
export function exportFailed(request: Request, back: string): Response {
  const page = (request.headers.get("accept") ?? "").includes("text/html");
  if (!page) return Response.json({ error: "Não foi possível gerar o arquivo completo. Tente de novo." }, { status: 500 });
  return Response.redirect(new URL(`${back}?erro=exportacao`, request.url), 303);
}
export const EXPORT_ERROR = "Não foi possível gerar o arquivo completo, então nada foi baixado. Tente de novo em alguns minutos.";
