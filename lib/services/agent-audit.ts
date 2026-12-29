import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lte,
  type SQL,
} from "drizzle-orm";

import type { DB } from "@/lib/db";
import { agentAuditLog, books } from "@/lib/db/schema";
import type { AgentAuditAction } from "@/lib/validation/agent";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface AgentAuditEntry {
  action: AgentAuditAction;
  agentName: string;
  bookId: string | null;
  bookTitle: string | null;
  createdAt: string;
  id: string;
  keyId: string | null;
  /** True quando o registro é de envio à Lixeira e o livro ainda está lá para restaurar. */
  restorable: boolean;
  summary: string;
}

export interface AgentAuditFilter {
  action?: AgentAuditAction;
  agentName?: string;
  days?: number;
  from?: string;
  limit?: number;
  offset?: number;
  to?: string;
}

export interface AgentAuditPage {
  agents: string[];
  items: AgentAuditEntry[];
  limit: number;
  offset: number;
  total: number;
}

export async function recordAgentAudit(
  db: DB,
  entry: {
    userId: string;
    keyId: string | null;
    agentName: string;
    action: AgentAuditAction;
    bookId?: string | null;
    bookTitle?: string | null;
    summary: string;
    createdAt?: Date;
  }
): Promise<void> {
  await db.insert(agentAuditLog).values({
    userId: entry.userId,
    keyId: entry.keyId,
    agentName: entry.agentName,
    action: entry.action,
    bookId: entry.bookId ?? null,
    bookTitle: entry.bookTitle ?? null,
    summary: entry.summary,
    ...(entry.createdAt ? { createdAt: entry.createdAt } : {}),
  });
}

/** Lista o histórico completo de escritas de agentes com filtros por ação, agente e período. */
export async function listAgentAudit(
  db: DB,
  userId: string,
  filter: AgentAuditFilter = {},
  now = new Date()
): Promise<AgentAuditPage> {
  const limit = Math.min(Math.max(filter.limit ?? 25, 1), 100);
  const offset = Math.max(filter.offset ?? 0, 0);

  const conditions: SQL[] = [eq(agentAuditLog.userId, userId)];
  if (filter.action) {
    conditions.push(eq(agentAuditLog.action, filter.action));
  }
  if (filter.agentName) {
    conditions.push(eq(agentAuditLog.agentName, filter.agentName));
  }
  if (filter.days !== undefined) {
    const since = new Date(now.getTime() - filter.days * DAY_MS);
    conditions.push(gte(agentAuditLog.createdAt, since));
  }
  if (filter.from) {
    conditions.push(gte(agentAuditLog.createdAt, new Date(filter.from)));
  }
  if (filter.to) {
    conditions.push(lte(agentAuditLog.createdAt, new Date(filter.to)));
  }

  const where = and(...conditions);

  const [countRow] = await db
    .select({ n: count() })
    .from(agentAuditLog)
    .where(where);

  const rows = await db
    .select()
    .from(agentAuditLog)
    .where(where)
    .orderBy(desc(agentAuditLog.createdAt))
    .limit(limit)
    .offset(offset);

  const trashCandidateIds = [
    ...new Set(
      rows
        .filter((row) => row.action === "lixeira.enviado" && row.bookId)
        .map((row) => row.bookId as string)
    ),
  ];

  const stillInTrash = new Set<string>(
    trashCandidateIds.length > 0
      ? (
          await db
            .select({ id: books.id })
            .from(books)
            .where(
              and(
                eq(books.userId, userId),
                inArray(books.id, trashCandidateIds),
                isNotNull(books.deletedAt)
              )
            )
        ).map((r) => r.id)
      : []
  );

  const distinctAgents = await db
    .selectDistinct({ agentName: agentAuditLog.agentName })
    .from(agentAuditLog)
    .where(eq(agentAuditLog.userId, userId))
    .orderBy(agentAuditLog.agentName);

  return {
    items: rows.map((row) => ({
      id: row.id,
      keyId: row.keyId,
      agentName: row.agentName,
      action: row.action as AgentAuditAction,
      bookId: row.bookId,
      bookTitle: row.bookTitle,
      restorable:
        row.action === "lixeira.enviado" &&
        row.bookId !== null &&
        stillInTrash.has(row.bookId),
      summary: row.summary,
      createdAt: row.createdAt.toISOString(),
    })),
    total: Number(countRow?.n ?? 0),
    limit,
    offset,
    agents: distinctAgents.map((r) => r.agentName),
  };
}
