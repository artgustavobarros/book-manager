import {
  buildPoppyManifest,
  publicAgentOrigin,
} from "../../../lib/agent/discovery";
import { json } from "../../../lib/api";

export function GET() {
  const origin = publicAgentOrigin();
  if (!origin) {
    return json(
      { error: "Descoberta de agentes indisponível em Preview." },
      { status: 404 }
    );
  }
  return json(buildPoppyManifest(origin), {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=300",
    },
  });
}
