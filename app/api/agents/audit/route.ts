import { json, withSession } from "@/lib/api";
import { db } from "@/lib/db";
import { listAgentAudit } from "@/lib/services/agent-audit";
import { agentAuditQuerySchema } from "@/lib/validation/agent";

/** Histórico completo de alterações feitas por agentes, com filtros por ação, agente e período. */
export const GET = withSession(async ({ request, userId }) => {
  const { searchParams } = new URL(request.url);
  const raw = Object.fromEntries(searchParams.entries());
  const filter = agentAuditQuerySchema.parse(raw);
  const page = await listAgentAudit(db, userId, filter);
  return json(page, { headers: { "Cache-Control": "no-store" } });
});
