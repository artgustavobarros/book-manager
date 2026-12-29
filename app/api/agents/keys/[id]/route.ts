import { notFound, parseUuidParam, withSession } from "@/lib/api";
import { db } from "@/lib/db";
import { revokeAgentKey } from "@/lib/services/agent-keys";

/** Revoga uma Chave de agente imediatamente. */
export const DELETE = withSession<{ id: string }>(
  async ({ userId, params }) => {
    if (!(await revokeAgentKey(db, userId, parseUuidParam(params.id)))) {
      throw notFound();
    }
    return new Response(null, { status: 204 });
  }
);
