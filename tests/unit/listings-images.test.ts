import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { isPdf, sniffImage, stripImageMetadata, type ImageMime } from "@/lib/listings-images";

const base = () => sharp({ create: { width: 40, height: 20, channels: 3, background: "#2ec4b6" } })
  .withExif({ IFD0: { Copyright: "SEGREDO" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "23/1 33/1 0/1" } });

describe("fotos do anúncio", () => {
  const cases: [ImageMime, () => Promise<Buffer>][] = [
    ["image/jpeg", () => base().withMetadata({ orientation: 6 }).withExifMerge({ IFD0: { Copyright: "SEGREDO" } }).jpeg().toBuffer()],
    ["image/png", () => base().png().toBuffer()],
    ["image/webp", () => base().webp().toBuffer()],
  ];
  it.each(cases)("retira Exif/GPS de %s e a imagem continua válida", async (mime, make) => {
    const original = await make();
    expect(sniffImage(original)).toBe(mime);
    expect(original.includes("SEGREDO")).toBe(true);
    const clean = stripImageMetadata(original, mime);
    expect(clean).not.toBeNull();
    const buf = Buffer.from(clean!);
    expect(buf.includes("SEGREDO")).toBe(false);
    const meta = await sharp(buf).metadata();
    expect([meta.width, meta.height]).toEqual([40, 20]);
    expect((await sharp(buf).raw().toBuffer()).equals(await sharp(original).raw().toBuffer())).toBe(true);
    if (mime === "image/jpeg") expect(meta.orientation).toBe(6);
  });
  it("mantém JPEG progressivo inteiro", async () => {
    const original = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#123456" } }).jpeg({ progressive: true }).toBuffer();
    const clean = stripImageMetadata(original, "image/jpeg")!;
    expect((await sharp(Buffer.from(clean)).raw().toBuffer()).equals(await sharp(original).raw().toBuffer())).toBe(true);
  });
  it("recusa conteúdo que não é imagem e arquivo cortado", async () => {
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>aaaaaaaaaaaaaaaa"))).toBeNull();
    expect(isPdf(new TextEncoder().encode("%PDF-1.7"))).toBe(true);
    const png = await base().png().toBuffer();
    expect(stripImageMetadata(png.subarray(0, 60), "image/png")).toBeNull();
  });
});
