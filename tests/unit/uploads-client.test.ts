import { beforeEach, describe, expect, it, vi } from "vitest";
import { UPLOAD_REF_FIELD } from "@/lib/upload-limits";

const requestUploads = vi.fn();
vi.mock("@/lib/upload-actions", () => ({ requestUploads }));
const { needsDirectUpload, sendLargeFiles } = await import("@/lib/uploads-client");

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const pdf = (mb: number, name = "a.pdf", type = "application/pdf") => new File([new Uint8Array(mb * 1024 * 1024)], name, { type });
const form = (...files: File[]) => { const f = new FormData(); f.set("title", "Revisão"); for (const x of files) f.append("files", x); return f; };
const sent: string[] = [];
let broken = new Set<string>();

class FakeXhr {
  status = 0; responseText = ""; timeout = 0; url = "";
  upload: { onprogress?: (e: { loaded: number }) => void } = {};
  onload?: () => void; onerror?: () => void; onabort?: () => void;
  open(_: string, url: string) { this.url = url; }
  setRequestHeader() {}
  abort() { this.onabort?.(); }
  send(f: File) {
    sent.push(this.url);
    this.upload.onprogress?.({ loaded: f.size / 2 });
    queueMicrotask(() => { if (broken.has(this.url)) this.onerror?.(); else { this.status = 200; this.onload?.(); } });
  }
}
beforeEach(() => { sent.length = 0; broken = new Set(); requestUploads.mockReset(); vi.stubGlobal("XMLHttpRequest", FakeXhr); });

describe("envio direto no navegador", () => {
  it("menos de 4 MB segue no próprio formulário", async () => {
    const f = form(pdf(1), pdf(2));
    expect(needsDirectUpload(f)).toBe(false);
    expect((await sendLargeFiles(f)).form).toBe(f);
    expect(requestUploads).not.toHaveBeenCalled();
  });
  it("arquivo grande vira referência e o texto fica", async () => {
    requestUploads.mockResolvedValue({ tickets: [{ id: uuid(1), url: "u1" }, { id: uuid(2), url: "u2" }] });
    const { form: out } = await sendLargeFiles(form(pdf(3), pdf(3, "b.pdf")));
    expect(out!.get("title")).toBe("Revisão");
    expect(out!.getAll("files")).toEqual([]);
    expect(out!.getAll(UPLOAD_REF_FIELD).map((r) => JSON.parse(String(r)))).toEqual([{ field: "files", id: uuid(1), name: "a.pdf" }, { field: "files", id: uuid(2), name: "b.pdf" }]);
  });
  it("falha em um: aponta qual foi e a nova tentativa manda só ele", async () => {
    const f = form(pdf(3), pdf(3, "b.pdf"));
    requestUploads.mockResolvedValueOnce({ tickets: [{ id: uuid(1), url: "u1" }, { id: uuid(2), url: "u2" }] });
    broken = new Set(["u2"]);
    const first = await sendLargeFiles(f);
    expect(first.form).toBeUndefined();
    expect(first.items.map((i) => i.error)).toEqual([undefined, "A conexão caiu durante o envio."]);
    broken = new Set(); sent.length = 0;
    requestUploads.mockResolvedValueOnce({ tickets: [{ id: uuid(1), url: null }, { id: uuid(2), url: "u2" }] });
    expect((await sendLargeFiles(f)).form).toBeTruthy();
    expect(requestUploads.mock.calls[1][0].map((x: { previous?: string }) => x.previous)).toEqual([uuid(1), uuid(2)]);
    expect(sent).toEqual(["u2"]);
  });
  it("recusa tipo, tamanho e soma antes de enviar", async () => {
    expect((await sendLargeFiles(form(pdf(5, "a.exe", "application/x-msdownload")))).items[0].error).toContain("PDF");
    expect((await sendLargeFiles(form(pdf(16)))).items[0].error).toContain("15 MB");
    expect((await sendLargeFiles(form(pdf(14), pdf(14), pdf(4)))).error).toContain("30 MB");
    expect(requestUploads).not.toHaveBeenCalled();
  });
  it("sem conexão para pedir autorização vira mensagem, não exceção", async () => {
    requestUploads.mockRejectedValue(new Error("offline"));
    expect((await sendLargeFiles(form(pdf(5)))).error).toContain("Sem conexão");
  });
});
