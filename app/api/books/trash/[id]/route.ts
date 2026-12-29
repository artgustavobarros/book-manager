import { json, notFound, parseUuidParam, withSession } from "@/lib/api";
import { db } from "@/lib/db";
import { permanentlyDeleteBook, restoreBook } from "@/lib/services/books";

/** Restaura um livro da Lixeira para o acervo ativo. */
export const POST = withSession<{ id: string }>(async ({ userId, params }) => {
  const book = await restoreBook(db, userId, parseUuidParam(params.id));
  if (!book) {
    throw notFound();
  }
  return json({ book });
});

/** Exclui definitivamente um livro da Lixeira (exclusivo da UI web). */
export const DELETE = withSession<{ id: string }>(
  async ({ userId, params }) => {
    if (!(await permanentlyDeleteBook(db, userId, parseUuidParam(params.id)))) {
      throw notFound();
    }
    return new Response(null, { status: 204 });
  }
);
