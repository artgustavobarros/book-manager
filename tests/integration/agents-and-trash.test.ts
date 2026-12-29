import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as poppyRoute from "@/app/.well-known/poppy.json/route";
import * as agentAuditRoute from "@/app/api/agents/audit/route";
import * as agentKeyByIdRoute from "@/app/api/agents/keys/[id]/route";
import * as agentKeysRoute from "@/app/api/agents/keys/route";
import * as bookByIdRoute from "@/app/api/books/[id]/route";
import * as booksRoute from "@/app/api/books/route";
import * as trashByIdRoute from "@/app/api/books/trash/[id]/route";
import * as trashRoute from "@/app/api/books/trash/route";
import * as v1BookLoanRoute from "@/app/api/v1/books/[id]/loan/route";
import * as v1BookRestoreRoute from "@/app/api/v1/books/[id]/restore/route";
import * as v1BookByIdRoute from "@/app/api/v1/books/[id]/route";
import * as v1BooksRoute from "@/app/api/v1/books/route";
import * as swaggerDocsRoute from "@/app/api/v1/docs/route";
import * as v1GoalsRoute from "@/app/api/v1/goals/[year]/route";
import * as openApiRoute from "@/app/api/v1/openapi.json/route";
import * as v1SummaryRoute from "@/app/api/v1/summary/route";
import { publicAgentOrigin } from "@/lib/agent/discovery";
import { db } from "@/lib/db";
import {
  agentAuditLog,
  agentKeys,
  books,
  rateLimit,
  user,
} from "@/lib/db/schema";
import { purgeExpiredTrash } from "@/lib/services/books";
import { findBookCover } from "@/lib/services/cover-lookup";
import { listPublicBooks, setPublished } from "@/lib/services/public-shelf";

import { setupTestDb } from "../support/db";
import { createUserSession, ctx, req } from "../support/session";

vi.mock("@/lib/services/cover-lookup", () => ({
  findBookCover: vi.fn().mockResolvedValue(null),
}));

let ana: Awaited<ReturnType<typeof createUserSession>>;
let bia: Awaited<ReturnType<typeof createUserSession>>;

