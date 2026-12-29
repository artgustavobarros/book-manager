import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { isPublicPath, proxy } from "@/proxy";

const run = (path: string, cookie?: string) =>
  proxy(
    new NextRequest(new URL(path, "http://localhost:3000"), {
      headers: cookie ? { cookie } : {},
    })
  );

describe("proxy", () => {
  it("libera documentos legais e só a estante pública com slug", () => {
    expect(isPublicPath("/privacidade")).toBe(true);
    expect(isPublicPath("/privacidade/")).toBe(true);
    expect(isPublicPath("/termos")).toBe(true);
    expect(isPublicPath("/estante/ana-lima")).toBe(true);
    expect(isPublicPath("/estante/ana-lima/")).toBe(true);
    expect(isPublicPath("/estante")).toBe(false);
    expect(isPublicPath("/estante/")).toBe(false);
    expect(isPublicPath("/estante/ana/outra")).toBe(false);
    expect(isPublicPath("/.well-known/poppy.json")).toBe(true);
  });

  it("deixa visitantes abrirem os documentos legais", () => {
    expect(run("/privacidade").headers.get("location")).toBeNull();
    expect(run("/termos").headers.get("location")).toBeNull();
  });

  it("deixa visitantes abrirem /estante/{slug} e manda /estante para a entrada", () => {
    expect(
      run("/estante/ana-lima?genero=romance").headers.get("location")
    ).toBeNull();
    expect(run("/estante").headers.get("location")).toBe(
      "http://localhost:3000/entrar?voltar=%2Festante"
    );
    expect(run("/estante/ana/outra").status).toBe(307);
  });
});
