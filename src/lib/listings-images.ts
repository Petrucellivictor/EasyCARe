/**
 * Fotos de anúncio ficam públicas. Aqui o servidor confere o formato pelo conteúdo
 * (não pela extensão) e retira metadados como a localização GPS gravada pelo celular.
 * Do Exif só sobra a orientação, para a foto não aparecer virada.
 */
export type ImageMime = "image/jpeg" | "image/png" | "image/webp";
export const IMAGE_EXT: Record<ImageMime, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

export function sniffImage(b: Uint8Array): ImageMime | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 24 && b[0] === 0x89 && ascii(b, 1, 4) === "PNG" && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "image/png";
  if (b.length > 16 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "image/webp";
  return null;
}
export const isPdf = (b: Uint8Array) => b.length > 5 && ascii(b, 0, 5) === "%PDF-";

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Orientação (1 a 8) de um bloco TIFF do Exif. */
function tiffOrientation(tiff: Uint8Array): number {
  if (tiff.length < 14) return 1;
  const v = view(tiff);
  const le = ascii(tiff, 0, 2) === "II";
  const ifd = v.getUint32(4, le);
  if (ifd + 2 > tiff.length) return 1;
  const n = v.getUint16(ifd, le);
  for (let i = 0; i < n; i++) {
    const at = ifd + 2 + i * 12;
    if (at + 12 > tiff.length) break;
    if (v.getUint16(at, le) === 0x0112) {
      const o = v.getUint16(at + 8, le);
      return o >= 1 && o <= 8 ? o : 1;
    }
  }
  return 1;
}
/** Segmento APP1 mínimo, só com a orientação. */
function orientationSegment(o: number): Uint8Array {
  return Uint8Array.from([
    0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8,
    0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0,
  ]);
}

function stripJpeg(b: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const v = view(b);
  const kept: Uint8Array[] = [];
  let orientation = 1;
  let i = 2;
  while (i + 2 <= b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) { i++; continue; }
    if (marker === 0xd9) { // fim da imagem: descarta o que vier depois (miniaturas e anexos com metadados próprios)
      kept.push(b.subarray(i, i + 2));
      const head = [b.subarray(0, 2)];
      if (orientation > 1) head.push(orientationSegment(orientation));
      return concat([...head, ...kept]);
    }
    if (i + 4 > b.length) return null;
    const len = v.getUint16(i + 2);
    if (len < 2 || i + 2 + len > b.length) return null;
    const seg = b.subarray(i, i + 2 + len);
    const isExif = marker === 0xe1 && ascii(seg, 4, 8) === "Exif";
    if (isExif) orientation = tiffOrientation(seg.subarray(10));
    // Mantém JFIF (E0), perfil de cor (E2 ICC) e Adobe (EE); retira o resto dos APPn e comentários.
    const isIcc = marker === 0xe2 && ascii(seg, 4, 15) === "ICC_PROFILE";
    const isMeta = (marker >= 0xe1 && marker <= 0xef && marker !== 0xee && !isIcc) || marker === 0xfe;
    if (!isMeta) kept.push(seg);
    i += 2 + len;
    if (marker === 0xda) { // dados comprimidos: vão até o próximo marcador real (FF00 e RSTn fazem parte dos dados)
      const from = i;
      while (i + 1 < b.length && !(b[i] === 0xff && b[i + 1] !== 0 && b[i + 1] !== 0xff && !(b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7))) i++;
      kept.push(b.subarray(from, i));
    }
  }
  return null;
}

const PNG_KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "sBIT", "bKGD", "pHYs", "acTL", "fcTL", "fdAT"]);
function stripPng(b: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const v = view(b);
  const kept = [b.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= b.length) {
    const len = v.getUint32(i);
    const end = i + 12 + len;
    if (end > b.length) return null;
    const type = ascii(b, i + 4, i + 8);
    if (PNG_KEEP.has(type)) kept.push(b.subarray(i, end));
    if (type === "IEND") return concat(kept);
    i = end;
  }
  return null;
}

function stripWebp(b: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const v = view(b);
  const kept: Uint8Array[] = [];
  let i = 12;
  while (i + 8 <= b.length) {
    const type = ascii(b, i, i + 4);
    const len = v.getUint32(i + 4, true);
    const end = i + 8 + len + (len % 2);
    if (i + 8 + len > b.length) return null;
    if (type !== "EXIF" && type !== "XMP ") {
      const chunk = b.slice(i, Math.min(end, b.length));
      if (type === "VP8X") chunk[8] &= ~0x0c; // desliga os avisos de Exif e XMP
      kept.push(chunk);
    }
    i = end;
  }
  if (!kept.length) return null;
  const body = concat(kept);
  const head = b.slice(0, 12);
  view(head).setUint32(4, body.length + 4, true);
  return concat([head, body]);
}

/** Imagem sem metadados. Devolve null se o arquivo estiver corrompido. */
export function stripImageMetadata(b: Uint8Array, mime: ImageMime): Uint8Array<ArrayBuffer> | null {
  return mime === "image/jpeg" ? stripJpeg(b) : mime === "image/png" ? stripPng(b) : stripWebp(b);
}
