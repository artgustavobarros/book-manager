# TODO — Itens adiados para explorar depois

Itens combinados para investigação ou implementação futura (fora do escopo imediato).

## Acesso por agentes

- [ ] **Testar o Método 2 de conexão de agentes (OAuth 2.1 automático estilo Google Drive):**
  - Avaliar `@better-auth/oauth-provider` + plugin `jwt`, tela `/consent`, descoberta via bloco `auth` no `/.well-known/poppy.json` (`scope_hints` + `protected_resources`) e identificação automática de agentes (CIMD + DCR com rate limit + clientes pré-cadastrados).
  - Validar na prática o fluxo zero-chave com o Meta Muse e outros clientes OAuth 2.1.
- [ ] **Expor adaptador fino de Remote MCP (`/api/mcp`, Streamable HTTP)** sobre os mesmos serviços de `lib/services/*` para conexão nativa com OpenBot, Claude, Cursor e Hermes.

## Integrações existentes

- [ ] **Conferir o backup via Google Sheets:**
  - Verificar ponta a ponta se a conexão OAuth, a exportação manual e o cron diário (`/api/cron/sheets-export`) estão funcionando corretamente em ambiente real.
