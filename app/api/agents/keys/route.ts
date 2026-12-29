import { eq } from "drizzle-orm";
import { HttpError, json, parseBody, withSession } from "@/lib/api";
import { db } from "@/lib/db";
import { user } from "@/lib/db/schema";
import {
  AgentKeyLimitError,
  createAgentKey,
  listAgentKeys,
  MAX_ACTIVE_AGENT_KEYS,
  UnverifiedEmailForAgentError,
} from "@/lib/services/agent-keys";
import { createAgentKeySchema } from "@/lib/validation/agent";

/** Lista as Chaves de agente da pessoa autenticada (sem nunca expor o segredo). */
export const GET = withSession(async ({ userId }) => {
  const [[owner], keys] = await Promise.all([
    db
      .select({ emailVerified: user.emailVerified })
      .from(user)
      .where(eq(user.id, userId)),
    listAgentKeys(db, userId),
  ]);
  return json(
    {
      keys,
      emailVerified: Boolean(owner?.emailVerified),
      maxActiveKeys: MAX_ACTIVE_AGENT_KEYS,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
});

/** Cria uma nova Chave de agente; o segredo completo volta apenas nesta resposta. */
export const POST = withSession(
  async ({ request, userId }) => {
    const input = await parseBody(request, createAgentKeySchema);
    try {
      const created = await createAgentKey(db, userId, input);
      return json(created, {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      });
    } catch (error) {
      if (error instanceof UnverifiedEmailForAgentError) {
        throw new HttpError(403, error.message);
      }
      if (error instanceof AgentKeyLimitError) {
        throw new HttpError(409, error.message);
      }
      throw error;
    }
  },
  { rateLimit: { key: "agent-key-create", max: 10, windowSeconds: 60 } }
);
