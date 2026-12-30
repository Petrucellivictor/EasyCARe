import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { contentMatches, scrubHeif, withoutPhotoMetadata } from "@/lib/photo-privacy";

const photo = () => sharp({ create: { width: 40, height: 20, channels: 3, background: "#2ec4b6" } })
  .withExif({ IFD0: { Copyright: "SEGREDO" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "23/1 33/1 0/1" } });
const file = (b: Uint8Array, type: string, name = "foto") => new File([new Uint8Array(b)], name, { type });
const read = async (f: File) => Buffer.from(await f.arrayBuffer());

describe("fotos de veículo e oficina", () => {
  it.each(["jpeg", "png", "webp"] as const)("regrava %s sem Exif nem GPS", async (format) => {
    const original = await photo().toFormat(format).toBuffer();
    expect((await sharp(original).metadata()).exif).toBeTruthy();
    const out = await read((await withoutPhotoMetadata(file(original, `image/${format}`)))!);
    const meta = await sharp(out).metadata();
    expect(meta.exif).toBeUndefined();
    expect([meta.format, meta.width, meta.height]).toEqual([format, 40, 20]);
    expect(out.includes("SEGREDO")).toBe(false);
  });
  it("deixa em pé a foto que o celular gravou deitada", async () => {
    const original = await photo().withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const meta = await sharp(await read((await withoutPhotoMetadata(file(original, "image/jpeg")))!)).metadata();
    expect([meta.width, meta.height, meta.orientation]).toEqual([20, 40, undefined]);
  });
  it("apaga os metadados de HEIF sem mexer na imagem", async () => {
    // A sharp não grava HEIC, mas o AVIF usa o mesmo contêiner (e a mesma libheif).
    const original = await photo().avif().toBuffer();
    expect(original.includes("SEGREDO")).toBe(true);
    const extra = Buffer.from("\0\0\0\x18sefdGPS -23.55,-46"); // bloco do fabricante no fim do arquivo
    extra.writeUInt32BE(extra.length);
    const clean = Buffer.from(scrubHeif(Buffer.concat([original, extra]))!);
    expect(clean.includes("SEGREDO")).toBe(false);
    expect(clean.includes("-23.55")).toBe(false);
    expect((await sharp(clean).raw().toBuffer()).equals(await sharp(original).raw().toBuffer())).toBe(true);
    expect(scrubHeif(original.subarray(0, 120))).toBeNull();
  });
  it("PDF passa como veio; foto ilegível é recusada; o conteúdo vale mais que o tipo declarado", async () => {
    const pdf = file(Buffer.from("%PDF-1.4 teste"), "application/pdf");
    expect(await withoutPhotoMetadata(pdf)).toBe(pdf);
    expect(await withoutPhotoMetadata(file(Buffer.from("nada disso é foto"), "image/heic"))).toBeNull();
    for (const fake of ["<html><script>alert(1)</script>", " %PDF-1.4", "%PDF"]) expect(await withoutPhotoMetadata(file(Buffer.from(fake), "application/pdf"))).toBeNull();
    const disguised = await withoutPhotoMetadata(file(await photo().jpeg().toBuffer(), "application/pdf"));
    expect(disguised!.type).toBe("image/jpeg");
    expect((await read(disguised!)).includes("SEGREDO")).toBe(false);
  });
});

it("confere se o conteúdo é do tipo declarado", async () => {
  expect(await contentMatches(file(await photo().png().toBuffer(), "image/png"))).toBe(true);
  expect(await contentMatches(file(Buffer.from("%PDF-1.4 x"), "application/pdf"))).toBe(true);
  expect(await contentMatches(file(Buffer.from("%PDF-1.4 x"), "image/png"))).toBe(false);
  expect(await contentMatches(file(await photo().png().toBuffer(), "application/pdf"))).toBe(false);
  expect(await contentMatches(file(Buffer.from("MZ"), "application/pdf"))).toBe(false);
});
