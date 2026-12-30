import { describe, expect, it } from "vitest";
import { safeEmailNext, safeNext } from "@/lib/redirects";

describe("safeNext", () => {
  it("mantém caminhos internos com busca e âncora", () => {
    expect(safeNext("/app/garagem?x=1#km")).toBe("/app/garagem?x=1#km");
    expect(safeNext("/convite/abc")).toBe("/convite/abc");
  });
  it.each([
    "https://mal.example", "//mal.example", "/\\mal.example", "\\\\mal.example", "/\t/mal.example", "/\n/mal.example", "/%0a\r/x\u0000",
    "/a/..//mal.example", "/./\\mal.example", "/.//mal.example", "javascript:alert(1)", "", null, undefined, 3,
  ])("recusa %j", (v) => {
    expect(safeNext(v)).toBe("/app");
  });
  it("nunca devolve algo que o navegador leve para outro site", () => {
    for (const v of ["/..//mal.example", "/x/../..//mal.example", "/@mal.example", "/:80"]) {
      expect(new URL(safeNext(v), "https://easycare.test").origin).toBe("https://easycare.test");
    }
  });
});

describe("safeEmailNext", () => {
  it("usa só o next interno do endereço de retorno", () => {
    expect(safeEmailNext("https://easycare.test/auth/confirm?next=%2Fconvite%2Fabc")).toBe("/convite/abc");
    expect(safeEmailNext("https://mal.example/auth/confirm?next=https://mal.example")).toBe("/app");
    expect(safeEmailNext("https://easycare.test", "/redefinir-senha")).toBe("/redefinir-senha");
    expect(safeEmailNext("/redefinir-senha")).toBe("/redefinir-senha");
  });
});
