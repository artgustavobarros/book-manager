import { publicAgentOrigin } from "@/lib/agent/discovery";
import { json } from "@/lib/api";

const SWAGGER_UI_VERSION = "5.31.0";

function swaggerHtml(specUrl: string) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Bodega Literária — Swagger UI (API v1)</title>
  <link
    rel="stylesheet"
    href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@${SWAGGER_UI_VERSION}/swagger-ui.css"
  />
  <style>
    body { margin: 0; background: #f4eee3; }
    .swagger-ui .topbar { background: #7a2232; }
    .swagger-ui .topbar .download-url-wrapper { display: none; }
    .swagger-ui .info .title { color: #1f1b18; }
  </style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@${SWAGGER_UI_VERSION}/swagger-ui-bundle.js"></script>
  <script>
    window.addEventListener("load", () => {
      window.SwaggerUIBundle({
        url: ${JSON.stringify(specUrl)},
        dom_id: "#swagger-ui",
        deepLinking: true,
        persistAuthorization: true,
        displayRequestDuration: true,
        tryItOutEnabled: true,
      });
    });
  </script>
</body>
</html>`;
}

/** Documentação interativa Swagger UI da API v1 de agentes. */
export function GET() {
  const origin = publicAgentOrigin();
  if (!origin) {
    return json(
      { error: "Swagger UI indisponível em Preview." },
      { status: 404 }
    );
  }
  return new Response(swaggerHtml("/api/v1/openapi.json"), {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
