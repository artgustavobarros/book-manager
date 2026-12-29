import { publicAgentOrigin } from "@/lib/agent/discovery";
import { buildOpenApiSpec } from "@/lib/agent/openapi";
import { json } from "@/lib/api";

export function GET() {
  const origin = publicAgentOrigin();
  if (!origin) {
    return json(
      { error: "Especificação OpenAPI indisponível em Preview." },
      { status: 404 }
    );
  }
  return json(buildOpenApiSpec(origin), {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=300",
    },
  });
}