function bearerReq(
  path: string,
  token: string,
  init: { method?: string; body?: unknown } = {}
) {
  const headers = new Headers({ authorization: `Bearer ${token}` });
  if (init.body !== undefined) {
    headers.set("content-type", "application/json");
  }
  return new Request(new URL(path, "http://localhost:3000"), {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

async function body<T = any>(res: Response): Promise<T> {
  return res.json() as Promise<T>;
}

beforeAll(async () => {
  await setupTestDb();
  ana = await createUserSession("Ana Lima");
  bia = await createUserSession("Bia Souza");
});

afterEach(async () => {
  vi.mocked(findBookCover).mockReset();
  vi.mocked(findBookCover).mockResolvedValue(null);
  await db.delete(rateLimit);
  await db.delete(agentAuditLog);
  await db.delete(agentKeys);
  await db.delete(books);
  await db
    .update(user)
    .set({ emailVerified: true })
    .where(eq(user.id, ana.userId));
});

describe("Lixeira de 90 dias (soft delete unificado)", () => {
  it("move livro para a Lixeira, tira da Estante e da Estante Pública e permite restaurar", async () => {
    await setPublished(db, ana.userId, true);

    const createdRes = await booksRoute.POST(
      req("/api/books", {
        method: "POST",
        cookie: ana.cookie,
        json: { title: "Duna", author: "Frank Herbert", reading: "lido" },
      }),
      ctx()
    );
    const { book } = await body(createdRes);

    expect((await listPublicBooks(db, ana.userId)).length).toBe(1);

    const delRes = await bookByIdRoute.DELETE(
      req(`/api/books/${book.id}`, { method: "DELETE", cookie: ana.cookie }),
      ctx({ id: book.id })
    );
    expect(delRes.status).toBe(204);

    // Saiu da Estante ativa e da Estante Pública
    const active = await body(
      await booksRoute.GET(req("/api/books", { cookie: ana.cookie }), ctx())
    );
    expect(active.books).toHaveLength(0);
    expect(await listPublicBooks(db, ana.userId)).toHaveLength(0);

    // Aparece na Lixeira com prazo de 90 dias
    const trash = await body(
      await trashRoute.GET(
        req("/api/books/trash", { cookie: ana.cookie }),
        ctx()
      )
    );
    expect(trash.retentionDays).toBe(90);
    expect(trash.books).toHaveLength(1);
    expect(trash.books[0].id).toBe(book.id);

    // Outro usuário não consegue restaurar nem apagar definitivamente
    expect(
      (
        await trashByIdRoute.POST(
          req(`/api/books/trash/${book.id}`, {
            method: "POST",
            cookie: bia.cookie,
          }),
          ctx({ id: book.id })
        )
      ).status
    ).toBe(404);

    // Restaurar devolve à Estante e à Estante Pública preservando Leitura
    const restoreRes = await trashByIdRoute.POST(
      req(`/api/books/trash/${book.id}`, {
        method: "POST",
        cookie: ana.cookie,
      }),
      ctx({ id: book.id })
    );
    expect(restoreRes.status).toBe(200);
    const restored = await body(restoreRes);
    expect(restored.book.reading).toBe("lido");
    expect(await listPublicBooks(db, ana.userId)).toHaveLength(1);
  });

  it("purga apenas livros na Lixeira há mais de 90 dias e permite esvaziar pela UI web", async () => {
    const oldRes = await booksRoute.POST(
      req("/api/books", {
        method: "POST",
        cookie: ana.cookie,
        json: { title: "Antigo na Lixeira" },
      }),
      ctx()
    );
    const recentRes = await booksRoute.POST(
      req("/api/books", {
        method: "POST",
        cookie: ana.cookie,
        json: { title: "Recente na Lixeira" },
      }),
      ctx()
    );
    const oldBook = (await body(oldRes)).book;
    const recentBook = (await body(recentRes)).book;

    const now = new Date("2026-12-29T12:00:00Z");
    const daysAgo95 = new Date(now.getTime() - 95 * 24 * 60 * 60 * 1000);
    const daysAgo10 = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);

    await db
      .update(books)
      .set({ deletedAt: daysAgo95 })
      .where(eq(books.id, oldBook.id));
    await db
      .update(books)
      .set({ deletedAt: daysAgo10 })
      .where(eq(books.id, recentBook.id));

    const purged = await purgeExpiredTrash(db, now);
    expect(purged).toBe(1);

    const remainingTrash = await body(
      await trashRoute.GET(
        req("/api/books/trash", { cookie: ana.cookie }),
        ctx()
      )
    );
    expect(remainingTrash.books).toHaveLength(1);
    expect(remainingTrash.books[0].id).toBe(recentBook.id);

    const emptied = await body(
      await trashRoute.DELETE(
        req("/api/books/trash", { method: "DELETE", cookie: ana.cookie }),
        ctx()
      )
    );
    expect(emptied.deleted).toBe(1);
  });
});

describe("Chaves de agente (Caminho 1)", () => {
  it("exige e-mail verificado, respeita limite de 5 chaves ativas, aceita chave eterna e revoga", async () => {
    await db
      .update(user)
      .set({ emailVerified: false })
      .where(eq(user.id, ana.userId));

    const blocked = await agentKeysRoute.POST(
      req("/api/agents/keys", {
        method: "POST",
        cookie: ana.cookie,
        json: { name: "Meu Muse", permission: "acervo:write", expiry: "never" },
      }),
      ctx()
    );
    expect(blocked.status).toBe(403);

    await db
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.id, ana.userId));

    const createdIds: string[] = [];
    let eternalKey = "";
    for (let i = 1; i <= 5; i++) {
      const res = await agentKeysRoute.POST(
        req("/api/agents/keys", {
          method: "POST",
          cookie: ana.cookie,
          json: {
            name: `Muse ${i}`,
            permission: i === 1 ? "acervo:write" : "acervo:read",
            expiry: i === 1 ? "never" : "90d",
          },
        }),
        ctx()
      );
      expect(res.status).toBe(201);
      const data = await body(res);
      expect(data.key).toMatch(/^bdg_live_/);
      if (i === 1) {
        expect(data.record.expiresAt).toBeNull();
        eternalKey = data.key;
      }
      createdIds.push(data.record.id);
    }

    // 6ª chave ativa é recusada (409)
    const sixth = await agentKeysRoute.POST(
      req("/api/agents/keys", {
        method: "POST",
        cookie: ana.cookie,
        json: { name: "Muse 6", permission: "acervo:read", expiry: "30d" },
      }),
      ctx()
    );
    expect(sixth.status).toBe(409);

    // Listagem nunca vaza segredo nem hash
    const list = await body(
      await agentKeysRoute.GET(
        req("/api/agents/keys", { cookie: ana.cookie }),
        ctx()
      )
    );
    expect(list.keys).toHaveLength(5);
    expect(JSON.stringify(list)).not.toContain(eternalKey);

    // Revogar libera espaço e invalida imediatamente na API v1
    const rev = await agentKeyByIdRoute.DELETE(
      req(`/api/agents/keys/${createdIds[0]}`, {
        method: "DELETE",
        cookie: ana.cookie,
      }),
      ctx({ id: createdIds[0] })
    );
    expect(rev.status).toBe(204);

    const afterRevoke = await v1BooksRoute.GET(
      bearerReq("/api/v1/books", eternalKey),
      ctx()
    );
    expect(afterRevoke.status).toBe(401);
  });
});

