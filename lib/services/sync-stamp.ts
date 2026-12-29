import { and, count, eq, isNotNull, isNull, max } from "drizzle-orm";

import type { DB } from "@/lib/db";
import { agentAuditLog, books, readingGoals } from "@/lib/db/schema";

function toMs(value: Date | string | null | undefined): number {
  if (!value) {
    return 0;
  }
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

/**
 * Carimbo compacto do estado mutável da conta (acervo ativo, Lixeira, meta do ano e
 * histórico de agentes). Usado pelo cliente para detectar alterações externas (ex.: agente)
 * sem baixar o acervo inteiro quando nada mudou.
 */
export async function getSyncStamp(
  db: DB,
  userId: string,
  year: number
): Promise<string> {
  const [[activeBooks], [trashedBooks], [bookMax], [goalRow], [auditRow]] =
    await Promise.all([
      db
        .select({ n: count() })
        .from(books)
        .where(and(eq(books.userId, userId), isNull(books.deletedAt))),
      db
        .select({ n: count() })
        .from(books)
        .where(and(eq(books.userId, userId), isNotNull(books.deletedAt))),
      db
        .select({ last: max(books.updatedAt) })
        .from(books)
        .where(eq(books.userId, userId)),
      db
        .select({
          target: readingGoals.target,
          updatedAt: readingGoals.updatedAt,
        })
        .from(readingGoals)
        .where(
          and(eq(readingGoals.userId, userId), eq(readingGoals.year, year))
        ),
      db
        .select({ n: count(), last: max(agentAuditLog.createdAt) })
        .from(agentAuditLog)
        .where(eq(agentAuditLog.userId, userId)),
    ]);

  return [
    Number(activeBooks?.n ?? 0),
    Number(trashedBooks?.n ?? 0),
    toMs(bookMax?.last),
    goalRow?.target ?? 0,
    toMs(goalRow?.updatedAt),
    Number(auditRow?.n ?? 0),
    toMs(auditRow?.last),
  ].join(":");
}
