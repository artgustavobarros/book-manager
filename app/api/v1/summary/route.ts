import { withAgentAuth } from "@/lib/agent-auth";
import { json } from "@/lib/api";
import { db } from "@/lib/db";
import { isRead } from "@/lib/domain/book-state";
import { listBooks, listTrashBooks } from "@/lib/services/books";
import { getGoal } from "@/lib/services/goals";
import { yearParamSchema } from "@/lib/validation/api";

export const GET = withAgentAuth("acervo:read", async ({ request, userId }) => {
  const { searchParams } = new URL(request.url);
  const rawYear = searchParams.get("year");
  const year = rawYear
    ? yearParamSchema.parse(rawYear)
    : new Date().getFullYear();

  const [books, trashed, target] = await Promise.all([
    listBooks(db, userId),
    listTrashBooks(db, userId),
    getGoal(db, userId, year),
  ]);

  const byReading = {
    "nao-lido": 0,
    lendo: 0,
    lido: 0,
    abandonado: 0,
  };
  const bySituation = {
    "em-casa": 0,
    emprestado: 0,
    doado: 0,
  };

  for (const b of books) {
    byReading[b.reading] += 1;
    bySituation[b.situation] += 1;
  }

  const readInYear = books.filter((b) => isRead(b) && b.yearRead === year);
  const readingNow = books
    .filter((b) => b.reading === "lendo")
    .map((b) => ({ id: b.id, title: b.title, author: b.author }));
  const activeLoans = books
    .filter((b) => b.situation === "emprestado")
    .map((b) => ({
      id: b.id,
      title: b.title,
      borrower: b.borrower,
      lentAt: b.lentAt,
    }));

  const completed = readInYear.length;
  const remaining = Math.max(0, target - completed);

  return json({
    totalBooks: books.length,
    trashCount: trashed.length,
    byReading,
    bySituation,
    goal: {
      year,
      target,
      completed,
      remaining,
      completedPct:
        target > 0 ? Math.min(100, Math.round((completed / target) * 100)) : 0,
    },
    readingNow,
    activeLoans,
  });
});
