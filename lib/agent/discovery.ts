import { env } from "@/env";
import { appUrl } from "@/lib/app-url";

/**
 * Origem pública para descoberta de agentes (OpenAPI e Poppy).
 * Em deploys de Preview na Vercel retorna `null` para manter Previews isolados (ADR 0002 / ADR 0004).
 */
export function publicAgentOrigin(
  vercelEnv: string | undefined = env.VERCEL_ENV,
  baseUrl: string = appUrl
): string | null {
  if (vercelEnv === "preview") {
    return null;
  }
  return baseUrl.replace(/\/$/, "");
}

/** Manifesto Personal Agent Protocol (Poppy 1.0) servido em `/.well-known/poppy.json`. */
export function buildPoppyManifest(origin: string) {
  const url = new URL(origin);
  return {
    protocol_version: "1.0",
    organization: {
      name: "Bodega Literária",
      domain: url.host.replace(/^www\./, ""),
      logo_uri: `${origin}/icon.png`,
    },
    apis: [
      {
        type: "openapi",
        endpoint: `${origin}/api/v1/openapi.json`,
        description:
          "API REST da Bodega Literária para consultar e gerenciar o acervo pessoal de livros, Leitura, Situação (Em casa, Emprestado, Doado), Devolução, Lixeira de 90 dias e metas anuais. Autenticação via Chave de agente em Authorization: Bearer.",
      },
    ],
  };
}
