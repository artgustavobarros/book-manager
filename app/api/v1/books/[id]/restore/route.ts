import { withAgentAuth } from "@/lib/agent-auth";
import { json, notFound, parseUuidParam } from "@/lib/api";
import { db } from "@/lib/db";
import { recordAgentAudit } from "@/lib/services/agent-audit";
import { restoreBook } from "@/lib/services/books";

export const POST = withAgentAuth<{ id: string }>(
  "acervo:write",
  async ({ userId, agent, params }) => {
    const book = await restoreBook(db, userId, parseUuidParam(params.id));
    if (!book) {
      throw notFound();
    }
    await recordAgentAudit(db, {
      userId,
      keyId: agent.keyId,
      agentName: agent.agentName,
      action: "lixeira.restaurado",
      bookId: book.id,
      bookTitle: book.title,
      summary: `Restaurou "${book.title}" da Lixeira.`,
    });
    return json({ book });
  }
);
