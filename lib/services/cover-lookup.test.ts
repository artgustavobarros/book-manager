import { describe, expect, it, vi } from "vitest";

import { findBookCover } from "./cover-lookup";

describe("findBookCover", () => {
  it("prioriza Apple Books quando todas as fontes respondem com capa válida", async () => {
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("itunes.apple.com")) {
        return Response.json({
          results: [
            {
              trackName: "Torto Arado",
              artistName: "Itamar Vieira Junior",
              artworkUrl100:
                "https://is1-ssl.mzstatic.com/image/thumb/100x100bb.jpg",
            },
          ],
        });
      }
      if (url.includes("googleapis.com")) {
        return Response.json({
          items: [
            {
              volumeInfo: {
                title: "Torto Arado",
                imageLinks: {
                  thumbnail: "http://books.google.com/capa-google.jpg",
                },
              },
            },
          ],
        });
      }
      return Response.json({
        docs: [{ title: "Torto Arado", cover_i: 12_345 }],
      });
    });

    const cover = await findBookCover(
      { title: "Torto Arado", author: "Itamar Vieira Junior" },
      { fetcher: fetcher as unknown as typeof fetch }
    );

    expect(cover).toBe(
      "https://is1-ssl.mzstatic.com/image/thumb/600x600bb.jpg"
    );
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("cai para Google Livros (normalizando https) quando Apple não encontra correspondência", async () => {
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("itunes.apple.com")) {
        return Response.json({
          results: [
            {
              trackName: "Outro Livro Nada a Ver",
              artworkUrl100: "https://is1-ssl.mzstatic.com/outro/100x100bb.jpg",
            },
          ],
        });
      }
      if (url.includes("googleapis.com")) {
        return Response.json({
          items: [
            {
              volumeInfo: {
                title: "Grande Sertão: Veredas",
                imageLinks: {
                  smallThumbnail:
                    "http://books.google.com/grande-sertao.jpg&edge=curl",
                },
              },
            },
          ],
        });
      }
      return Response.json({ docs: [] });
    });

    const cover = await findBookCover(
      { title: "Grande Sertão: Veredas", author: "Guimarães Rosa" },
      { fetcher: fetcher as unknown as typeof fetch }
    );

    expect(cover).toBe("https://books.google.com/grande-sertao.jpg");
  });

  it("cai para Open Library quando Apple e Google falham", async () => {
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("openlibrary.org")) {
        return Response.json({
          docs: [{ title: "Dom Casmurro", cover_i: 987_654 }],
        });
      }
      return new Response("upstream error", { status: 503 });
    });

    const cover = await findBookCover(
      { title: "Dom Casmurro", author: "Machado de Assis" },
      { fetcher: fetcher as unknown as typeof fetch }
    );

    expect(cover).toBe("https://covers.openlibrary.org/b/id/987654-L.jpg");
  });

  it("devolve null sem lançar erro quando todas as fontes falham", async () => {
    const fetcher = vi.fn(async () => {
      throw new Error("network down");
    });

    const cover = await findBookCover(
      { title: "Livro Raro", author: null },
      { fetcher: fetcher as unknown as typeof fetch }
    );

    expect(cover).toBeNull();
  });
});
