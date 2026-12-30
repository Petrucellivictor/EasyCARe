import sharp from "sharp";
import { isPdf, sniffImage } from "@/lib/listings-images";
import { MAX_FILE_BYTES } from "@/lib/validation";

/**
 * Fotos do celular levam a localização GPS, a data e o aparelho. Antes de guardar,
 * o servidor retira tudo. JPG, PNG e WEBP são regravados na posição certa; o HEIC,
 * que a sharp não abre, tem os blocos de metadados apagados no próprio arquivo.
 */
export const PHOTO_UNREADABLE = "Não foi possível ler este arquivo. Envie a foto em JPG ou PNG, ou o documento em PDF.";

const ascii = (b: Uint8Array, at: number, len = 4) => String.fromCharCode(...b.subarray(at, at + len));
const HEIF_BRANDS = new Set(["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1"]);
const isHeif = (b: Uint8Array) => b.length > 16 && ascii(b, 4) === "ftyp" && HEIF_BRANDS.has(ascii(b, 8));

interface Box { type: string; at: number; body: number; end: number }
/** Caixas de um trecho do arquivo. Lança se algum tamanho não couber. */
function boxes(b: Uint8Array, from: number, to: number): Box[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: Box[] = [];
  for (let at = from; at < to;) {
    if (at + 8 > to) throw new RangeError("caixa cortada");
    let size = v.getUint32(at), head = 8;
    if (size === 1) { size = Number(v.getBigUint64(at + 8)); head = 16; }
    else if (size === 0) size = to - at;
    if (size < head || at + size > to) throw new RangeError("caixa maior que o arquivo");
    out.push({ type: ascii(b, at + 4), at, body: at + head, end: at + size });
    at += size;
  }
  return out;
}

/** Zera Exif e XMP, e tudo que não é a imagem (vídeo da foto em movimento, blocos do fabricante). Null se não der para garantir. */
export function scrubHeif(input: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const b = new Uint8Array(input);
  const v = new DataView(b.buffer);
  try {
    const top = boxes(b, 0, b.length);
    const meta = top.find((x) => x.type === "meta");
    if (!meta) return null;
    for (const x of top) if (!["ftyp", "meta", "mdat"].includes(x.type)) b.fill(0, x.body, x.end);
    const inner = boxes(b, meta.body + 4, meta.end);
    const [iinf, iloc, idat] = ["iinf", "iloc", "idat"].map((t) => inner.find((x) => x.type === t));
    if (!iinf || !iloc) return null;

    const metadata = new Set<number>();
    for (const e of boxes(b, iinf.body + (b[iinf.body] === 0 ? 6 : 8), iinf.end)) {
      const version = b[e.body];
      if (e.type !== "infe" || version < 2) return null;
      const wide = version > 2;
      const id = wide ? v.getUint32(e.body + 4) : v.getUint16(e.body + 4);
      if (["Exif", "mime", "uri "].includes(ascii(b, e.body + (wide ? 10 : 8)))) metadata.add(id);
    }

    let at = iloc.body;
    const version = b[at];
    const sizes = [b[at + 4] >> 4, b[at + 4] & 15, b[at + 5] >> 4, version > 0 ? b[at + 5] & 15 : 0]; // offset, length, base, index
    at += 6;
    const int = (n: number) => {
      const r = n === 0 ? 0 : n === 2 ? v.getUint16(at) : n === 4 ? v.getUint32(at) : n === 8 ? Number(v.getBigUint64(at)) : Number.NaN;
      if (Number.isNaN(r)) throw new RangeError("tamanho de campo inválido");
      at += n;
      return r;
    };
    const items = int(version < 2 ? 2 : 4);
    for (let i = 0; i < items; i++) {
      const id = int(version < 2 ? 2 : 4);
      const method = version > 0 ? int(2) & 15 : 0;
      at += 2; // data_reference_index
      const base = int(sizes[2]);
      const extents = int(2);
      for (let k = 0; k < extents; k++) {
        int(sizes[3]);
        const offset = int(sizes[0]), length = int(sizes[1]);
        if (!metadata.has(id)) continue;
        if (method > 1 || length === 0 || (method === 1 && !idat)) return null;
        const start = (method === 1 ? idat!.body : 0) + base + offset;
        if (start + length > b.length) return null;
        b.fill(0, start, start + length);
      }
      metadata.delete(id);
    }
    return metadata.size ? null : b;
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

/** O começo do arquivo é mesmo o de uma foto aceita ou de um PDF, como o tipo declarado diz? */
export async function contentMatches(file: File): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  return file.type.startsWith("image/") ? Boolean(sniffImage(head)) || isHeif(head) : isPdf(head);
}

/** O mesmo arquivo sem metadados, se for foto. PDF volta como veio. Null: o conteúdo não é foto legível nem PDF. */
export async function withoutPhotoMetadata(file: File): Promise<File | null> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffImage(bytes);
  if (!mime && !file.type.startsWith("image/")) return isPdf(bytes) ? file : null;
  if (!mime) {
    const clean = isHeif(bytes) ? scrubHeif(bytes) : null;
    return clean && new File([clean], file.name, { type: file.type });
  }
  try {
    const img = sharp(bytes, { animated: mime === "image/webp" }).autoOrient();
    const out = await (mime === "image/png" ? img.png() : mime === "image/webp" ? img.webp({ quality: 90 }) : img.jpeg({ quality: 88, mozjpeg: true })).toBuffer();
    return out.length > MAX_FILE_BYTES ? null : new File([new Uint8Array(out)], file.name, { type: mime });
  } catch {
    return null;
  }
}
