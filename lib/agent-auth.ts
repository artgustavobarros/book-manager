import { ZodError } from "zod";
import {
  enforceRateLimit,
  HttpError,
  json,
  type RateLimitRule,
} from "@/lib/api";
import { db } from "@/lib/db";
import type { AgentPermission } from "@/lib/db/schema";
import {
  type AuthenticatedAgent,
  authenticateAgentKey,
} from "@/lib/services/agent-keys";

export interface AgentContext<P> {
  agent: AuthenticatedAgent;
  params: P;
  request: Request;
  userId: string;
}

type AgentHandler<P> = (ctx: AgentContext<P>) => Promise<Response>;

export interface AgentRouteOptions {
  rateLimit?: RateLimitRule;
}

const DEFAULT_RATE_LIMIT: RateLimitRule = {
  key: "agent-v1",
  max: 120,
  windowSeconds: 60,
};

function hasPermission(
  granted: AgentPermission,
  required: AgentPermission
): boolean {
  if (required === "acervo:read") {
    return granted === "acervo:read" || granted === "acervo:write";
  }
  return granted === "acervo:write";
}

function extractBearer(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) {
    return null;
  }
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

/**
 * Route Handler para a API v1 de agentes: valida a Chave de agente (Bearer),
 * confere a Permissão exigida e aplica rate limit por `(userId, keyId)` no Postgres.
 */
export function withAgentAuth<P = Record<string, never>>(
  requiredPermission: AgentPermission,
  handler: AgentHandler<P>,
  options?: AgentRouteOptions
) {
  return async (request: Request, context: { params: Promise<P> }) => {
    try {
      const token = extractBearer(request);
      if (!token) {
        return json(
          {
            error:
              "Informe uma Chave de agente válida em Authorization: Bearer.",
          },
          {
            status: 401,
            headers: { "WWW-Authenticate": 'Bearer realm="Bodega Literária"' },
          }
        );
      }

      const agent = await authenticateAgentKey(db, token);
      if (!agent) {
        return json(
          {
            error:
              "Chave de agente inválida, revogada, expirada ou conta com e-mail não confirmado.",
          },
          {
            status: 401,
            headers: { "WWW-Authenticate": 'Bearer realm="Bodega Literária"' },
          }
        );
      }

      if (!hasPermission(agent.permission, requiredPermission)) {
        return json(
          {
            error:
              "Esta Chave de agente tem Permissão Somente leitura e não pode alterar o acervo.",
          },
          { status: 403 }
        );
      }

      const rule = options?.rateLimit ?? DEFAULT_RATE_LIMIT;
      const limit = await enforceRateLimit(
        db,
        `${agent.userId}:${agent.keyId}`,
        rule
      );
      if (!limit.allowed) {
        return json(
          {
            error:
              "Muitas requisições do agente. Tente novamente em instantes.",
          },
          {
            status: 429,
            headers: { "Retry-After": String(limit.retryAfterSeconds) },
          }
        );
      }

      const params = await context.params;
      return await handler({
        request,
        agent,
        userId: agent.userId,
        params,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        return json(
          { error: error.issues[0]?.message ?? "Dados inválidos." },
          { status: 400 }
        );
      }
      if (error instanceof HttpError) {
        return json({ error: error.message }, { status: error.status });
      }
      throw error;
    }
  };
}
