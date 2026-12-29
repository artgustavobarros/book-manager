import { withAgentAuth } from "@/lib/agent-auth";
import { json, notFound, parseBody, parseUuidParam } from "@/lib/api";
import { db } from "@/lib/db";
import { readingInfo } from "@/lib/domain/book-state";
import { recordAgentAudit } from "@/lib/services/agent-audit";
import {
  getBook,
  softDeleteBook,
  TRASH_RETENTION_DAYS,
  updateBook,
} from "@/lib/services/books";
import type { AgentAuditAction } from "@/lib/validation/agent";
import { bookPatchSchema } from "@/lib/validation/book";

export const GET = withAgentAuth<{ id: string }>(
  "acervo:read",
  async ({ userId, params }) => {
    const book = await getBook(db, userId, parseUuidParam(params.id));
    if (!book) {
      throw notFound();
    }
    return json({ book });
  }
);

export const PATCH = withAgentAuth<{ id: string }>(
  "acervo:write",
  async ({ request, userId, agent, params }) => {
    const id = parseUuidParam(params.id);
    const fields = await parseBody(request, bookPatchSchema);
    const before = await getBook(db, userId, id);
    if (!before) {
      throw notFound();
    }
    const book = await updateBook(db, userId, id, fields);
    if (!book) {
      throw notFound();
    }

    let action: AgentAuditAction = "livro.atualizado";
    let summary = `Atualizou "${book.title}".`;

    if (fields.situation && fields.situation !== before.situation) {
      if (fields.situation === "doado") {
        action = "doado.registrado";
        summary = `Marcou "${book.title}" como Doado (Leitura mantida: ${readingInfo(book.reading).label}).`;
      } else if (fields.situation === "emprestado") {
        action = "emprestimo.registrado";
        summary = `Marcou "${book.title}" como Emprestado${book.borrower ? ` para ${book.borrower}` : ""}.`;
      } else if (
        before.situation === "emprestado" &&
        fields.situation === "em-casa"
      ) {
        action = "devolucao.registrada";
        summary = `Registrou Devolução de "${book.title}" (voltou a Em casa).`;
      }
    } else if (fields.reading && fields.reading !== before.reading) {
      action = "leitura.atualizada";
      summary = `Atualizou Leitura de "${book.title}" para ${readingInfo(book.reading).label}${book.yearRead ? ` (${book.yearRead})` : ""}.`;
    }

    await recordAgentAudit(db, {
      userId,
      keyId: agent.keyId,
      agentName: agent.agentName,
      action,
      bookId: book.id,
      bookTitle: book.title,
      summary,
    });

    return json({ book });
  }
);

export const DELETE = withAgentAuth<{ id: string }>(
  "acervo:write",
  async ({ userId, agent, params }) => {
    const trashed = await softDeleteBook(db, userId, parseUuidParam(params.id));
    if (!trashed) {
      throw notFound();
    }
    await recordAgentAudit(db, {
      userId,
      keyId: agent.keyId,
      agentName: agent.agentName,
      action: "lixeira.enviado",
      bookId: trashed.id,
      bookTitle: trashed.title,
      summary: `Enviou "${trashed.title}" para a Lixeira (${TRASH_RETENTION_DAYS} dias para restaurar).`,
    });
    return json({
      bookId: trashed.id,
      title: trashed.title,
      trashed: true,
      retentionDays: TRASH_RETENTION_DAYS,
    });
  }
);