describe("REST API v1 pró-Muse, histórico de auditoria e descoberta pública", () => {
  it("aplica permissões, executa fluxo completo de livros/empréstimos/Lixeira/metas e grava histórico filtrável", async () => {
    const readKey = (
      await body(
        await agentKeysRoute.POST(
          req("/api/agents/keys", {
            method: "POST",
            cookie: ana.cookie,
            json: {
              name: "Muse Leitura",
              permission: "acervo:read",
              expiry: "90d",
            },
          }),
          ctx()
        )
      )
    ).key as string;

    const writeKey = (
      await body(
        await agentKeysRoute.POST(
          req("/api/agents/keys", {
            method: "POST",
            cookie: ana.cookie,
            json: {
              name: "Muse Principal",
              permission: "acervo:write",
              expiry: "never",
            },
          }),
          ctx()
        )
      )
    ).key as string;

    const biaKey = (
      await body(
        await agentKeysRoute.POST(
          req("/api/agents/keys", {
            method: "POST",
            cookie: bia.cookie,
            json: {
              name: "Muse Bia",
              permission: "acervo:write",
              expiry: "90d",
            },
          }),
          ctx()
        )
      )
    ).key as string;

    // Sem Bearer -> 401
    expect((await v1BooksRoute.GET(req("/api/v1/books"), ctx())).status).toBe(
      401
    );

    // Somente leitura não pode escrever -> 403
    expect(
      (
        await v1BooksRoute.POST(
          bearerReq("/api/v1/books", readKey, {
            method: "POST",
            body: { title: "Bloqueado" },
          }),
          ctx()
        )
      ).status
    ).toBe(403);

    // Criar livro só com title + defaults canônicos
    const createRes = await v1BooksRoute.POST(
      bearerReq("/api/v1/books", writeKey, {
        method: "POST",
        body: { title: "Grande Sertão: Veredas", author: "Guimarães Rosa" },
      }),
      ctx()
    );
    expect(createRes.status).toBe(201);
    const { book } = await body(createRes);
    expect(book.reading).toBe("nao-lido");
    expect(book.situation).toBe("em-casa");

    // Isolamento: agente da Bia não enxerga nem edita o livro da Ana
    expect(
      (
        await v1BookByIdRoute.GET(
          bearerReq(`/api/v1/books/${book.id}`, biaKey),
          ctx({ id: book.id })
        )
      ).status
    ).toBe(404);

    // Atualizar Leitura -> lido (2026)
    const patchRes = await v1BookByIdRoute.PATCH(
      bearerReq(`/api/v1/books/${book.id}`, writeKey, {
        method: "PATCH",
        body: { reading: "lido", yearRead: 2026, favorite: true },
      }),
      ctx({ id: book.id })
    );
    expect((await body(patchRes)).book.reading).toBe("lido");

    // Emprestar e devolver preservando Leitura
    const loanRes = await v1BookLoanRoute.POST(
      bearerReq(`/api/v1/books/${book.id}/loan`, writeKey, {
        method: "POST",
        body: { borrower: "Lucas" },
      }),
      ctx({ id: book.id })
    );
    expect((await body(loanRes)).book.situation).toBe("emprestado");

    const returnRes = await v1BookLoanRoute.DELETE(
      bearerReq(`/api/v1/books/${book.id}/loan`, writeKey, {
        method: "DELETE",
      }),
      ctx({ id: book.id })
    );
    const returned = (await body(returnRes)).book;
    expect(returned.situation).toBe("em-casa");
    expect(returned.borrower).toBeNull();
    expect(returned.reading).toBe("lido");

    // Meta anual + resumo do Painel
    const goalRes = await v1GoalsRoute.PUT(
      bearerReq("/api/v1/goals/2026", writeKey, {
        method: "PUT",
        body: { target: 20 },
      }),
      ctx({ year: "2026" })
    );
    expect((await body(goalRes)).target).toBe(20);

    const summary = await body(
      await v1SummaryRoute.GET(
        bearerReq("/api/v1/summary?year=2026", readKey),
        ctx()
      )
    );
    expect(summary.totalBooks).toBe(1);
    expect(summary.goal.target).toBe(20);
    expect(summary.goal.completed).toBe(1);
    expect(summary.goal.remaining).toBe(19);

    // Enviar para Lixeira via agente e conferir restorable=true no histórico
    const trashRes = await v1BookByIdRoute.DELETE(
      bearerReq(`/api/v1/books/${book.id}`, writeKey, { method: "DELETE" }),
      ctx({ id: book.id })
    );
    expect((await body(trashRes)).trashed).toBe(true);

    const trashAuditBefore = await body(
      await agentAuditRoute.GET(
        req("/api/agents/audit?action=lixeira.enviado", { cookie: ana.cookie }),
        ctx()
      )
    );
    expect(trashAuditBefore.items[0].restorable).toBe(true);

    const trashedList = await body(
      await v1BooksRoute.GET(
        bearerReq("/api/v1/books?trash=true", readKey),
        ctx()
      )
    );
    expect(trashedList.total).toBe(1);

    const restoreRes = await v1BookRestoreRoute.POST(
      bearerReq(`/api/v1/books/${book.id}/restore`, writeKey, {
        method: "POST",
      }),
      ctx({ id: book.id })
    );
    expect(restoreRes.status).toBe(200);

    // Após restaurar, restorable volta para false
    const trashAuditAfter = await body(
      await agentAuditRoute.GET(
        req("/api/agents/audit?action=lixeira.enviado", { cookie: ana.cookie }),
        ctx()
      )
    );
    expect(trashAuditAfter.items[0].restorable).toBe(false);

    // Histórico completo: todas as 7 escritas registradas, 0 leituras GET
    const allAudit = await body(
      await agentAuditRoute.GET(
        req("/api/agents/audit", { cookie: ana.cookie }),
        ctx()
      )
    );
    expect(allAudit.total).toBe(7);
    expect(allAudit.agents).toEqual(["Muse Principal"]);

    // Filtro por ação
    const loanAudit = await body(
      await agentAuditRoute.GET(
        req("/api/agents/audit?action=devolucao.registrada", {
          cookie: ana.cookie,
        }),
        ctx()
      )
    );
    expect(loanAudit.total).toBe(1);
    expect(loanAudit.items[0].summary).toContain("Devolução");

    // Descoberta pública: Swagger UI + OpenAPI 3.1 + Poppy 1.0 + isolamento de Preview
    const swaggerRes = swaggerDocsRoute.GET();
    expect(swaggerRes.status).toBe(200);
    expect(swaggerRes.headers.get("content-type")).toContain("text/html");
    expect(await swaggerRes.text()).toContain("/api/v1/openapi.json");

    const openApi = await body(openApiRoute.GET());
    expect(openApi.openapi).toBe("3.1.0");
    expect(openApi.paths["/books/{id}/restore"]).toBeDefined();

    const poppy = await body(poppyRoute.GET());
    expect(poppy.protocol_version).toBe("1.0");
    expect(poppy.apis[0].type).toBe("openapi");

    expect(
      publicAgentOrigin("preview", "https://preview.vercel.app")
    ).toBeNull();
    expect(
      publicAgentOrigin("production", "https://bodegaliteraria.com/")
    ).toBe("https://bodegaliteraria.com");
  });

  it("busca capa automaticamente ao cadastrar livro via agente e respeita coverUrl explícito", async () => {
    const keyRes = await agentKeysRoute.POST(
      req("/api/agents/keys", {
        method: "POST",
        cookie: ana.cookie,
        json: {
          name: "Muse Capas",
          permission: "acervo:write",
          expiry: "never",
        },
      }),
      ctx()
    );
    expect(keyRes.status).toBe(201);
    const { key: writeKey } = await body<{ key: string }>(keyRes);

    // 1. Sem coverUrl: busca nos catálogos e devolve book.coverUrl preenchido
    vi.mocked(findBookCover).mockResolvedValueOnce(
      "https://is1-ssl.mzstatic.com/image/thumb/torto-arado/600x600bb.jpg"
    );
    const autoRes = await v1BooksRoute.POST(
      bearerReq("/api/v1/books", writeKey, {
        method: "POST",
        body: { title: "Torto Arado", author: "Itamar Vieira Junior" },
      }),
      ctx()
    );
    expect(autoRes.status).toBe(201);
    const autoCreated = await body(autoRes);
    expect(autoCreated.book.coverUrl).toBe(
      "https://is1-ssl.mzstatic.com/image/thumb/torto-arado/600x600bb.jpg"
    );
    expect(autoCreated.book.coverCheckedAt).toBeTruthy();
    expect(findBookCover).toHaveBeenCalledWith({
      title: "Torto Arado",
      author: "Itamar Vieira Junior",
    });

    // 2. Com coverUrl explícito: preserva o valor enviado e não consulta os catálogos
    vi.mocked(findBookCover).mockClear();
    const explicitRes = await v1BooksRoute.POST(
      bearerReq("/api/v1/books", writeKey, {
        method: "POST",
        body: {
          title: "Dom Casmurro",
          author: "Machado de Assis",
          coverUrl: "https://exemplo.com/minha-capa.jpg",
        },
      }),
      ctx()
    );
    expect(explicitRes.status).toBe(201);
    const explicitCreated = await body(explicitRes);
    expect(explicitCreated.book.coverUrl).toBe(
      "https://exemplo.com/minha-capa.jpg"
    );
    expect(findBookCover).not.toHaveBeenCalled();

    // 3. Quando os catálogos não encontram capa, cadastra mesmo assim sem marcar coverCheckedAt
    vi.mocked(findBookCover).mockResolvedValueOnce(null);
    const missRes = await v1BooksRoute.POST(
      bearerReq("/api/v1/books", writeKey, {
        method: "POST",
        body: { title: "Livro Sem Capa Conhecida" },
      }),
      ctx()
    );
    expect(missRes.status).toBe(201);
    const missCreated = await body(missRes);
    expect(missCreated.book.coverUrl).toBeNull();
    expect(missCreated.book.coverCheckedAt).toBeNull();
  });
});
