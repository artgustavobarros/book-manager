import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as agentKeysRoute from "@/app/api/agents/keys/route";
import * as syncStampRoute from "@/app/api/sync-stamp/route";
import * as v1BookRestoreRoute from "@/app/api/v1/books/[id]/restore/route";
import * as v1BookByIdRoute from "@/app/api/v1/books/[id]/route";
import * as v1BooksRoute from "@/app/api/v1/books/route";
import * as v1GoalsRoute from "@/app/api/v1/goals/[year]/route";
import { db } from "@/lib/db";
import {
  agentAuditLog,
  agentKeys,
  books,
  rateLimit,
  readingGoals,
} from "@/lib/db/schema";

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

async function fetchStamp(cookie: string, year = 2026) {
  const res = await syncStampRoute.GET(
    req(`/api/sync-stamp?year=${year}`, { cookie }),
    ctx()
  );
  const data = (await res.json()) as { stamp: string };
  return { res, stamp: data.stamp };
}

beforeAll(async () => {
  await setupTestDb();
  ana = await createUserSession("Ana Sync");
  bia = await createUserSession("Bia Sync");
});

afterEach(async () => {
  await db.delete(rateLimit);
  await db.delete(agentAuditLog);
  await db.delete(agentKeys);
  await db.delete(readingGoals);
  await db.delete(books);
});

describe("GET /api/sync-stamp", () => {
  it("exige sessão autenticada", async () => {
    const res = await syncStampRoute.GET(req("/api/sync-stamp"), ctx());
    expect(res.status).toBe(401);
  });

  it("muda o carimbo quando o agente altera acervo, Lixeira ou meta e isola outros usuários", async () => {
    const createKeyRes = await agentKeysRoute.POST(
      req("/api/agents/keys", {
        method: "POST",
        cookie: ana.cookie,
        json: {
          name: "Muse Sync",
          permission: "acervo:write",
          expiry: "never",
        },
      }),
      ctx()
    );
    expect(createKeyRes.status).toBe(201);
    const { key: secret } = (await createKeyRes.json()) as { key: string };

    const first = await fetchStamp(ana.cookie, 2026);
    expect(first.res.status).toBe(200);
    expect(first.res.headers.get("cache-control")).toBe("no-store");
    const s0 = first.stamp;
    const { stamp: s0Again } = await fetchStamp(ana.cookie, 2026);
    expect(s0Again).toBe(s0);

    const { stamp: biaBefore } = await fetchStamp(bia.cookie, 2026);

    // 1. Agente cria um livro
    const createBookRes = await v1BooksRoute.POST(
      bearerReq("/api/v1/books", secret, {
        method: "POST",
        body: { title: "O Avesso da Pele", author: "Jeferson Tenório" },
      }),
      ctx()
    );
    expect(createBookRes.status).toBe(201);
    const { book } = (await createBookRes.json()) as { book: { id: string } };

    const { stamp: s1 } = await fetchStamp(ana.cookie, 2026);
    expect(s1).not.toBe(s0);

    // Isolamento multiusuário: carimbo de Bia não muda com escrita de Ana
    const { stamp: biaAfter } = await fetchStamp(bia.cookie, 2026);
    expect(biaAfter).toBe(biaBefore);

    // 2. Agente envia o livro para a Lixeira
    const trashRes = await v1BookByIdRoute.DELETE(
      bearerReq(`/api/v1/books/${book.id}`, secret, { method: "DELETE" }),
      ctx({ id: book.id })
    );
    expect(trashRes.status).toBe(200);
    const { stamp: s2 } = await fetchStamp(ana.cookie, 2026);
    expect(s2).not.toBe(s1);

    // 3. Agente restaura o livro da Lixeira
    const restoreRes = await v1BookRestoreRoute.POST(
      bearerReq(`/api/v1/books/${book.id}/restore`, secret, {
        method: "POST",
      }),
      ctx({ id: book.id })
    );
    expect(restoreRes.status).toBe(200);
    const { stamp: s3 } = await fetchStamp(ana.cookie, 2026);
    expect(s3).not.toBe(s2);

    // 4. Agente atualiza a meta anual
    const goalRes = await v1GoalsRoute.PUT(
      bearerReq("/api/v1/goals/2026", secret, {
        method: "PUT",
        body: { target: 36 },
      }),
      ctx({ year: "2026" })
    );
    expect(goalRes.status).toBe(200);
    const { stamp: s4 } = await fetchStamp(ana.cookie, 2026);
    expect(s4).not.toBe(s3);
  });
});
