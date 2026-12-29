import { withAgentAuth } from "@/lib/agent-auth";
import { json, notFound, parseBody, parseUuidParam } from "@/lib/api";
import { db } from "@/lib/db";
import { recordAgentAudit } from "@/lib/services/agent-audit";
import { getBook, updateBook } from "@/lib/services/books";
import { agentLoanSchema } from "@/lib/validation/agent";

/** Registra empréstimo: Situação -> emprestado, mantendo a Leitura intacta. */
export const POST = withAgentAuth<{ id: string }>(
  "acervo:write",
  async ({ request, userId, agent, params }) => {
    const id = parseUuidParam(params.id);
    const { borrower } = await parseBody(request, agentLoanSchema);
    const book = await updateBook(db, userId, id, {
      situation: "emprestado",
      borrower,
    });
    if (!book) {
      throw notFound();
    }
    await recordAgentAudit(db, {
      userId,
      keyId: agent.keyId,
      agentName: agent.agentName,
      action: "emprestimo.registrado",
      bookId: book.id,
      bookTitle: book.title,
      summary: `Marcou "${book.title}" como Emprestado para ${borrower}.`,
    });
    return json({ book });
  }
);

/** Registra Devolução: Situação volta para em-casa e a Leitura não muda. */
export const DELETE = withAgentAuth<{ id: string }>(
  "acervo:write",
  async ({ userId, agent, params }) => {
    const id = parseUuidParam(params.id);
    const before = await getBook(db, userId, id);
    if (!before) {
      throw notFound();
    }
    const book = await updateBook(db, userId, id, {
      situation: "em-casa",
      borrower: null,
    });
    if (!book) {
      throw notFound();
    }
    await recordAgentAudit(db, {
      userId,
      keyId: agent.keyId,
      agentName: agent.agentName,
      action: "devolucao.registrada",
      bookId: book.id,
      bookTitle: book.title,
      summary: `Registrou Devolução de "${book.title}"${before.borrower ? ` (estava com ${before.borrower})` : ""}: voltou a Em casa.`,
    });
    return json({ book });
  }
);
