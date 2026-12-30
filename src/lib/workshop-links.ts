/** Link que gera uma URL assinada curta no clique (não expira com a tela aberta). */
export function workshopFileHref(path: string, download = false): string {
  return `/api/arquivos?origem=oficina&path=${encodeURIComponent(path)}${download ? "&download=1" : ""}`;
}

export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/heic";
const MAX_BYTES = 15 * 1024 * 1024;

/** Aviso imediato no navegador; o servidor e o Storage validam de novo. */
export function fileProblem(file: File, imagesOnly = false): string | null {
  const ok = PHOTO_ACCEPT.split(",").includes(file.type) || (!imagesOnly && file.type === "application/pdf");
  if (!ok) return imagesOnly ? "Use fotos em JPG, PNG, WEBP ou HEIC." : "Use fotos (JPG, PNG, WEBP, HEIC) ou PDF.";
  return file.size > MAX_BYTES ? "O arquivo passa de 15 MB." : null;
}
