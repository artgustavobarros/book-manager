import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull, or } from "drizzle-orm";

import type { DB } from "@/lib/db";
import {
  type AgentKeyRow,
  type AgentPermission,
  agentKeys,
  user,
} from "@/lib/db/schema";
import type { AgentExpiry } from "@/lib/validation/agent";

export const MAX_ACTIVE_AGENT_KEYS = 5;
export const AGENT_KEY_PREFIX = "bdg_live_";

const DAY_MS = 24 * 60 * 60 * 1000;

export class UnverifiedEmailForAgentError extends Error {
  constructor() {
    super("Confirme seu e-mail antes de criar uma Chave de agente.");
  }
}

export class AgentKeyLimitError extends Error {
  constructor() {
    super(
      `Limite de ${MAX_ACTIVE_AGENT_KEYS} chaves ativas atingido. Revogue uma chave antes de criar outra.`
    );
  }
}

export type AgentKeyStatus = "ativa" | "expirada" | "revogada";

export interface AgentKeySummary {
  createdAt: string;
  expiresAt: string | null;
  id: string;
  keyPrefix: string;
  lastUsedAt: string | null;
  name: string;
  permission: AgentPermission;
  revokedAt: string | null;
  status: AgentKeyStatus;
}

export interface AuthenticatedAgent {
  agentName: string;
  keyId: string;
  permission: AgentPermission;
  userId: string;
}

export function hashAgentKey(rawKey: string): string {
  return createHash("sha256").update(rawKey, "utf8").digest("hex");
}

function resolveExpiryDate(expiry: AgentExpiry, now: Date): Date | null {
  switch (expiry) {
    case "30d":
      return new Date(now.getTime() + 30 * DAY_MS);
    case "90d":
      return new Date(now.getTime() + 90 * DAY_MS);
    case "1y":
      return new Date(now.getTime() + 365 * DAY_MS);
    case "never":
      return null;
  }
}

function keyStatus(row: AgentKeyRow, now: Date): AgentKeyStatus {
  if (row.revokedAt) {
    return "revogada";
  }
  if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) {
    return "expirada";
  }
  return "ativa";
}

function toSummary(row: AgentKeyRow, now: Date): AgentKeySummary {
  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.keyPrefix,
    permission: row.permission,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    status: keyStatus(row, now),
  };
}

/** Cria uma nova Chave de agente; o segredo completo é retornado uma única vez. */
export async function createAgentKey(
  db: DB,
  userId: string,
  input: { name: string; permission: AgentPermission; expiry: AgentExpiry },
  now = new Date()
): Promise<{ key: string; record: AgentKeySummary }> {
  const [owner] = await db
    .select({ emailVerified: user.emailVerified })
    .from(user)
    .where(eq(user.id, userId));
  if (!owner?.emailVerified) {
    throw new UnverifiedEmailForAgentError();
  }

  const activeRows = await db
    .select({ id: agentKeys.id })
    .from(agentKeys)
    .where(
      and(
        eq(agentKeys.userId, userId),
        isNull(agentKeys.revokedAt),
        or(isNull(agentKeys.expiresAt), gt(agentKeys.expiresAt, now))
      )
    );
  if (activeRows.length >= MAX_ACTIVE_AGENT_KEYS) {
    throw new AgentKeyLimitError();
  }

  const rawSecret = `${AGENT_KEY_PREFIX}${randomBytes(24).toString("base64url")}`;
  const keyPrefix = rawSecret.slice(0, 16);
  const keyHash = hashAgentKey(rawSecret);
  const expiresAt = resolveExpiryDate(input.expiry, now);

  const [created] = await db
    .insert(agentKeys)
    .values({
      userId,
      name: input.name,
      keyPrefix,
      keyHash,
      permission: input.permission,
      expiresAt,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  if (!created) {
    throw new Error("Falha ao salvar a Chave de agente.");
  }

  return {
    key: rawSecret,
    record: toSummary(created, now),
  };
}

export async function listAgentKeys(
  db: DB,
  userId: string,
  now = new Date()
): Promise<AgentKeySummary[]> {
  const rows = await db
    .select()
    .from(agentKeys)
    .where(eq(agentKeys.userId, userId))
    .orderBy(desc(agentKeys.createdAt));
  return rows.map((row) => toSummary(row, now));
}

export async function revokeAgentKey(
  db: DB,
  userId: string,
  keyId: string,
  now = new Date()
): Promise<boolean> {
  const rows = await db
    .update(agentKeys)
    .set({ revokedAt: now })
    .where(
      and(
        eq(agentKeys.id, keyId),
        eq(agentKeys.userId, userId),
        isNull(agentKeys.revokedAt)
      )
    )
    .returning({ id: agentKeys.id });
  return rows.length > 0;
}

/** Valida um Bearer token de agente, verificando hash, revogação, expiração e e-mail confirmado. */
export async function authenticateAgentKey(
  db: DB,
  rawKey: string,
  now = new Date()
): Promise<AuthenticatedAgent | null> {
  if (!rawKey.startsWith(AGENT_KEY_PREFIX) || rawKey.length < 24) {
    return null;
  }
  const keyHash = hashAgentKey(rawKey);
  const [row] = await db
    .select({
      id: agentKeys.id,
      userId: agentKeys.userId,
      name: agentKeys.name,
      permission: agentKeys.permission,
      expiresAt: agentKeys.expiresAt,
      revokedAt: agentKeys.revokedAt,
      emailVerified: user.emailVerified,
    })
    .from(agentKeys)
    .innerJoin(user, eq(user.id, agentKeys.userId))
    .where(eq(agentKeys.keyHash, keyHash));

  if (!row || row.revokedAt || !row.emailVerified) {
    return null;
  }
  if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) {
    return null;
  }

  await db
    .update(agentKeys)
    .set({ lastUsedAt: now })
    .where(eq(agentKeys.id, row.id));

  return {
    userId: row.userId,
    keyId: row.id,
    agentName: row.name,
    permission: row.permission,
  };
}
