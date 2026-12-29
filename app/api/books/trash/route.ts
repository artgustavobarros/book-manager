import { json, withSession } from "@/lib/api";
import { db } from "@/lib/db";
import {
  emptyTrash,
  listTrashBooks,
  TRASH_RETENTION_DAYS,
} from "@/lib/services/books";

/** Livros atualmente na Lixeira do usuário. */
export const GET = withSession(async ({ userId }) =>
  json({
    books: await listTrashBooks(db, userId),
    retentionDays: TRASH_RETENTION_DAYS,
  })
);

/** Esvazia toda a Lixeira de forma definitiva (exclusivo da UI web). */
export const DELETE = withSession(async ({ userId }) =>
  json({ deleted: await emptyTrash(db, userId) })
);
