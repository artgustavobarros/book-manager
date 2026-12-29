import { withAgentAuth } from "@/lib/agent-auth";
import { json, notFound, parseBody } from "@/lib/api";
import { db } from "@/lib/db";
import { recordAgentAudit } from "@/lib/services/agent-audit";
import { getGoal, setGoal } from "@/lib/services/goals";
import { goalSchema, yearParamSchema } from "@/lib/validation/api";

const yearOf = (v: string) => {
  const r = yearParamSchema.safeParse(v);
  if (!r.success) {
    throw notFound();
  }
  return r.data;
};

export const GET = withAgentAuth<{ year: string }>(
  "acervo:read",
  async ({ userId, params }) => {
    const year = yearOf(params.year);
    return json({ year, target: await getGoal(db, userId, year) });
  }
);

export const PUT = withAgentAuth<{ year: string }>(
  "acervo:write",
  async ({ request, userId, agent, params }) => {
    const year = yearOf(params.year);
    const { target } = await parseBody(request, goalSchema);
    const saved = await setGoal(db, userId, year, target);
    await recordAgentAudit(db, {
      userId,
      keyId: agent.keyId,
      agentName: agent.agentName,
      action: "meta.atualizada",
      summary: `Atualizou a meta de leitura de ${year} para ${saved} livro${saved === 1 ? "" : "s"}.`,
    });
    return json({ year, target: saved });
  }
);
