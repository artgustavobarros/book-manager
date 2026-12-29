import { withAgentAuth } from "@/lib/agent-auth";
import { HttpError, json, parseBody } from "@/lib/api";
import { db } from "@/lib/db";
import { readingInfo, situationInfo } from "@/lib/domain/book-state";
import { norm } from "@/lib/domain/text";
import type { Book } from "@/lib/domain/types";
import { recordAgentAudit } from "@/lib/services/agent-audit";
import { createBook, listBooks, listTrashBooks } from "@/lib/services/books";
import { findBookCover } from "@/lib/services/cover-lookup";
import { agentBookQuerySchema } from "@/lib/validation/agent";
import { bookCreateSchema } from "@/lib/validation/book";

function matchesQuery(book: Book, q: string): boolean {
  const needle = norm(q);
  if (!needle) {
    return true;
  }
  const fields = [
    book.title,
    book.author,
    book.genre,
    book.publisher,
    book.borrower,
    book.notes,
  ];
  return fields.some((f) => norm(f).includes(needle));
}

export const GET = withAgentAuth("acervo:read", async ({ request, userId }) => {
  const { searchParams } = new URL(request.url);
  const query = agentBookQuerySchema.parse(
    Object.fromEntries(searchParams.entries())
  );

  if (query.trash) {
    const trashed = await listTrashBooks(db, userId);
    const filtered = trashed.filter((b) =>
      query.q ? matchesQuery(b, query.q) : true
    );
    return json({
      books: filtered.slice(query.offset, query.offset + query.limit),
      total: filtered.length,
      limit: query.limit,
      offset: query.offset,
    });
  }

  const all = await listBooks(db, userId);
  const filtered = all.filter((book) => {
    if (query.q && !matchesQuery(book, query.q)) {
      return false;
    }
    if (query.reading && book.reading !== query.reading) {
      return false;
    }
    if (query.situation && book.situation !== query.situation) {
      return false;
    }
    if (query.favorite !== undefined && book.favorite !== query.favorite) {
      return false;
    }
    if (query.yearRead !== undefined && book.yearRead !== query.yearRead) {
      return false;
    }
    if (query.borrower && !norm(book.borrower).includes(norm(query.borrower))) {
      return false;
    }
    return true;
  });

  return json({
    books: filtered.slice(query.offset, query.offset + query.limit),
    total: filtered.length,
    limit: query.limit,
    offset: query.offset,
  });
});

export const POST = withAgentAuth(
  "acervo:write",
  async ({ request, userId, agent }) => {
    const input = await parseBody(request, bookCreateSchema);
    const { id, ...fields } = input;
    if (!fields.coverUrl) {
      const autoCover = await findBookCover({
        title: fields.title,
        author: fields.author ?? null,
      });
      if (autoCover) {
        fields.coverUrl = autoCover;
        fields.coverCheckedAt = new Date().toISOString();
      }
    }
    const book = await createBook(db, userId, fields, id);
    if (!book) {
      throw new HttpError(409, "Não foi possível registrar este livro.");
    }
    const readingLabel = readingInfo(book.reading).label;
    const situationLabel = situationInfo(book.situation).label;
    await recordAgentAudit(db, {
      userId,
      keyId: agent.keyId,
      agentName: agent.agentName,
      action: "livro.criado",
      bookId: book.id,
      bookTitle: book.title,
      summary: `Cadastrou "${book.title}"${book.author ? ` (${book.author})` : ""} · ${readingLabel} · ${situationLabel}.`,
    });
    return json({ book }, { status: 201 });
  }
);
